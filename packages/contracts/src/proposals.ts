import { z } from 'zod';
import { tutorActionSchema, tutorProposalInputSchema, studyActionOutcomeSchema } from './actions';
import { dateOnly, isoDateTime } from './common';
import { domainSchema } from './domains';
import { PLAN_HORIZON_DAYS, planAdjustmentSchema } from './plan';

/**
 * Propostas da IA: o Professor Tutor PROPÕE uma mudança, o aluno confirma num cartão (um POST comum) e só então ela
 * é aplicada. A proposta fica numa tabela própria do servidor (`proposals`): o que o aluno confirma é exatamente o
 * que a IA propôs e foi validado, e o front não consegue ampliar nem trocar o conteúdo.
 *
 * Dois tipos, os dois já fechados em outros contratos:
 *  - `study_actions`: ações de estudo do recorte da IA (`tutorProposalInputSchema`: criar meta, marcar meta como feita
 *    ou mudar o dia, mudar status ou prazo de tópico);
 *  - `plan_adjustment`: um ajuste do plano (`planAdjustmentSchema`: prova, tempo, trabalho pronto, foco).
 * A IA nunca apaga nada e nunca mexe em nota, peso, sessão de estudo, conta ou dados do LEX (veja `actions.ts`).
 */

export const PROPOSAL_KINDS = ['study_actions', 'plan_adjustment'] as const;
export const proposalKindSchema = z.enum(PROPOSAL_KINDS);
export type ProposalKind = z.infer<typeof proposalKindSchema>;

/** `pending` espera o aluno; `applied`/`rejected` são decisões; `expired` passou de 24 h; `failed` não pôde ser aplicada. */
export const PROPOSAL_STATUSES = ['pending', 'applied', 'rejected', 'expired', 'failed'] as const;
export const proposalStatusSchema = z.enum(PROPOSAL_STATUSES);
export type ProposalStatus = z.infer<typeof proposalStatusSchema>;

/** Uma proposta que o aluno não decidiu em 24 h expira (conferida ao ler e ao confirmar, sem tarefa agendada). */
export const PROPOSAL_TTL_HOURS = 24;

/** A IA só propõe metas de hoje até hoje + 6 (o horizonte do Plano de estudos). */
export const PROPOSAL_GOAL_DAYS_AHEAD = PLAN_HORIZON_DAYS - 1;

/** Entrada da ferramenta "propor ajuste do plano" do Tutor. */
export const planAdjustmentProposalInputSchema = z.object({
  /** Frase curta que o aluno lê no cartão de confirmação. */
  summary: tutorProposalInputSchema.shape.summary,
  adjustment: planAdjustmentSchema,
});
export type PlanAdjustmentProposalInput = z.infer<typeof planAdjustmentProposalInputSchema>;

/** O que fica gravado na proposta (o tipo vai em outra coluna): só o que o servidor vai aplicar. */
export const studyActionsPayloadSchema = z.object({ actions: z.array(tutorActionSchema).min(1).max(10) });
export const planAdjustmentPayloadSchema = z.object({ adjustment: planAdjustmentSchema });

/** O que a confirmação gravou: os domínios alterados e, nas ações de estudo, o resultado de cada ação. */
export const proposalResultSchema = z.object({
  changed: z.array(domainSchema),
  results: z.array(studyActionOutcomeSchema).optional(),
  /** Ajuste do plano: id do ajuste criado ou do que já valia. */
  adjustmentId: z.number().int().optional(),
});
export type ProposalResult = z.infer<typeof proposalResultSchema>;

/** A proposta como o front a vê (cartão de confirmação). */
export const proposalSchema = z.object({
  id: z.number().int(),
  /** Conversa em que o Tutor propôs; `null` se a conversa foi apagada. */
  threadId: z.number().int().nullable(),
  kind: proposalKindSchema,
  /** A frase da IA (o que ela diz que vai fazer). */
  summary: z.string(),
  /** O que o servidor vai mesmo aplicar, montado a partir dos dados do aluno: uma linha por mudança. */
  details: z.array(z.string()),
  status: proposalStatusSchema,
  createdAt: isoDateTime,
  expiresAt: isoDateTime,
  decidedAt: isoDateTime.nullable(),
  /** Por que não foi aplicada (`failed`); `null` nos outros casos. */
  error: z.string().nullable(),
  /** Domínios que a confirmação alterou (vazio enquanto não foi aplicada). */
  changed: z.array(domainSchema),
});
export type Proposal = z.infer<typeof proposalSchema>;

/** `GET /api/chats/:id/proposals?today=` */
export const proposalListSchema = z.object({ items: z.array(proposalSchema) });
export type ProposalList = z.infer<typeof proposalListSchema>;

/** Corpo opcional de confirmar e recusar: a data local do aluno (sem ela, America/Sao_Paulo). */
export const proposalDecisionInputSchema = z.object({ today: dateOnly.optional() });
export type ProposalDecisionInput = z.infer<typeof proposalDecisionInputSchema>;

/** `POST /api/proposals/:id/confirm`: a proposta atualizada e os domínios alterados (o front recarrega as telas que os leem). */
export const proposalConfirmResponseSchema = z.object({
  proposal: proposalSchema,
  changed: z.array(domainSchema),
});
export type ProposalConfirmResponse = z.infer<typeof proposalConfirmResponseSchema>;

/** `POST /api/proposals/:id/reject` */
export const proposalRejectResponseSchema = z.object({ proposal: proposalSchema });
export type ProposalRejectResponse = z.infer<typeof proposalRejectResponseSchema>;
