import type { HintLevel, MessageIntent } from '@edumind/contracts';
import type { Db } from '../../db/db';
import type { WorkContext, WorkLevel } from '../chat/llm';
import { checkRequest, REFUSALS } from './guard';
import { decideHint } from './hints';
import { ensureTrackRow, recordEvent, requireAssignment, saveHintState } from './repo';

/** Limite de tamanho da resposta no modo trabalho (camada estrutural): as regras pedem ~150 palavras. */
export const WORK_MAX_CHARS = 1800;
export const WORK_TRUNCATED = '\n\n_[resposta encurtada: no modo trabalho o Tutor responde em poucas linhas]_';

/** A pergunta do aluno que é pedido (e não texto dele) está nas primeiras linhas; o resto de uma tentativa é o trabalho dele. */
const ATTEMPT_HEAD = 160;

export const SEM_IA_TEXT =
  'Esta atividade está marcada como **Sem IA**: o Tutor não responde sobre ela. A política fica na tela da trilha do trabalho.';
export const NEED_ATTEMPT_TEXT =
  'Antes de eu dar uma pista mais direta, mostre o que você tentou depois da última dica: escreva o que fez (mesmo que esteja errado) e envie como **tentativa**. Aí eu comento e libero o próximo degrau.';
const handoffText = (attempts: number): string =>
  [
    'Chegou a hora de falar com quem avalia: leve a dúvida ao **professor ou ao monitor**. Para a conversa render, leve:',
    '',
    '1. o enunciado do trabalho;',
    `2. o que você já tentou (${attempts ? `registrei ${attempts} tentativa${attempts > 1 ? 's' : ''} neste trabalho` : 'escreva o que fez até aqui'});`,
    '3. a pergunta exata em que você travou, numa frase.',
    '',
    'Depois, volte e marque a etapa como feita ou pulada.',
  ].join('\n');

export type PreparedWorkTurn =
  /** O turno responde com este texto, sem chamar a IA (e sem gastar a cota diária). */
  | { kind: 'free'; text: string }
  /** O turno chama a IA em modo trabalho, com este contexto. */
  | { kind: 'ai'; work: WorkContext };

/**
 * O que um turno de conversa de trabalho faz antes de qualquer IA, na ordem: política Sem IA → pedido que o Tutor não atende
 * (guard.ts) → Escada de dicas (hints.ts). Grava o estado da Escada e o Registro do processo (só contagens). Roda dentro do
 * turno, depois de a pergunta do aluno estar gravada.
 */
export function prepareWorkTurn(
  db: Db,
  a: { userId: number; assignmentId: number; question: string; intent: MessageIntent | undefined; now: string },
): PreparedWorkTurn {
  const assignment = requireAssignment(db, a.userId, a.assignmentId);
  const track = ensureTrackRow(db, a.userId, a.assignmentId, a.now);
  if (track.policy === 'sem_ia') return { kind: 'free', text: SEM_IA_TEXT };

  const verdict = checkRequest(a.intent === 'tentativa' ? a.question.slice(0, ATTEMPT_HEAD) : a.question);
  if (verdict.blocked) {
    recordEvent(db, track.id, 'pedido_recusado', null, a.now);
    return { kind: 'free', text: REFUSALS[verdict.reason] };
  }

  const { state, decision } = decideHint({ level: track.hint_level as HintLevel, attempts: track.attempts_since_hint }, a.intent);
  if (a.intent === 'tentativa') recordEvent(db, track.id, 'tentativa', null, a.now);
  if (state.level !== track.hint_level || state.attempts !== track.attempts_since_hint) saveHintState(db, track.id, state.level, state.attempts, a.now);

  if (decision.kind === 'need_attempt') return { kind: 'free', text: NEED_ATTEMPT_TEXT };
  if (decision.kind === 'handoff') {
    recordEvent(db, track.id, 'encaminhamento', state.level, a.now);
    const attempts = (db.prepare("select count(*) as n from work_track_events where track_id = ? and kind = 'tentativa'").get(track.id) as { n: number }).n;
    return { kind: 'free', text: handoffText(attempts) };
  }
  recordEvent(db, track.id, 'dica', decision.level, a.now);
  return {
    kind: 'ai',
    work: {
      title: assignment.title,
      dueDate: assignment.dueDate,
      policy: track.policy,
      level: decision.level as WorkLevel,
      attempt: a.intent === 'tentativa',
      brief: track.brief,
    },
  };
}
