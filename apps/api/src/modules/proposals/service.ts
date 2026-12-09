import {
  PROPOSAL_GOAL_DAYS_AHEAD,
  PROPOSAL_TTL_HOURS,
  planAdjustmentPayloadSchema,
  planAdjustmentProposalInputSchema,
  proposalResultSchema,
  studyActionsPayloadSchema,
  tutorProposalInputSchema,
  type Domain,
  type PlanAdjustment,
  type Proposal,
  type ProposalKind,
  type ProposalResult,
  type ProposalStatus,
  type TutorAction,
} from '@edumind/contracts';
import { all, insert, one, run, type Db } from '../../db/db';
import type { ProposalRow } from '../../db/rows';
import { addDays, isRealDate } from '../../lib/dates';
import { DomainError, HttpError, notFound } from '../../lib/errors';
import { applyStudyActions } from '../actions/apply';
import { activeAdjustments, addAdjustment } from '../plan/adjustments';
import { checkAdjustment } from '../plan/engine';
import { isToDo, loadStudentSituation, type StudentSituation } from '../situation';
import { describeActions, describeAdjustment } from './describe';

/**
 * Propostas da IA: a IA PROPÕE, o aluno CONFIRMA, e só então a mudança é aplicada.
 *
 * Interface (tudo recebe o `userId`; proposta de outro aluno é `not_found`):
 *  - `createProposal`   valida o que o modelo mandou (formato, ids do aluno, datas) e grava como `pending` por 24 h;
 *  - `listProposals`    as propostas de uma conversa (as vencidas já saem como `expired`);
 *  - `confirmProposal`  numa transação: `pending` → `applied` (clique duplo = 409, vencida = 410), confere tudo de novo
 *                       e aplica por `applyStudyActions` (ações de estudo) ou `addAdjustment` com origem 'tutor'
 *                       (ajuste do plano). Se a aplicação falha, a proposta vira `failed` (422) e nada é gravado;
 *  - `rejectProposal`   `pending` → `rejected`.
 * Quem chama passa o "hoje" do aluno (data local) e o "agora" (instante ISO) para o módulo não ler relógio.
 * O módulo só cria o que o contrato permite à IA (`tutorProposalInputSchema`, `planAdjustmentSchema`): apagar, nota, peso,
 * sessão de estudo, conta e LEX não existem aqui.
 */

export interface ProposalClock {
  /** Data local do aluno (AAAA-MM-DD). */
  today: string;
  /** Instante atual (ISO). */
  now: string;
}

/** A proposta já foi decidida (clique duplo, ou outra aba): 409. */
const decided = () => new HttpError(409, 'conflict', 'Essa proposta já foi decidida.');
/** A proposta passou de 24 h: 410. */
const expired = () => new HttpError(410, 'proposal_expired', 'Essa proposta venceu. Peça de novo ao Professor Tutor.');

const parse = <T>(json: string | null): T | null => {
  if (json === null) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
};

const firstIssue = (issues: { message: string }[], fallback: string): string => issues[0]?.message ?? fallback;

// ---------------------------------------------------------------------------
// Conferência (na criação e de novo na confirmação)
// ---------------------------------------------------------------------------

const inWindow = (date: string, today: string): boolean => date >= today && date <= addDays(today, PROPOSAL_GOAL_DAYS_AHEAD);
const WINDOW_MESSAGE = `A IA só propõe metas de hoje até daqui a ${PROPOSAL_GOAL_DAYS_AHEAD} dias.`;

/**
 * Ids e datas das ações contra os dados do aluno. `applyStudyActions` confere o dono de novo ao aplicar; aqui a conferência
 * serve para recusar ANTES de mostrar o cartão (e a janela de hoje até hoje + 6, que o módulo de ações não conhece).
 */
function checkActions(db: Db, userId: number, s: StudentSituation, actions: readonly TutorAction[]): void {
  actions.forEach((a, i) => {
    const at = actions.length > 1 ? ` (ação ${i + 1})` : '';
    const bad = (message: string): never => {
      throw new DomainError('invalid', message + at);
    };
    switch (a.type) {
      case 'goal.create':
        if (!s.subjects.some((x) => x.id === a.subjectId)) bad('Não achei essa disciplina entre as suas.');
        if (!isRealDate(a.goalDate)) bad('A data da meta não existe.');
        if (!inWindow(a.goalDate, s.today)) bad(WINDOW_MESSAGE);
        if (a.topicId !== null && !s.subjects.some((x) => x.id === a.subjectId && x.topics.some((t) => t.id === a.topicId))) {
          bad('Não achei esse tópico entre os seus, nessa disciplina.');
        }
        break;
      case 'goal.update':
        if (!one(db, 'select 1 as x from daily_goals where id = ? and user_id = ?', a.goalId, userId)) bad('Não achei essa meta entre as suas.');
        if (a.done === undefined && a.goalDate === undefined) bad('A proposta não muda nada na meta.');
        if (a.goalDate !== undefined && !isRealDate(a.goalDate)) bad('A data da meta não existe.');
        if (a.goalDate !== undefined && !inWindow(a.goalDate, s.today)) bad(WINDOW_MESSAGE);
        break;
      case 'topic.update':
        if (!s.subjects.some((x) => x.topics.some((t) => t.id === a.topicId))) bad('Não achei esse tópico entre os seus.');
        if (a.status === undefined && a.dueDate === undefined) bad('A proposta não muda nada no tópico.');
        if (a.dueDate && !isRealDate(a.dueDate)) bad('O prazo do tópico não existe.');
        break;
      case 'assignment.deliver': {
        const t = s.assignments.find((x) => x.id === a.assignmentId);
        if (!t) bad('Não achei esse trabalho entre os seus.');
        else if (!isToDo(t)) bad(t.leftLexAt !== null ? 'Esse trabalho saiu do LEX.' : 'Esse trabalho já consta como entregue.');
        break;
      }
    }
  });
}

function checkAdjustmentProposal(db: Db, userId: number, s: StudentSituation, a: PlanAdjustment): void {
  const checked = checkAdjustment(s, a);
  if (!checked.ok) throw new DomainError('invalid', checked.reason);
  const payload = JSON.stringify(a);
  if (activeAdjustments(db, userId, s).some((i) => JSON.stringify(i.adjustment) === payload)) {
    throw new DomainError('invalid', 'Esse ajuste já está valendo no seu plano.');
  }
}

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------

function toProposal(db: Db, userId: number, s: StudentSituation, row: ProposalRow): Proposal {
  const payload = parse<unknown>(row.payload);
  let details: string[] = [];
  if (row.kind === 'study_actions') {
    const p = studyActionsPayloadSchema.safeParse(payload);
    if (p.success) details = describeActions(db, userId, s, p.data.actions);
  } else {
    const p = planAdjustmentPayloadSchema.safeParse(payload);
    if (p.success) details = describeAdjustment(s, p.data.adjustment);
  }
  const result = proposalResultSchema.safeParse(parse<unknown>(row.result));
  return {
    id: row.id,
    threadId: row.thread_id,
    kind: row.kind,
    summary: row.summary,
    details,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    decidedAt: row.decided_at,
    error: row.error,
    changed: result.success && row.status === 'applied' ? result.data.changed : [],
  };
}

const rowOf = (db: Db, id: number): ProposalRow => one<ProposalRow>(db, 'select * from proposals where id = ?', id)!;

/** Marca como vencidas as pendentes do aluno que passaram de `expires_at` (expiração preguiçosa: sem tarefa agendada). */
function expireOverdue(db: Db, userId: number, now: string): void {
  run(db, "update proposals set status = 'expired', decided_at = ? where user_id = ? and status = 'pending' and expires_at <= ?", now, userId, now);
}

/** Uma proposta do aluno (outra pessoa ou id que não existe = `not_found`). */
function ownedRow(db: Db, userId: number, id: number): ProposalRow {
  const row = one<ProposalRow>(db, 'select * from proposals where id = ? and user_id = ?', id, userId);
  if (!row) throw notFound('Proposta');
  return row;
}

export function listProposals(db: Db, userId: number, threadId: number, c: ProposalClock): Proposal[] {
  expireOverdue(db, userId, c.now);
  const rows = all<ProposalRow>(db, 'select * from proposals where user_id = ? and thread_id = ? order by id', userId, threadId);
  if (!rows.length) return [];
  const s = loadStudentSituation(db, userId, c.today);
  return rows.map((r) => toProposal(db, userId, s, r));
}

/** Uma proposta do aluno, no formato do front. */
export function getProposal(db: Db, userId: number, id: number, c: ProposalClock): Proposal {
  expireOverdue(db, userId, c.now);
  return toProposal(db, userId, loadStudentSituation(db, userId, c.today), ownedRow(db, userId, id));
}

// ---------------------------------------------------------------------------
// Criar
// ---------------------------------------------------------------------------

export interface CreateProposalInput {
  userId: number;
  /** Conversa onde o Tutor propôs (precisa ser do aluno); `null` = sem conversa. */
  threadId: number | null;
  kind: ProposalKind;
  /** O que o modelo mandou, sem confiança: aqui é validado. */
  input: unknown;
}

/**
 * Valida e grava uma proposta `pending` que vence em 24 h. Recusa (`DomainError` `invalid`, com um motivo em português)
 * formato inválido, id de outro aluno, meta fora de hoje … hoje + 6, ajuste que o plano não aceita ou que já vale.
 */
export function createProposal(db: Db, a: CreateProposalInput, c: ProposalClock): Proposal {
  if (a.threadId !== null && !one(db, 'select 1 as x from chat_threads where id = ? and user_id = ?', a.threadId, a.userId)) {
    throw new DomainError('not_found', 'Conversa não encontrada.');
  }
  const s = loadStudentSituation(db, a.userId, c.today);
  let summary: string;
  let payload: unknown;
  if (a.kind === 'study_actions') {
    const parsed = tutorProposalInputSchema.safeParse(a.input);
    if (!parsed.success) throw new DomainError('invalid', firstIssue(parsed.error.issues, 'Proposta inválida.'));
    checkActions(db, a.userId, s, parsed.data.actions);
    summary = parsed.data.summary;
    payload = { actions: parsed.data.actions };
  } else {
    const parsed = planAdjustmentProposalInputSchema.safeParse(a.input);
    if (!parsed.success) throw new DomainError('invalid', firstIssue(parsed.error.issues, 'Proposta inválida.'));
    checkAdjustmentProposal(db, a.userId, s, parsed.data.adjustment);
    summary = parsed.data.summary;
    payload = { adjustment: parsed.data.adjustment };
  }
  const expiresAt = new Date(new Date(c.now).getTime() + PROPOSAL_TTL_HOURS * 3_600_000).toISOString();
  const id = insert(
    db,
    'insert into proposals (user_id, thread_id, kind, summary, payload, created_at, expires_at) values (?, ?, ?, ?, ?, ?, ?)',
    a.userId, a.threadId, a.kind, summary, JSON.stringify(payload), c.now, expiresAt,
  );
  return toProposal(db, a.userId, s, rowOf(db, id));
}

// ---------------------------------------------------------------------------
// Confirmar e recusar
// ---------------------------------------------------------------------------

/** Falha que o aluno pode ler: regra de negócio (`DomainError`) ou 422 de `addAdjustment`. Qualquer outra é bug e sobe. */
const readableFailure = (e: unknown): string | null =>
  e instanceof DomainError || (e instanceof HttpError && e.status === 422) ? (e as Error).message : null;

/** Lê a decisão que impede mexer na proposta: já decidida (409) ou vencida (410; marca `expired` e grava). */
function assertPending(db: Db, row: ProposalRow, now: string): void {
  if (row.status === 'expired') throw expired();
  if (row.status !== 'pending') throw decided();
  if (row.expires_at <= now) {
    run(db, "update proposals set status = 'expired', decided_at = ? where id = ? and status = 'pending'", now, row.id);
    throw expired();
  }
}

export function confirmProposal(db: Db, userId: number, id: number, c: ProposalClock): { proposal: Proposal; changed: Domain[] } {
  const row = ownedRow(db, userId, id);
  assertPending(db, row, c.now);

  let result: ProposalResult;
  try {
    result = db.transaction((): ProposalResult => {
      // Primeiro vira `applied` só se ainda estiver pendente: o clique duplo cai aqui (nenhuma linha muda).
      const flipped = run(db, "update proposals set status = 'applied', decided_at = ? where id = ? and status = 'pending'", c.now, row.id);
      if (flipped.changes === 0) throw decided();
      const s = loadStudentSituation(db, userId, c.today);
      let out: ProposalResult;
      if (row.kind === 'study_actions') {
        const p = studyActionsPayloadSchema.safeParse(parse<unknown>(row.payload));
        if (!p.success) throw new DomainError('invalid', 'A proposta gravada não é válida.');
        checkActions(db, userId, s, p.data.actions); // os dados do aluno podem ter mudado desde a proposta
        const applied = applyStudyActions(db, userId, p.data.actions, { now: c.now });
        out = { changed: applied.changed, results: applied.results };
      } else {
        const p = planAdjustmentPayloadSchema.safeParse(parse<unknown>(row.payload));
        if (!p.success) throw new DomainError('invalid', 'A proposta gravada não é válida.');
        const added = addAdjustment(db, userId, p.data.adjustment, 'tutor', s, c.now);
        out = { changed: added.created ? ['plan_adjustments'] : [], adjustmentId: added.item.id };
      }
      run(db, 'update proposals set result = ? where id = ?', JSON.stringify(out), row.id);
      return out;
    })();
  } catch (e) {
    const message = readableFailure(e);
    if (message === null) throw e; // 409 do clique duplo e erros inesperados sobem como estão
    // A transação voltou atrás (a proposta está `pending` de novo): agora ela vira `failed`, com o motivo.
    run(db, "update proposals set status = 'failed', decided_at = ?, error = ? where id = ? and status = 'pending'", c.now, message, row.id);
    throw new HttpError(422, 'proposal_failed', message);
  }
  return { proposal: getProposal(db, userId, id, c), changed: result.changed };
}

export function rejectProposal(db: Db, userId: number, id: number, c: ProposalClock): Proposal {
  const row = ownedRow(db, userId, id);
  assertPending(db, row, c.now);
  const flipped = run(db, "update proposals set status = 'rejected', decided_at = ? where id = ? and status = 'pending'", c.now, row.id);
  if (flipped.changes === 0) throw decided();
  return getProposal(db, userId, id, c);
}

export type { ProposalStatus };
