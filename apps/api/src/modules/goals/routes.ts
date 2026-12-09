import { Router } from 'express';
import { goalInputSchema, goalPatchSchema } from '@edumind/contracts';
import type { Ctx } from '../../context';
import { all, one, run } from '../../db/db';
import type { GoalRow } from '../../db/rows';
import { HttpError, notFound } from '../../lib/errors';
import { intParam, parseBody, qsDate } from '../../lib/http';
import { toGoal } from '../../lib/mappers';
import { requireAuth } from '../../middleware/auth';
import { applyStudyActions } from '../actions/apply';

const GOAL_SQL = `
  select g.*, s.name as subject_name, s.color as subject_color, t.title as topic_title, a.title as assignment_title
  from daily_goals g
  join subjects s on s.id = g.subject_id
  left join topics t on t.id = g.topic_id
  left join assignments a on a.id = g.assignment_id`;

export function goalRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db } = ctx;
  r.use('/goals', requireAuth);

  const ownedGoal = (userId: number, id: number): GoalRow => {
    const g = one<GoalRow>(db, `${GOAL_SQL} where g.id = ? and g.user_id = ?`, id, userId);
    if (!g) throw notFound('Meta');
    return g;
  };

  r.get('/goals', (req, res) => {
    const date = qsDate(req, 'date');
    if (!date) throw new HttpError(422, 'validation_error', 'Informe a data (date=AAAA-MM-DD).');
    const rows = all<GoalRow>(
      db,
      `${GOAL_SQL} where g.user_id = ? and g.goal_date = ? and s.hidden_at is null order by g.done, g.id`,
      req.auth!.user.id, date,
    );
    res.json({ items: rows.map(toGoal) });
  });

  r.post('/goals', (req, res) => {
    const userId = req.auth!.user.id;
    const input = parseBody(goalInputSchema, req.body);
    const [created] = applyStudyActions(db, userId, [{ type: 'goal.create', ...input }], { now: ctx.now() }).results;
    res.status(201).json(toGoal(ownedGoal(userId, created!.id)));
  });

  r.patch('/goals/:id', (req, res) => {
    const userId = req.auth!.user.id;
    const goalId = intParam(req);
    const patch = parseBody(goalPatchSchema, req.body);
    applyStudyActions(db, userId, [{ type: 'goal.update', goalId, ...patch }], { now: ctx.now() });
    res.json(toGoal(ownedGoal(userId, goalId)));
  });

  r.delete('/goals/:id', (req, res) => {
    const g = ownedGoal(req.auth!.user.id, intParam(req));
    run(db, 'delete from daily_goals where id = ?', g.id);
    res.status(204).end();
  });

  return r;
}
