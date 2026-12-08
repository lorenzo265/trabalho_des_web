import { Router } from 'express';
import { topicInputSchema, topicPatchSchema } from '@edumind/contracts';
import type { Ctx } from '../../context';
import { all, one, run } from '../../db/db';
import type { TopicRow } from '../../db/rows';
import { notFound } from '../../lib/errors';
import { intParam, parseBody } from '../../lib/http';
import { toTopic } from '../../lib/mappers';
import { requireAuth } from '../../middleware/auth';
import { applyStudyActions } from '../actions/apply';
import { requireSubject } from '../subjects/repo';

export function topicRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db } = ctx;
  r.use(['/subjects/:id/topics', '/topics'], requireAuth);

  /** Tópico do usuário (dono resolvido via disciplina) ou 404. */
  const ownedTopic = (userId: number, id: number): TopicRow => {
    const t = one<TopicRow>(
      db,
      `select t.* from topics t join subjects s on s.id = t.subject_id where t.id = ? and s.user_id = ?`,
      id, userId,
    );
    if (!t) throw notFound('Tópico');
    return t;
  };

  r.get('/subjects/:id/topics', (req, res) => {
    const subject = requireSubject(db, req.auth!.user.id, intParam(req));
    const rows = all<TopicRow>(db, 'select * from topics where subject_id = ? order by position, id', subject.id);
    res.json({ items: rows.map(toTopic) });
  });

  r.post('/subjects/:id/topics', (req, res) => {
    const userId = req.auth!.user.id;
    const subjectId = intParam(req);
    const input = parseBody(topicInputSchema, req.body);
    const [created] = applyStudyActions(db, userId, [{ type: 'topic.create', subjectId, ...input }], { now: ctx.now() }).results;
    res.status(201).json(toTopic(ownedTopic(userId, created!.id)));
  });

  r.patch('/topics/:id', (req, res) => {
    const userId = req.auth!.user.id;
    const topicId = intParam(req);
    const patch = parseBody(topicPatchSchema, req.body);
    applyStudyActions(db, userId, [{ type: 'topic.update', topicId, ...patch }], { now: ctx.now() });
    res.json(toTopic(ownedTopic(userId, topicId)));
  });

  r.delete('/topics/:id', (req, res) => {
    const t = ownedTopic(req.auth!.user.id, intParam(req));
    run(db, 'delete from topics where id = ?', t.id);
    res.status(204).end();
  });

  return r;
}
