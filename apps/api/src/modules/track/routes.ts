import { Router } from 'express';
import { trackInputSchema, trackStageInputSchema, trackSummarySchema } from '@edumind/contracts';
import { z } from 'zod';
import type { Ctx } from '../../context';
import { one } from '../../db/db';
import type { ThreadRow } from '../../db/rows';
import { intParam, parseBody } from '../../lib/http';
import { toThread } from '../../lib/mappers';
import { requireAuth } from '../../middleware/auth';
import { ensureWorkThread, listSummaries, loadTrack, requireAssignment, setStage, updateTrackInfo } from './repo';

/** Trilha do trabalho (ADR 0005): enunciado, política de IA, etapas e a conversa do Tutor em modo trabalho. Tudo do próprio aluno. */
export function trackRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db } = ctx;
  r.use(['/tracks', '/assignments/:id/track', '/assignments/:id/thread'], requireAuth);

  r.get('/tracks', (req, res) => {
    res.json({ items: z.array(trackSummarySchema).parse(listSummaries(db, req.auth!.user.id)) });
  });

  r.get('/assignments/:id/track', (req, res) => {
    res.json(loadTrack(db, req.auth!.user.id, intParam(req)));
  });

  r.put('/assignments/:id/track', (req, res) => {
    const userId = req.auth!.user.id;
    const id = intParam(req);
    const patch = parseBody(trackInputSchema, req.body);
    updateTrackInfo(db, userId, id, patch, ctx.now());
    res.json(loadTrack(db, userId, id));
  });

  r.put('/assignments/:id/track/stages/:n', (req, res) => {
    const userId = req.auth!.user.id;
    const id = intParam(req);
    const { status } = parseBody(trackStageInputSchema, req.body);
    setStage(db, userId, id, intParam(req, 'n'), status, ctx.now());
    res.json(loadTrack(db, userId, id));
  });

  // A conversa do Tutor deste trabalho (modo trabalho): uma por trabalho, criada no primeiro pedido.
  r.post('/assignments/:id/thread', (req, res) => {
    const userId = req.auth!.user.id;
    const assignment = requireAssignment(db, userId, intParam(req));
    const id = ensureWorkThread(db, userId, assignment, ctx.now());
    const row = one<ThreadRow>(
      db,
      `select c.*, s.name as subject_name, s.color as subject_color
       from chat_threads c left join subjects s on s.id = c.subject_id where c.id = ?`,
      id,
    )!;
    res.json(toThread(row));
  });

  return r;
}

