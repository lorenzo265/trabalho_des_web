import { z } from 'zod';
import { dateOnly, isoDateTime, LIMITS } from './common';
import { changedDomainsSchema } from './domains';

export const threadSchema = z.object({
  id: z.number().int(),
  subjectId: z.number().int().nullable(),
  subjectName: z.string().nullable(),
  subjectColor: z.string().nullable(),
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

export const messageInputSchema = z.object({
  content: z.string().trim().min(1, 'Escreva uma mensagem.').max(LIMITS.chatMessageMax),
  /** Data local do aluno (AAAA-MM-DD), para o Tutor saber o que é "hoje"; sem ela o servidor usa America/Sao_Paulo. */
  today: dateOnly.optional(),
});
export type MessageInput = z.infer<typeof messageInputSchema>;

export const threadWithMessagesSchema = z.object({
  thread: threadSchema,
  items: z.array(messageSchema),
});
export type ThreadWithMessages = z.infer<typeof threadWithMessagesSchema>;

export const sseTokenSchema = z.object({ t: z.string() });
export const sseErrorSchema = z.object({ code: z.string(), message: z.string() });

/**
 * Contrato SSE de `POST /api/chats/:id/messages` (corpo `{content, today?}`). Cada evento vira, no fio,
 * `event: <event>\ndata: <JSON de data>\n\n`. A união é a fonte da verdade dos dois lados (API e web).
 *   user     Message            mensagem do aluno já gravada
 *   token    {t}                pedaço da resposta
 *   done     Message            resposta completa gravada
 *   error    {code, message}    falha da IA; mensagem amigável
 *   changed  {domains}          o turno alterou dados do aluno; o front recarrega o que lê esses domínios
 *   proposal {id, kind, summary, expiresAt}  a IA propõe uma mudança; ela só vale se o aluno confirmar (POST comum)
 * Regra de compatibilidade: quem recebe IGNORA evento que não conhece (o PWA pode estar com um front antigo em cache).
 */
/**
 * Só o formato: o servidor passa a emitir `proposal` quando as propostas da IA existirem. O texto de `summary` é o que
 * o cartão de confirmação mostra; os detalhes ficam gravados no servidor e a confirmação é `POST` pelo `id`.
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
