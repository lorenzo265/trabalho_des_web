import { z } from 'zod';
import { isoDateTime, LIMITS } from './common';

export const studyLevelSchema = z.enum(['medio', 'superior', 'concurso']);
export type StudyLevel = z.infer<typeof studyLevelSchema>;
export const roleSchema = z.enum(['user', 'admin']);
export type Role = z.infer<typeof roleSchema>;

export const userSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  email: z.string(),
  role: roleSchema,
  level: studyLevelSchema,
  /** Meta semanal de estudo, em minutos (Tela 5 — Progresso). */
  weeklyGoalMinutes: z.number().int(),
  createdAt: isoDateTime,
  lastLoginAt: isoDateTime.nullable(),
  /** Conta Google conectada: entra pelo botão "Entrar com Google". */
  google: z.boolean(),
  /** Conta com senha. Contas criadas pelo Google não têm senha e só entram pelo Google. */
  hasPassword: z.boolean(),
  /** Os trechos dos materiais vão ao serviço de IA junto da pergunta ao Tutor (padrão: sim; o aluno pode desligar). */
  aiShareMaterials: z.boolean(),
});
export type User = z.infer<typeof userSchema>;

export const registerInputSchema = z.object({
  name: z.string().trim().min(LIMITS.nameMin, 'Informe seu nome.').max(LIMITS.nameMax),
  email: z.string().trim().toLowerCase().pipe(z.email('E-mail inválido.')),
  password: z
    .string()
    .min(LIMITS.passwordMin, `A senha precisa ter pelo menos ${LIMITS.passwordMin} caracteres.`)
    .max(LIMITS.passwordMax, `A senha é longa demais (máximo ${LIMITS.passwordMax}).`),
  /** O aluno leu o aviso de privacidade (/privacidade). Sem isso não há conta: a caixa da tela é obrigatória. */
  acceptPrivacy: z.literal(true, { error: 'Para criar a conta, marque que leu o aviso de privacidade.' }),
});
export type RegisterInput = z.infer<typeof registerInputSchema>;

/** Conta nova pelo Google: o aviso de privacidade é mostrado e aceito antes de a conta ser criada. */
export const googleSignupInputSchema = z.object({
  acceptPrivacy: z.literal(true, { error: 'Para criar a conta, marque que leu o aviso de privacidade.' }),
});
export type GoogleSignupInput = z.infer<typeof googleSignupInputSchema>;

export const googleSignupResponseSchema = z.object({ user: userSchema, next: z.string() });
export type GoogleSignupResponse = z.infer<typeof googleSignupResponseSchema>;

/** O que a tela do aviso mostra enquanto a conta Google espera para ser criada. */
export const googleSignupPendingSchema = z.object({ email: z.string(), name: z.string() });
export type GoogleSignupPending = z.infer<typeof googleSignupPendingSchema>;

export const loginInputSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('E-mail inválido.')),
  password: z.string().min(1, 'Informe a senha.').max(200),
});
export type LoginInput = z.infer<typeof loginInputSchema>;

export const profilePatchSchema = z.object({
  name: z.string().trim().min(LIMITS.nameMin).max(LIMITS.nameMax).optional(),
  level: studyLevelSchema.optional(),
  weeklyGoalMinutes: z.number().int().min(LIMITS.weeklyGoalMinutesMin).max(LIMITS.weeklyGoalMinutesMax).optional(),
  aiShareMaterials: z.boolean().optional(),
});
export type ProfilePatch = z.infer<typeof profilePatchSchema>;

/**
 * Apagar a própria conta: conta com senha confirma com a senha; conta só do Google (sem senha), digitando o próprio
 * e-mail. O servidor decide qual dos dois vale (`hasPassword`); o outro campo é ignorado.
 */
export const deleteAccountInputSchema = z.object({
  password: z.string().max(200).optional(),
  email: z.string().max(200).optional(),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountInputSchema>;

export const authResponseSchema = z.object({ user: userSchema });
export type AuthResponse = z.infer<typeof authResponseSchema>;

export const appConfigSchema = z.object({
  appName: z.string(),
  /** `demo` = tutor de demonstração (sem chave); `openrouter` ou `anthropic` = IA real. */
  aiMode: z.enum(['demo', 'openrouter', 'anthropic']),
  /**
   * Quem recebe os dados do Tutor, em palavras: `Anthropic (Claude)`, `OpenRouter: <modelo>` ou `demonstração` (nada sai do
   * servidor). O aviso do Tutor o cita pelo nome.
   */
  aiProvider: z.string(),
  /** Login com Google: `true` com GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET configurados (ver docs/deploy.md). */
  googleEnabled: z.boolean(),
  /** Fonte dos scrapers: `mock` (portal de demonstração local) ou `portal` (faculdade real). */
  scraperSource: z.enum(['mock', 'portal']),
  /** Endereço do LEX (link "Abrir o LEX" do favorito); `null` fora do modo `portal`. */
  lexUrl: z.string().nullish(),
});
export type AppConfig = z.infer<typeof appConfigSchema>;
