import { Router } from 'express';
import { assignmentPatchSchema } from '@edumind/contracts';
import type { Ctx } from '../../context';
import { all, one, run } from '../../db/db';
import type { AssignmentRow, LessonRow } from '../../db/rows';
import { notFound } from '../../lib/errors';
import { intParam, parseBody, qsDate, qsInt } from '../../lib/http';
import { toAssignment, toLesson } from '../../lib/mappers';
import { requireAuth } from '../../middleware/auth';
import { setDeliveredOutside } from './delivered';

/** Aulas e trabalhos lidos da faculdade (somente leitura para o aluno). */
export function lessonRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db } = ctx;
  r.use(['/lessons', '/assignments'], requireAuth);

  r.get('/lessons', (req, res) => {
    const where = ['l.user_id = ?'];
    const params: unknown[] = [req.auth!.user.id];
    const from = qsDate(req, 'from');
    const to = qsDate(req, 'to');
    const subjectId = qsInt(req, 'subjectId');
    if (from) (where.push('l.date >= ?'), params.push(from));
    if (to) (where.push('l.date <= ?'), params.push(to));
    // Disciplina oculta sai da agenda; pedindo por ela mesma (tela da disciplina), as aulas aparecem.
    if (subjectId !== undefined) (where.push('l.subject_id = ?'), params.push(subjectId));
    else where.push('s.hidden_at is null');
    const rows = all<LessonRow>(
      db,
      `select l.*, s.name as subject_name, s.color as subject_color
       from lessons l join subjects s on s.id = l.subject_id
       where ${where.join(' and ')} order by l.date, l.start_time, l.id limit 1000`,
      ...params,
    );
    res.json({ items: rows.map(toLesson) });
  });

  r.get('/assignments', (req, res) => {
    const rows = all<AssignmentRow>(
      db,
      `select a.*, s.name as subject_name, s.color as subject_color
       from assignments a join subjects s on s.id = a.subject_id
       where a.user_id = ? and s.hidden_at is null order by a.due_date, a.id limit 1000`,
      req.auth!.user.id,
    );
    res.json({ items: rows.map(toAssignment) });
  });

  // Do aluno: o PESO, o TIPO e "entreguei fora do LEX"; título, prazo, situação e nota vêm da faculdade (somente leitura).
  r.patch('/assignments/:id', (req, res) => {
    const userId = req.auth!.user.id;
    const id = intParam(req);
    const patch = parseBody(assignmentPatchSchema, req.body);
    if (!one(db, 'select 1 as x from assignments where id = ? and user_id = ?', id, userId)) throw notFound('Trabalho');
    db.transaction(() => {
      if (patch.deliveredOutside !== undefined) setDeliveredOutside(db, userId, id, patch.deliveredOutside, ctx.now());
      if (patch.weight !== undefined) {
        run(db, 'update assignments set weight = ?, weight_informed = 1 where id = ? and user_id = ?', patch.weight, id, userId);
      }
      // `null` desfaz a correção: volta a valer o tipo que o nome da atividade indica.
      if (patch.kind !== undefined) run(db, 'update assignments set kind_informed = ? where id = ? and user_id = ?', patch.kind, id, userId);
    })();
    const row = one<AssignmentRow>(
      db,
      `select a.*, s.name as subject_name, s.color as subject_color
       from assignments a join subjects s on s.id = a.subject_id where a.id = ?`,
      id,
    )!;
    res.json(toAssignment(row));
  });

  return r;
}
