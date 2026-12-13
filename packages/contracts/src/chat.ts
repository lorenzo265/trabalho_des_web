import { z } from 'zod';
import { dateOnly, isoDateTime, LIMITS } from './common';
import { changedDomainsSchema } from './domains';

export const threadSchema = z.object({
  id: z.number().int(),
  subjectId: z.number().int().nullable(),
  subjectName: z.string().nullable(),
  subjectColor: z.string().nullable(),
  /** Trabalho a que a conversa pertence (modo trabalho do Tutor, Trilha do trabalho); `null` nas conversas comuns. */
  assignmentId: z.number().int().nullable().default(null),
  title: z.string().nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Thread = z.infer<typeof threadSchema>;

export const threadInputSchema = z.object({
  subjectId: z.number().int().nullish().transform((v) => v ?? null),
  title: z.string().trim().max(80).nullish().transform((v) => v || null),
});
export type ThreadInput = z.input<typeof threadInputSchema>;

export const chatRoleSchema = z.enum(['user', 'assistant']);

export const messageSchema = z.object({
  id: z.number().int(),
  threadId: z.number().int(),
  role: chatRoleSchema,
  content: z.string(),
  createdAt: isoDateTime,
});
export type Message = z.infer<typeof messageSchema>;

/**
 * O que a mensagem é, no modo trabalho (conversa de um trabalho): `conversar` (padrão), `tentativa` (o aluno mostra o que
 * produziu; conta para subir a Escada de dicas) ou `mais_ajuda` (pede o degrau seguinte). Fora do modo trabalho é ignorado.
 */
export const messageIntentSchema = z.enum(['conversar', 'tentativa', 'mais_ajuda']);
export type MessageIntent = z.infer<typeof messageIntentSchema>;

export const messageInputSchema = z.object({
  content: z.string().trim().min(1, 'Escreva uma mensagem.').max(LIMITS.chatMessageMax),
  intent: messageIntentSchema.optional(),
  /** Data local do aluno (AAAA-MM-DD), para o Tutor saber o que é "hoje"; sem ela o servidor usa America/Sao_Paulo. */
  today: dateOnly.optional(),
});
export type MessageInput = z.infer<typeof messageInputSchema>;

export const threadWithMessagesSchema = z.object({
  thread: threadSchema,
  items: z.array(messageSchema),
});
export type ThreadWithMessages = z.infer<typeof threadWithMessagesSchema>;

/**
 * `GET /api/chats/quota`: quantas perguntas ao Tutor ainda cabem no teto diário de IA (ADR 0003). Com `null` nos dois (modo
 * demonstração) não há teto. O aviso "restam N perguntas hoje" do Tutor lê daqui.
 */
export const aiQuotaSchema = z.object({
  limit: z.number().int().nullable(),
  remaining: z.number().int().nullable(),
});
export type AiQuota = z.infer<typeof aiQuotaSchema>;

export const sseTokenSchema = z.object({ t: z.string() });
export const sseErrorSchema = z.object({ code: z.string(), message: z.string() });

/**
 * Contrato SSE de `POST /api/chats/:id/messages` (corpo `{content, today?}`). Cada evento vira, no fio,
 * `event: <event>\ndata: <JSON de data>\n\n`. A união é a fonte da verdade dos dois lados (API e web).
 *   user     Message            mensagem do aluno já gravada
 *   token    {t}                pedaço da resposta
 *   done     Message            resposta completa gravada
 *   error    {code, message}    falha da IA; mensagem amigável
 *   changed  {domains}          dados do aluno mudaram; o front recarrega o que lê esses domínios (o turno do Tutor não o emite: quem
 *                               altera é a confirmação da proposta, que devolve `changed` na resposta do POST)
 *   proposal {id, kind, summary, expiresAt}  a IA propõe uma mudança; ela só vale se o aluno confirmar (POST comum)
 * Regra de compatibilidade: quem recebe IGNORA evento que não conhece (o PWA pode estar com um front antigo em cache).
 */
/**
 * O servidor emite `proposal` depois de validar e gravar a proposta da IA (`proposals.ts`). `kind` é `study_actions` ou
 * `plan_adjustment`. O texto de `summary` é o que a IA diz; o cartão mostra também as linhas `details` de
 * `GET /api/chats/:id/proposals`, e a confirmação é `POST /api/proposals/:id/confirm` pelo `id`.
 */
export const chatProposalSchema = z.object({
  id: z.number().int(),
  kind: z.string().min(1).max(60),
  summary: z.string().min(1).max(500),
  expiresAt: isoDateTime,
});
export type ChatProposal = z.infer<typeof chatProposalSchema>;

export const chatEventSchema = z.discriminatedUnion('event', [
  z.object({ event: z.literal('user'), data: messageSchema }),
  z.object({ event: z.literal('token'), data: sseTokenSchema }),
  z.object({ event: z.literal('done'), data: messageSchema }),
  z.object({ event: z.literal('error'), data: sseErrorSchema }),
  z.object({ event: z.literal('changed'), data: changedDomainsSchema }),
  z.object({ event: z.literal('proposal'), data: chatProposalSchema }),
]);
export type ChatEvent = z.infer<typeof chatEventSchema>;
export type ChatEventName = ChatEvent['event'];
