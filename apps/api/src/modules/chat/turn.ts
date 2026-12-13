import type { ChatEvent, MessageIntent, StudyLevel } from '@edumind/contracts';
import type { Clock } from '../../clock';
import { all, insert, one, run, type Db } from '../../db/db';
import type { MessageRow, ThreadRow } from '../../db/rows';
import { toMessage } from '../../lib/mappers';
import { studyPlanContext } from '../plan/repo';
import { DomainError } from '../../lib/errors';
import { acceptsProposals, LlmError, type LlmClient, type ProposalRequest, type TutorRequest, type WorkContext } from './llm';
import { materialsForPrompt } from './materials-context';
import { createProposal, proposalRefs } from '../proposals';
import { loadStudentSituation, studentToday } from '../situation';
import { studyDataFrom } from './study-context';
import { prepareWorkTurn, WORK_MAX_CHARS, WORK_TRUNCATED } from '../track/work';

/**
 * Um turno do Professor Tutor: o aluno pergunta, o Tutor responde.
 *
 * Os eventos são os do contrato SSE (`chatEventSchema`, packages/contracts): não há uma segunda lista de
 * tipos. Ordem: um `user` (pergunta gravada), zero ou mais `token`, no máximo um `proposal` (a IA pediu uma mudança: a
 * proposta foi validada e gravada, e o aluno a confirma por um POST à parte) e por fim um `done` (resposta
 * gravada) OU um `error` (mensagem amigável). A rota só emoldura cada evento como SSE. Se o `signal` for cancelado, o turno
 * grava o parcial marcado como interrompido e termina sem evento final.
 * Falhas da IA nunca saem como exceção, só como `error`; erro de banco ao gravar a pergunta sobe.
 */
export interface TutorTurnDeps {
  db: Db;
  llm: LlmClient;
  clock: Clock;
}

export interface TutorTurnInput {
  /** Só id, nome e nível são lidos; do nome vai só o primeiro (o e-mail nunca entra no pedido). */
  student: { id: number; name: string; level: StudyLevel };
  /** Conversa já conferida como do aluno (a rota responde 404 antes). */
  thread: Pick<ThreadRow, 'id' | 'subject_id' | 'subject_name' | 'title'> & { assignment_id?: number | null };
  question: string;
  /** Só no modo trabalho (conversa de um trabalho): tentativa, pedido de mais ajuda ou conversa comum. */
  intent?: MessageIntent;
  /** O turno respondeu sem chamar a IA (recusa, tentativa pedida, encaminhamento, Sem IA): a rota devolve a pergunta ao teto do dia. */
  onFreeTurn?: () => void;
  /** Data local do aluno (AAAA-MM-DD); sem ela, a data de America/Sao_Paulo pelo relógio. */
  today?: string;
  signal?: AbortSignal;
}

export const HISTORY_SIZE = 12;
export const INTERRUPTED = '\n\n_[resposta interrompida]_';
const MATERIALS_LIMIT = 4;
const PROPOSAL_MADE = 'Preparei uma proposta para você. Confira o cartão abaixo e confirme se estiver certo.';
const PROPOSAL_REFUSED = 'Não consegui montar essa mudança. Você pode pedir de novo com outras palavras ou fazer a mudança direto pela tela.';
const UNAVAILABLE = 'O Professor Tutor não conseguiu responder agora. Tente novamente em instantes.';

const makeTitle = (text: string): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 60 ? `${flat.slice(0, 59).trimEnd()}…` : flat;
};

export async function* runTutorTurn(deps: TutorTurnDeps, input: TutorTurnInput): AsyncGenerator<ChatEvent> {
  const { db, llm, clock } = deps;
  const { thread, signal } = input;
  const addMessage = (role: 'user' | 'assistant', content: string): MessageRow => {
    const now = clock().toISOString();
    const id = insert(db, 'insert into chat_messages (thread_id, role, content, created_at) values (?, ?, ?, ?)', thread.id, role, content, now);
    run(db, 'update chat_threads set updated_at = ? where id = ?', now, thread.id);
    return one<MessageRow>(db, 'select * from chat_messages where id = ?', id)!;
  };

  const userMessage = addMessage('user', input.question);
  if (!thread.title) {
    run(db, "update chat_threads set title = ? where id = ? and (title is null or title = '')", makeTitle(input.question), thread.id);
  }
  yield { event: 'user', data: toMessage(userMessage) };

  // Modo trabalho: antes de qualquer IA, a política, a recusa e a Escada de dicas (módulo track/work.ts, regras puras e testadas).
  let work: WorkContext | undefined;
  if (thread.assignment_id) {
    const prepared = prepareWorkTurn(db, { userId: input.student.id, assignmentId: thread.assignment_id, question: input.question, intent: input.intent, now: clock().toISOString() });
    if (prepared.kind === 'free') {
      input.onFreeTurn?.();
      yield { event: 'token', data: { t: prepared.text } };
      yield { event: 'done', data: toMessage(addMessage('assistant', prepared.text)) };
      return;
    }
    work = prepared.work;
  }

  let text = '';
  let failure: LlmError | null = null;
  let proposalRequest: ProposalRequest | null = null;
  try {
    const request = buildRequest(db, input, clock, llm, work);
    for await (const piece of llm.stream(request, signal)) {
      if (typeof piece !== 'string') {
        if (!work) proposalRequest ??= piece.proposal; // no máximo uma proposta por turno; o modo trabalho não tem proposta
        continue;
      }
      // Camada estrutural do modo trabalho: resposta curta. Passou do limite, corta e para de ler a IA.
      if (work && text.length + piece.length > WORK_MAX_CHARS) {
        const room = piece.slice(0, Math.max(0, WORK_MAX_CHARS - text.length));
        const part = room.includes(' ') || !text ? room.replace(/\s+\S*$/, '') : '';
        const tail = `${part}${WORK_TRUNCATED}`;
        text += tail;
        yield { event: 'token', data: { t: tail } };
        break;
      }
      text += piece;
      yield { event: 'token', data: { t: piece } };
    }
  } catch (e) {
    failure = e instanceof LlmError ? e : new LlmError('ai_unavailable', UNAVAILABLE);
    if (!(e instanceof LlmError)) console.error('[api] falha no stream do tutor:', e);
  }

  if (signal?.aborted) {
    // Aluno saiu no meio: guarda o que já foi gerado, marcado como interrompido.
    if (text) addMessage('assistant', text + INTERRUPTED);
    return;
  }
  if (failure) {
    if (text && !failure.discardPartial) addMessage('assistant', text + INTERRUPTED);
    yield { event: 'error', data: { code: failure.code, message: failure.message } };
    return;
  }

  // A IA pediu uma mudança: valida, grava como proposta e avisa o aluno (no texto e no evento `proposal`).
  if (proposalRequest) {
    const made = makeProposal(deps, input, proposalRequest);
    const line = `${text.trim() ? '\n\n' : ''}_${made ? PROPOSAL_MADE : PROPOSAL_REFUSED}_`;
    text += line;
    yield { event: 'token', data: { t: line } };
    if (made) yield { event: 'proposal', data: made };
  }
  if (!text.trim()) {
    yield { event: 'error', data: { code: 'ai_empty', message: 'O Professor Tutor não retornou resposta. Tente reformular a pergunta.' } };
    return;
  }
  yield { event: 'done', data: toMessage(addMessage('assistant', text)) };
}

/** Cria a proposta do pedido da IA. Pedido inválido (ou que o aluno não pode ter) não vira proposta: só vai para o log. */
function makeProposal(deps: TutorTurnDeps, input: TutorTurnInput, req: ProposalRequest): Extract<ChatEvent, { event: 'proposal' }>['data'] | null {
  const now = deps.clock();
  try {
    const p = createProposal(
      deps.db,
      { userId: input.student.id, threadId: input.thread.id, kind: req.kind, input: req.input },
      { today: studentToday(input.today, now), now: now.toISOString() },
    );
    return { id: p.id, kind: p.kind, summary: p.summary, expiresAt: p.expiresAt };
  } catch (e) {
    if (e instanceof DomainError) console.warn(`[api] proposta do tutor recusada (${req.kind}): ${e.message}`);
    else console.error('[api] falha ao criar a proposta do tutor:', e);
    return null;
  }
}

/**
 * Os fatos do turno: situação de estudos + plano, trechos dos materiais (se o aluno não os desligou), a janela do histórico e,
 * só nos modos que aceitam propostas, os ids para propor mudanças. O que entra aqui é o que `AI_DATA_FIELDS`
 * (packages/contracts) lista ao aluno: quem acrescentar uma seção acrescenta o item lá (apps/api/test/ai-data-fields.test.ts).
 */
function buildRequest(db: Db, input: TutorTurnInput, clock: Clock, llm: LlmClient, work?: WorkContext): TutorRequest {
  const { student, thread } = input;
  // Uma leitura da Situação do aluno por turno: o contexto do Tutor e o plano de hoje usam a mesma.
  const situation = loadStudentSituation(db, student.id, studentToday(input.today, clock()));
  const study = studyDataFrom(situation, thread.subject_id);
  const plan = studyPlanContext(db, student.id, thread.subject_id, situation);
  if (plan) study.plan = plan;
  const materials = materialsForPrompt(db, { userId: student.id, subjectId: thread.subject_id, query: input.question, limit: MATERIALS_LIMIT });
  const history = all<MessageRow>(
    db,
    'select * from (select * from chat_messages where thread_id = ? order by id desc limit ?) order by id',
    thread.id, HISTORY_SIZE,
  ).map((m) => ({ role: m.role, content: m.content }));
  return {
    student: { firstName: student.name.split(/\s+/)[0] || student.name, level: student.level },
    subjectName: thread.subject_name,
    study,
    materials,
    history,
    // O modo trabalho não propõe nada: sem ids de proposta no pedido (e, no Claude, sem ferramentas).
    ...(work ? { work } : acceptsProposals(llm.mode) ? { refs: proposalRefs(db, student.id, situation, thread.subject_id) } : {}),
  };
}
