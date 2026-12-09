import { z } from 'zod';
import { domainSchema } from './domains';
import { goalInputSchema, goalPatchSchema } from './study';
import { topicInputSchema, topicPatchSchema } from './subjects';

/**
 * Ações de estudo: as escritas que mudam o estudo do aluno (metas do dia, tópicos). Quem chama monta uma lista de
 * ações; o módulo `applyStudyActions` (api/modules/actions) valida, confere o dono e aplica tudo numa transação só.
 * Chamadores: rotas HTTP, "Levar para as metas" do Plano de estudos, seed de demonstração e, no futuro, propostas do
 * Tutor IA confirmadas pelo aluno.
 */

/** Máximo de ações num lote (um dia do plano cabe com folga). */
export const STUDY_ACTIONS_MAX = 50;

export const goalCreateActionSchema = goalInputSchema.extend({
  type: z.literal('goal.create'),
  /** `skip`: não cria se já houver meta igual (mesma disciplina, dia e descrição). Padrão `create`. */
  ifExists: z.enum(['create', 'skip']).default('create'),
  /** Vínculo da meta (vem do Plano de estudos; o Tutor só pode citar o tópico). Tem de ser do aluno e da mesma disciplina. */
  topicId: z.number().int().nullish().transform((v) => v ?? null),
  assignmentId: z.number().int().nullish().transform((v) => v ?? null),
});

export const topicCreateActionSchema = topicInputSchema.extend({
  type: z.literal('topic.create'),
  subjectId: z.number().int(),
});

export const goalUpdateActionSchema = goalPatchSchema.extend({
  type: z.literal('goal.update'),
  goalId: z.number().int(),
});

export const topicUpdateActionSchema = topicPatchSchema.extend({
  type: z.literal('topic.update'),
  topicId: z.number().int(),
});

/**
 * "Entreguei fora do LEX" (e-mail, papel): anotação do aluno no trabalho. O LEX continua dono da situação; o app só
 * deixa de cobrar o trabalho. `delivered: false` desfaz a anotação.
 */
export const assignmentDeliverActionSchema = z.object({
  type: z.literal('assignment.deliver'),
  assignmentId: z.number().int(),
  delivered: z.boolean(),
});

export const studyActionSchema = z.discriminatedUnion('type', [
  goalCreateActionSchema,
  goalUpdateActionSchema,
  topicCreateActionSchema,
  topicUpdateActionSchema,
  assignmentDeliverActionSchema,
]);
export type StudyAction = z.infer<typeof studyActionSchema>;
export type StudyActionInput = z.input<typeof studyActionSchema>;
export type StudyActionType = StudyAction['type'];

export const studyActionsSchema = z
  .array(studyActionSchema)
  .max(STUDY_ACTIONS_MAX, `No máximo ${STUDY_ACTIONS_MAX} ações de uma vez.`);

export const studyActionOutcomeSchema = z.object({
  type: z.enum(['goal.create', 'goal.update', 'topic.create', 'topic.update', 'assignment.deliver']),
  /** Id do registro criado, alterado ou (em `skipped`) do que já existia. */
  id: z.number().int(),
  outcome: z.enum(['created', 'updated', 'skipped']),
});
export type StudyActionOutcome = z.infer<typeof studyActionOutcomeSchema>;

export const studyActionsResultSchema = z.object({
  /** Um item por ação, na mesma ordem. */
  results: z.array(studyActionOutcomeSchema),
  /** Domínios alterados (a lista única de `domains.ts`; sem repetição; vazio se nada foi gravado). */
  changed: z.array(domainSchema),
});
export type StudyActionsResult = z.infer<typeof studyActionsResultSchema>;

/**
 * O que o Tutor IA pode PROPOR (nunca aplica sozinho: o aluno confirma). É um recorte estrito das ações acima:
 * criar meta, marcar meta como feita ou mudar o dia, mudar status ou prazo de tópico, marcar um trabalho como entregue
 * fora do LEX (ou desfazer). Campo a mais = proposta recusada (o modelo recebe o erro).
 *
 * O que a IA NUNCA faz (não entra aqui, nem como campo opcional):
 *  - apagar qualquer coisa (apagar disciplina leva junto tópicos, metas, aulas, trabalhos, conversas e materiais; não há lixeira);
 *  - nota, situação, título e prazo de trabalho (vêm da faculdade) e o peso do trabalho (muda a projeção de notas); só a
 *    anotação "entreguei fora do LEX" é do aluno;
 *  - sessão de estudo (tempo que o aluno não estudou falsificaria o Progresso e a prioridade do plano);
 *  - respostas do diagnóstico e meta semanal;
 *  - conta, sessões de login, administração, LEX, materiais e sincronização;
 *  - reescrever texto do aluno (descrição de meta, anotações e título de tópico), criar tópico ou disciplina;
 *  - repetir meta idêntica (`ifExists`: só o Plano de estudos usa) e criar meta fora de hoje até hoje + 6 dias
 *    (o limite de datas é conferido por quem monta a proposta, que conhece "hoje"; o módulo não conhece).
 */
export const tutorActionSchema = z.discriminatedUnion('type', [
  goalCreateActionSchema.omit({ ifExists: true, assignmentId: true }).strict(),
  goalUpdateActionSchema.pick({ type: true, goalId: true, done: true, goalDate: true }).strict(),
  topicUpdateActionSchema.pick({ type: true, topicId: true, status: true, dueDate: true }).strict(),
  // O Tutor só propõe marcar (desfazer é no app): `delivered` é sempre `true`.
  assignmentDeliverActionSchema.extend({ delivered: z.literal(true) }).strict(),
]);
export type TutorAction = z.infer<typeof tutorActionSchema>;

/** Entrada da ferramenta "propor ações" do Tutor (o topo de um schema de ferramenta precisa ser um objeto). */
export const tutorProposalInputSchema = z.object({
  /** Frase curta que o aluno lê no cartão de confirmação. */
  summary: z.string().trim().min(1).max(300),
  actions: z.array(tutorActionSchema).min(1).max(10),
});
export type TutorProposalInput = z.infer<typeof tutorProposalInputSchema>;
