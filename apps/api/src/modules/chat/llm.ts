import type { StudyLevel } from '@edumind/contracts';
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
export interface TutorRequest {
  student: { firstName: string; level: StudyLevel };
  subjectName: string | null;
  /** Situação de estudos (tópicos, aulas, trabalhos, plano de hoje); `study.today` é a data local do aluno. */
  study: StudyData;
  /** Trechos dos materiais encontrados para a pergunta (até 4; podem ser zero). */
  materials: MaterialHit[];
  /** Últimas mensagens da conversa; a última é a pergunta atual do aluno. */
  history: LlmTurn[];
}

export type AiMode = 'demo' | 'openrouter' | 'anthropic';

/** Cliente do Professor Tutor: devolve a resposta em pedaços de texto (streaming). */
export interface LlmClient {
  /** `demo` = resposta simulada (sem chave); `openrouter` e `anthropic` = IA real. */
  readonly mode: AiMode;
  /** Cancelar pelo `signal` encerra o iterável sem erro. Falhas viram `LlmError`. */
  stream(req: TutorRequest, signal?: AbortSignal): AsyncIterable<string>;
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
