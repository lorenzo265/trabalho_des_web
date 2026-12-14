import { z } from 'zod';
import { isoDateTime } from './common';

/**
 * Trilha do trabalho: o caminho do enunciado até a entrega, com o aluno entendendo a matéria (docs/adr/0005-trilha-do-trabalho.md).
 * O app NUNCA produz o texto que o aluno entrega; as etapas, a Escada de dicas e a Política de IA existem para isso.
 */

/** Quantidade de etapas; `n` vai de 1 a `TRACK_STAGE_COUNT`. */
export const TRACK_STAGE_COUNT = 7;

export interface TrackStageInfo {
  n: number;
  /** Nome curto, na voz do aluno. */
  title: string;
  /** O que o aluno faz nesta etapa (uma frase). */
  what: string;
  /** Onde a etapa acontece: `app` = a tela da trilha; `tutor` = a conversa do Tutor em modo trabalho. */
  where: 'app' | 'tutor';
}

export const TRACK_STAGES: readonly TrackStageInfo[] = [
  { n: 1, title: 'Entender o enunciado', what: 'Cole o enunciado, diga com as suas palavras o que é pedido e como será avaliado.', where: 'app' },
  { n: 2, title: 'Descobrir o que falta saber', what: 'Responda perguntas sobre a matéria do trabalho. As que você errar mostram o que estudar.', where: 'tutor' },
  { n: 3, title: 'Aprender o que falta', what: 'Estude só os conceitos que a etapa 2 mostrou, com exemplos de um problema diferente do seu.', where: 'tutor' },
  { n: 4, title: 'Planejar', what: 'Divida o trabalho em partes e marque quando termina cada uma, antes do prazo.', where: 'app' },
  { n: 5, title: 'Fazer', what: 'Você produz o trabalho. O Tutor comenta o que fez, segundo os critérios, mas não escreve por você.', where: 'tutor' },
  { n: 6, title: 'Conferir antes de entregar', what: 'Passe pelos critérios do enunciado, um a um, e anote o que ainda falta.', where: 'app' },
  { n: 7, title: 'Entregar e fechar', what: 'Entregue no LEX e feche a trilha. O resumo do processo fica guardado para você.', where: 'app' },
] as const;

/** Política de IA da atividade: o que o Tutor pode fazer nela. Por enquanto quem escolhe é o aluno; a meta é o professor definir. */
export const TRACK_POLICIES = ['sem_ia', 'entender', 'orientar'] as const;
export const trackPolicySchema = z.enum(TRACK_POLICIES);
export type TrackPolicy = z.infer<typeof trackPolicySchema>;

export const TRACK_POLICY_INFO: Record<TrackPolicy, { label: string; what: string }> = {
  sem_ia: { label: 'Sem IA', what: 'O Tutor não responde sobre esta atividade.' },
  entender: { label: 'Entender', what: 'O Tutor explica a matéria por trás da atividade, sem comentar o que você produziu.' },
  orientar: { label: 'Orientar', what: 'O Tutor explica a matéria e comenta o que você fez, segundo os critérios, sem escrever nem refazer por você.' },
};
export const DEFAULT_TRACK_POLICY: TrackPolicy = 'orientar';

/**
 * Escada de dicas: o nível de ajuda que o Tutor pode dar. Só sobe depois de uma tentativa nova do aluno; nenhum degrau entrega
 * a resposta final. Os limiares são valores iniciais a calibrar no piloto.
 */
export const HINT_LEVELS = [
  { level: 0, name: 'Pergunta', what: 'O Tutor devolve uma pergunta que ajuda você a achar o caminho.' },
  { level: 1, name: 'Pista conceitual', what: 'O Tutor aponta o conceito da matéria que se aplica, sem aplicá-lo ao seu caso.' },
  { level: 2, name: 'Passo parcial', what: 'O Tutor mostra o primeiro passo ou a estrutura do raciocínio, não o resto.' },
  { level: 3, name: 'Exemplo análogo', what: 'O Tutor resolve um problema parecido, mas diferente do seu.' },
  { level: 4, name: 'Encaminhamento', what: 'Hora de falar com o professor ou o monitor. O app resume o que você já tentou.' },
] as const;
export const HINT_MAX_LEVEL = 4;
export const hintLevelSchema = z.number().int().min(0).max(HINT_MAX_LEVEL);
export type HintLevel = z.infer<typeof hintLevelSchema>;

/** Quantas tentativas novas o aluno precisa mostrar para subir um degrau (valor inicial; calibrar no piloto). */
export const ATTEMPTS_TO_CLIMB = 1;

export const TRACK_BRIEF_MAX = 8000;

export const trackStageStatusSchema = z.enum(['pendente', 'feita', 'pulada']);
export type TrackStageStatus = z.infer<typeof trackStageStatusSchema>;

export const trackStageSchema = z.object({
  n: z.number().int().min(1).max(TRACK_STAGE_COUNT),
  status: trackStageStatusSchema,
  at: isoDateTime.nullable(),
});
export type TrackStage = z.infer<typeof trackStageSchema>;

/** O que ficou registrado do processo: do aluno, só dele (resumo para o professor só com o consentimento dele, ainda não existe). */
export const trackRecordSchema = z.object({
  attempts: z.number().int(),
  /** Quantas vezes o Tutor deu dica em cada degrau (índice = nível). */
  hints: z.array(z.number().int()).length(HINT_MAX_LEVEL + 1),
  /** Pedidos para o Tutor fazer o trabalho que ele recusou. */
  refused: z.number().int(),
});
export type TrackRecord = z.infer<typeof trackRecordSchema>;

export const trackSchema = z.object({
  assignmentId: z.number().int(),
  /** Enunciado colado pelo aluno; `null` enquanto não colou. */
  brief: z.string().nullable(),
  policy: trackPolicySchema,
  /** Degrau da Escada de dicas em que o Tutor está agora. */
  hintLevel: hintLevelSchema,
  /** Tentativas mostradas desde a última subida. */
  attemptsSinceHint: z.number().int(),
  stages: z.array(trackStageSchema).length(TRACK_STAGE_COUNT),
  record: trackRecordSchema,
  /** A conversa do Tutor deste trabalho (modo trabalho); `null` enquanto o aluno não a abriu. */
  threadId: z.number().int().nullable(),
  updatedAt: isoDateTime.nullable(),
});
export type Track = z.infer<typeof trackSchema>;

export const trackInputSchema = z.object({
  brief: z.string().max(TRACK_BRIEF_MAX).nullish().transform((v) => (v && v.trim() ? v.trim() : null)).optional(),
  policy: trackPolicySchema.optional(),
});
export type TrackInput = z.input<typeof trackInputSchema>;

export const trackStageInputSchema = z.object({ status: trackStageStatusSchema });
export type TrackStageInput = z.infer<typeof trackStageInputSchema>;

/** Uma linha por trabalho que já tem trilha: o que as telas Hoje e Trabalhos mostram ao lado do prazo. */
export const trackSummarySchema = z.object({
  assignmentId: z.number().int(),
  policy: trackPolicySchema,
  done: z.number().int(),
  skipped: z.number().int(),
  /** Primeira etapa pendente (1 a 7); `null` quando as sete estão feitas ou puladas. */
  currentStage: z.number().int().min(1).max(TRACK_STAGE_COUNT).nullable(),
});
export type TrackSummary = z.infer<typeof trackSummarySchema>;

/** Primeira etapa pendente de uma lista de estados, ou `null` se não sobra nenhuma. */
export function currentStageOf(stages: readonly { n: number; status: TrackStageStatus }[]): number | null {
  const open = [...stages].sort((a, b) => a.n - b.n).find((s) => s.status === 'pendente');
  return open ? open.n : null;
}
