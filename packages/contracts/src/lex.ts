import { z } from 'zod';

/**
 * Sessão do LEX (Blackboard) de um aluno. O LEX exige senha + MFA, então o aluno entra uma vez no próprio computador
 * (`npm run lex:login`) e envia só o arquivo de sessão (cookies). Senha e MFA nunca passam pelo EduMind.
 */
export const lexSessionStatusSchema = z.object({
  connected: z.boolean(),
  /** `ok` = sessão aceita na última leitura; `expired` = o LEX recusou: é preciso entrar de novo. */
  status: z.enum(['ok', 'expired']).nullable(),
  connectedAt: z.iso.datetime().nullable(),
  checkedAt: z.iso.datetime().nullable(),
});
export type LexSessionStatus = z.infer<typeof lexSessionStatusSchema>;

const cookieSchema = z.object({
  name: z.string().min(1).max(256),
  value: z.string().max(4096),
  domain: z.string().min(1).max(256),
  path: z.string().max(512).default('/'),
  expires: z.number().optional(),
  httpOnly: z.boolean().optional(),
  secure: z.boolean().optional(),
  sameSite: z.enum(['Strict', 'Lax', 'None']).optional(),
});

/** O que o `lex:login` grava (formato `storageState` do Playwright). Só os cookies interessam. */
export const lexSessionInputSchema = z.object({
  cookies: z.array(cookieSchema).min(1, 'O arquivo não tem cookies: refaça o login com `npm run lex:login`.').max(200),
  origins: z.array(z.unknown()).optional(),
});
export type LexSessionInput = z.input<typeof lexSessionInputSchema>;
