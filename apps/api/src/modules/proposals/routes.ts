import { Router, type Request } from 'express';
import {
  proposalDecisionInputSchema,
  type ProposalConfirmResponse,
  type ProposalList,
  type ProposalRejectResponse,
} from '@edumind/contracts';
import type { Ctx } from '../../context';
import { one } from '../../db/db';
import { notFound } from '../../lib/errors';
import { assertRealDate, intParam, parseBody, qsDate } from '../../lib/http';
import { requireAuth } from '../../middleware/auth';
import { studentToday } from '../situation';
import { confirmProposal, listProposals, rejectProposal, type ProposalClock } from './service';

/**
 * Propostas da IA (veja `service.ts`): listar as de uma conversa, confirmar e recusar. Só o dono enxerga e decide;
 * de outro aluno é 404. Confirmar devolve `{ proposal, changed }`: o front recarrega as telas dos domínios alterados.
 * Erros: 409 já decidida, 410 vencida (24 h), 422 não foi possível aplicar (a proposta vira `failed`).
 */
export function proposalRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db } = ctx;
  r.use(['/chats/:id/proposals', '/proposals'], requireAuth);

  /** "Hoje" do aluno (corpo ou query) e o instante atual. */
  const clockOf = (today: string | undefined): ProposalClock => {
    const day = studentToday(today, ctx.clock());
    assertRealDate(day);
    return { today: day, now: ctx.now() };
  };
  const bodyToday = (req: Request) => parseBody(proposalDecisionInputSchema, req.body ?? {}).today;

  r.get('/chats/:id/proposals', (req, res) => {
    const userId = req.auth!.user.id;
    const threadId = intParam(req);
    if (!one(db, 'select 1 as x from chat_threads where id = ? and user_id = ?', threadId, userId)) throw notFound('Conversa');
    const list: ProposalList = { items: listProposals(db, userId, threadId, clockOf(qsDate(req, 'today'))) };
    res.json(list);
  });

  r.post('/proposals/:id/confirm', (req, res) => {
    const out: ProposalConfirmResponse = confirmProposal(db, req.auth!.user.id, intParam(req), clockOf(bodyToday(req)));
    res.json(out);
  });

  r.post('/proposals/:id/reject', (req, res) => {
    const proposal = rejectProposal(db, req.auth!.user.id, intParam(req), clockOf(bodyToday(req)));
    const out: ProposalRejectResponse = { proposal };
    res.json(out);
  });

  return r;
}
