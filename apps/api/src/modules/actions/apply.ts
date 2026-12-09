import {
  studyActionsSchema,
  type StudyAction,
  type StudyActionInput,
  type StudyActionOutcome,
  type StudyActionsResult,
  type Domain,
} from '@edumind/contracts';
import { insert, one, run, type Db } from '../../db/db';
import type { TopicRow } from '../../db/rows';
import { isRealDate } from '../../lib/dates';
import { DomainError } from '../../lib/errors';
import { setDeliveredOutside } from '../lessons/delivered';

/**
 * Ações de estudo: o único caminho de escrita de metas do dia, tópicos e "entreguei fora do LEX".
 *
 * Interface: `applyStudyActions(db, userId, actions, { now })`.
 * - Valida cada ação com o schema dos contratos e confere datas de calendário reais.
 * - Confere o dono: disciplina, meta e tópico precisam ser do `userId` (de outro aluno = `not_found`).
 * - Aplica o lote numa transação: se uma ação falha, nada é gravado (erro com o índice da ação).
 * - Mantém `done_at` coerente (preenche ao concluir, mantém se já estava concluído, limpa ao reabrir).
 * - Devolve o resultado de cada ação e os domínios alterados.
 * Pode ser chamada dentro de outra transação (o better-sqlite3 usa savepoint).
 */

/** Falha de uma ação do lote. `index` = posição da ação na lista (-1 = o lote inteiro). */
export class StudyActionError extends DomainError {
  constructor(
    kind: DomainError['kind'],
    message: string,
    public readonly index: number,
  ) {
    super(kind, message);
  }
}

export interface ApplyOptions {
  /** Instante (ISO) gravado em `done_at`. Rotas passam `ctx.now()`; o seed passa o "agora" da demonstração. */
  now: string;
}

const DOMAIN: Record<StudyAction['type'], Domain> = {
  'goal.create': 'goals',
  'goal.update': 'goals',
  'topic.create': 'topics',
  'topic.update': 'topics',
  'assignment.deliver': 'assignments',
};

export function applyStudyActions(
  db: Db,
  userId: number,
  input: readonly StudyActionInput[],
  opts: ApplyOptions,
): StudyActionsResult {
  const parsed = studyActionsSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const index = typeof issue?.path[0] === 'number' ? issue.path[0] : -1;
    throw new StudyActionError('invalid', issue?.message ?? 'Ação inválida.', index);
  }
  const actions = parsed.data;
  return db.transaction((): StudyActionsResult => {
    const results: StudyActionOutcome[] = [];
    const changed = new Set<Domain>();
    actions.forEach((action, index) => {
      const r = applyOne(db, userId, action, opts.now, (kind, message) => new StudyActionError(kind, message, index));
      results.push(r);
      if (r.outcome !== 'skipped') changed.add(DOMAIN[action.type]);
    });
    return { results, changed: [...changed] };
  })();
}

type Fail = (kind: DomainError['kind'], message: string) => StudyActionError;

/** Regra única do `done_at` (metas e tópicos). */
const doneAtAfter = (wasDone: boolean, previous: string | null, isDone: boolean, now: string): string | null =>
  isDone ? (wasDone ? previous : now) : null;

function realDate(value: string, label: string, fail: Fail): void {
  if (!isRealDate(value)) throw fail('invalid', `${label} inexistente.`);
}

function applyOne(db: Db, userId: number, a: StudyAction, now: string, fail: Fail): StudyActionOutcome {
  switch (a.type) {
    case 'goal.create': {
      realDate(a.goalDate, 'Data', fail);
      if (!one(db, 'select 1 as x from subjects where id = ? and user_id = ?', a.subjectId, userId)) {
        throw fail('not_found', 'Disciplina não encontrada.');
      }
      // O vínculo tem de ser do aluno e da disciplina da meta.
      if (a.topicId !== null && !one(db, 'select 1 as x from topics where id = ? and subject_id = ?', a.topicId, a.subjectId)) {
        throw fail('not_found', 'Tópico não encontrado.');
      }
      if (a.assignmentId !== null && !one(db, 'select 1 as x from assignments where id = ? and user_id = ? and subject_id = ?', a.assignmentId, userId, a.subjectId)) {
        throw fail('not_found', 'Trabalho não encontrado.');
      }
      if (a.ifExists === 'skip') {
        // Meta com vínculo é reconhecida pelo vínculo (o aluno pode ter mudado o texto); sem vínculo, pela descrição.
        const same = one<{ id: number }>(
          db,
          `select id from daily_goals
           where user_id = ? and subject_id = ? and goal_date = ?
             and (description = ? or (? is not null and topic_id = ?) or (? is not null and assignment_id = ?))
           order by id limit 1`,
          userId, a.subjectId, a.goalDate, a.description, a.topicId, a.topicId, a.assignmentId, a.assignmentId,
        );
        if (same) return { type: a.type, id: same.id, outcome: 'skipped' };
      }
      const id = insert(
        db,
        `insert into daily_goals (user_id, subject_id, goal_date, description, target_minutes, topic_id, assignment_id)
         values (?, ?, ?, ?, ?, ?, ?)`,
        userId, a.subjectId, a.goalDate, a.description, a.targetMinutes, a.topicId, a.assignmentId,
      );
      return { type: a.type, id, outcome: 'created' };
    }

    case 'goal.update': {
      if (a.goalDate) realDate(a.goalDate, 'Data', fail);
      const g = one<{ id: number; description: string; target_minutes: number | null; goal_date: string; done: number; done_at: string | null }>(
        db,
        'select id, description, target_minutes, goal_date, done, done_at from daily_goals where id = ? and user_id = ?',
        a.goalId, userId,
      );
      if (!g) throw fail('not_found', 'Meta não encontrada.');
      const done = a.done ?? g.done === 1;
      run(
        db,
        'update daily_goals set description = ?, target_minutes = ?, goal_date = ?, done = ?, done_at = ? where id = ?',
        a.description ?? g.description,
        a.targetMinutes === undefined ? g.target_minutes : a.targetMinutes,
        a.goalDate ?? g.goal_date,
        done ? 1 : 0,
        doneAtAfter(g.done === 1, g.done_at, done, now),
        g.id,
      );
      return { type: a.type, id: g.id, outcome: 'updated' };
    }

    case 'topic.create': {
      if (a.dueDate) realDate(a.dueDate, 'Prazo', fail);
      if (!one(db, 'select 1 as x from subjects where id = ? and user_id = ?', a.subjectId, userId)) {
        throw fail('not_found', 'Disciplina não encontrada.');
      }
      // Posição: sempre no fim da lista da disciplina.
      const position = one<{ p: number }>(db, 'select coalesce(max(position), -1) + 1 p from topics where subject_id = ?', a.subjectId)!.p;
      const id = insert(
        db,
        'insert into topics (subject_id, title, notes, position, due_date) values (?, ?, ?, ?, ?)',
        a.subjectId, a.title, a.notes, position, a.dueDate,
      );
      return { type: a.type, id, outcome: 'created' };
    }

    case 'topic.update': {
      if (a.dueDate) realDate(a.dueDate, 'Prazo', fail);
      const t = one<TopicRow>(
        db,
        'select t.* from topics t join subjects s on s.id = t.subject_id where t.id = ? and s.user_id = ?',
        a.topicId, userId,
      );
      if (!t) throw fail('not_found', 'Tópico não encontrado.');
      const status = a.status ?? t.status;
      run(
        db,
        'update topics set title = ?, notes = ?, due_date = ?, status = ?, done_at = ? where id = ?',
        a.title ?? t.title,
        a.notes === undefined ? t.notes : a.notes || null,
        a.dueDate === undefined ? t.due_date : a.dueDate,
        status,
        doneAtAfter(t.status === 'concluido', t.done_at, status === 'concluido', now),
        t.id,
      );
      return { type: a.type, id: t.id, outcome: 'updated' };
    }

    case 'assignment.deliver': {
      // O mesmo escritor da rota PATCH /assignments/:id; a falha do módulo vira falha desta ação (com o índice).
      try {
        const changed = setDeliveredOutside(db, userId, a.assignmentId, a.delivered, now);
        return { type: a.type, id: a.assignmentId, outcome: changed ? 'updated' : 'skipped' };
      } catch (e) {
        if (e instanceof DomainError) throw fail(e.kind, e.message);
        throw e;
      }
    }
  }
}
