import type { ProposalKind, StudyLevel, TrackPolicy } from '@edumind/contracts';
import type { MaterialHit } from '../materials/search';
import type { StudyData } from './study-context';

export interface LlmTurn {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Pedido ao modelo: UMA forma só, com os fatos do turno. Cada adapter traduz para si
 * (Demo lê os fatos; OpenRouter e Claude montam o texto com `renderTutorPrompt`).
 * Não há campo para e-mail nem sobrenome: o que não está aqui não sai do servidor.
 */
/**
 * Modo trabalho do Tutor (ADR 0005): a conversa é de um trabalho que vale nota. O pedido leva só o que a ajuda precisa (o
 * trabalho, o enunciado que o aluno colou, a política e o degrau da Escada de dicas); não leva o resto da situação de estudos
 * nem as ids de proposta, e o modelo não recebe ferramenta nenhuma.
 */
/** Os degraus da Escada de dicas em que a IA responde (o 4, Encaminhamento, não a chama). */
export type WorkLevel = 0 | 1 | 2 | 3;

export interface WorkContext {
  title: string;
  dueDate: string;
  policy: TrackPolicy;
  /** Degrau da Escada de dicas que o Tutor pode dar agora (0 a 3: o degrau 4 não chama a IA). */
  level: WorkLevel;
  /** O aluno mandou uma tentativa nesta mensagem (comentar o que ele fez, segundo os critérios). */
  attempt: boolean;
  /** Enunciado colado pelo aluno, ou `null`. */
  brief: string | null;
}

export interface TutorRequest {
  student: { firstName: string; level: StudyLevel };
  subjectName: string | null;
  /** Situação de estudos (tópicos, aulas, trabalhos, plano de hoje); `study.today` é a data local do aluno. */
  study: StudyData;
  /** Trechos dos materiais encontrados para a pergunta (até 4; podem ser zero). */
  materials: MaterialHit[];
  /** Últimas mensagens da conversa; a última é a pergunta atual do aluno. */
  history: LlmTurn[];
  /** Ids para propor mudanças; ausente = o modelo não tem do que falar (e o OpenRouter, só de texto, ignora). */
  refs?: ProposalRefs;
  /** Presente = modo trabalho (regras próprias, sem ferramentas, sem `refs`). */
  work?: WorkContext;
}

/**
 * Um pedido de proposta feito pelo modelo (ferramenta do Claude ou frase reconhecida pelo demo). `input` é o que o modelo
 * mandou, SEM confiança: quem cria a proposta (`createProposal`) valida o formato e confere os ids contra o aluno.
 */
export interface ProposalRequest {
  kind: ProposalKind;
  input: unknown;
}

/** Um item da resposta: um pedaço de texto ou, no máximo uma vez por turno, o pedido de uma proposta. */
export type LlmItem = string | { proposal: ProposalRequest };

/**
 * O que o Tutor pode enxergar para PROPOR uma mudança: os ids (e só eles, com o nome para o modelo reconhecer) das
 * disciplinas, tópicos em aberto, metas ainda não feitas dos próximos 7 dias e trabalhos a fazer do próprio aluno.
 * Sem este bloco o modelo não tem como apontar "o tópico X" numa proposta. Montado por `proposals/refs.ts`.
 */
export interface ProposalRefs {
  /** Data local do aluno (AAAA-MM-DD): as datas das propostas partem dela. */
  today: string;
  subjects: { id: number; name: string }[];
  topics: { id: number; subjectId: number; title: string; status: 'pendente' | 'estudando'; dueDate: string | null }[];
  goals: { id: number; subjectId: number; date: string; description: string }[];
  assignments: { id: number; subjectId: number; title: string; dueDate: string }[];
}

export type AiMode = 'demo' | 'openrouter' | 'anthropic';

/**
 * O modo aceita propostas de mudança (Claude, com ferramentas, e a demonstração, que reconhece frases). O OpenRouter é só de
 * texto: os ids das propostas (`refs`) não têm uso nele e, por dado mínimo, nem saem do servidor.
 */
export const acceptsProposals = (mode: AiMode): boolean => mode !== 'openrouter';

/** Cliente do Professor Tutor: devolve a resposta em pedaços de texto (streaming) e, se o modelo quiser, um pedido de proposta. */
export interface LlmClient {
  /** `demo` = resposta simulada (sem chave); `openrouter` e `anthropic` = IA real. */
  readonly mode: AiMode;
  /** Cancelar pelo `signal` encerra o iterável sem erro. Falhas viram `LlmError`. */
  stream(req: TutorRequest, signal?: AbortSignal): AsyncIterable<LlmItem>;
}

/** Falha da IA com mensagem já amigável para o aluno. */
export class LlmError extends Error {
  /** `true` = o texto parcial não deve ser gravado (ex.: recusa do modelo no meio da resposta). */
  readonly discardPartial: boolean;
  constructor(
    public readonly code: string,
    message: string,
    opts: { discardPartial?: boolean } = {},
  ) {
    super(message);
    this.discardPartial = opts.discardPartial ?? false;
  }
}
