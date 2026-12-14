import { z } from 'zod';

/**
 * Domínios: as partes dos dados de estudo do aluno que uma escrita pode alterar. Quem escreve (rota, ação de estudo,
 * proposta da IA, sync) diz QUAIS domínios mudaram; quem mostra (o front) sabe quais consultas leem cada domínio e
 * recarrega só essas. O servidor nunca conhece chaves de cache do front, e o front nunca adivinha o que uma escrita mexeu.
 *
 * Esta é a lista única: as ações de estudo e as propostas da IA usam estes mesmos nomes. Fora dela ficam de propósito
 * os dados de infraestrutura (sync, LEX, dispositivos, administração): ninguém os altera "por domínio".
 *
 *  subjects         disciplinas (nome, cor, média-alvo)         topics           tópicos do plano de ensino
 *  goals            metas do dia                                 study_sessions   tempo estudado (cronômetro e registro manual)
 *  assignments      trabalhos (status, nota, peso)               lessons          aulas
 *  changes          novidades do sync                            profile          conta do aluno (meta semanal, nível)
 *  study_profile    diagnóstico de estudo                        plan_adjustments ajustes do plano (prova, tempo, foco)
 *  chat             conversas e mensagens do Tutor               materials        materiais enviados para o Tutor
 *  tracks           trilhas dos trabalhos (etapas, enunciado, política de IA e registro do processo)
 */
export const DOMAINS = [
  'subjects',
  'topics',
  'goals',
  'study_sessions',
  'assignments',
  'lessons',
  'changes',
  'profile',
  'study_profile',
  'plan_adjustments',
  'chat',
  'materials',
  'tracks',
] as const;

export const domainSchema = z.enum(DOMAINS);
export type Domain = z.infer<typeof domainSchema>;

/** "Estes domínios mudaram": vai no SSE do chat e na resposta das ações de estudo e das propostas confirmadas. */
export const changedDomainsSchema = z.object({ domains: z.array(domainSchema).min(1) });
export type ChangedDomains = z.infer<typeof changedDomainsSchema>;
