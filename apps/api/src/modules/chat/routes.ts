import { Router, type Response } from 'express';
import { messageInputSchema, threadInputSchema, type ChatEvent } from '@edumind/contracts';
import type { Ctx } from '../../context';
import { all, insert, one, run } from '../../db/db';
import type { MessageRow, ThreadRow } from '../../db/rows';
import { HttpError, notFound, tooMany } from '../../lib/errors';
import { intParam, parseBody, qsInt } from '../../lib/http';
import { toMessage, toThread } from '../../lib/mappers';
import { requireAuth } from '../../middleware/auth';
import { requireSubject } from '../subjects/repo';
import { runTutorTurn } from './turn';

const THREAD_SQL = `
  select c.*, s.name as subject_name, s.color as subject_color
  from chat_threads c left join subjects s on s.id = c.subject_id`;

const aiKey = (userId: number): string => `ai:${userId}`;

/** 429 do teto diário: diz quantas perguntas eram e quando o Tutor volta (em horas, ou em minutos se falta menos de uma). */
function aiDailyLimit(retryAfterSeconds: number, limit: number): HttpError {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const when = minutes < 60 ? `${minutes} min` : `${Math.ceil(minutes / 60)} h`;
  return new HttpError(429, 'ai_daily_limit', `Você usou as ${limit} perguntas de hoje ao Professor Tutor. Ele volta a responder em cerca de ${when}.`, {
    'Retry-After': String(retryAfterSeconds),
  });
}

export function chatRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db, llm, config } = ctx;
  const aiCapped = llm.mode !== 'demo';
  r.use('/chats', requireAuth);

  const ownedThread = (userId: number, id: number): ThreadRow => {
    const t = one<ThreadRow>(db, `${THREAD_SQL} where c.id = ? and c.user_id = ?`, id, userId);
    if (!t) throw notFound('Conversa');
    return t;
  };

  // Quantas perguntas ainda cabem hoje (o Tutor mostra "restam N"). Sem teto (demonstração): `null` nos dois. Declarada antes
  // das rotas com `:id`, que não a confundem porque esta é só GET e as de `:id` com GET terminam em `/messages`.
  r.get('/chats/quota', (req, res) => {
    res.json(aiCapped ? { limit: config.aiDailyLimit, remaining: ctx.aiDaily.remaining(aiKey(req.auth!.user.id)) } : { limit: null, remaining: null });
  });

  r.get('/chats', (req, res) => {
    const subjectId = qsInt(req, 'subjectId');
    const rows = all<ThreadRow>(
      db,
      `${THREAD_SQL} where c.user_id = ? ${subjectId === undefined ? '' : 'and c.subject_id = ?'}
       order by c.updated_at desc, c.id desc`,
      req.auth!.user.id, ...(subjectId === undefined ? [] : [subjectId]),
    );
    res.json({ items: rows.map(toThread) });
  });

  r.post('/chats', (req, res) => {
    const userId = req.auth!.user.id;
    const input = parseBody(threadInputSchema, req.body);
    if (input.subjectId !== null) requireSubject(db, userId, input.subjectId);
    const now = ctx.now();
    const id = insert(
      db,
      'insert into chat_threads (user_id, subject_id, title, created_at, updated_at) values (?, ?, ?, ?, ?)',
      userId, input.subjectId, input.title, now, now,
    );
    res.status(201).json(toThread(ownedThread(userId, id)));
  });

  r.get('/chats/:id/messages', (req, res) => {
    const thread = ownedThread(req.auth!.user.id, intParam(req));
    const rows = all<MessageRow>(db, 'select * from chat_messages where thread_id = ? order by id', thread.id);
    res.json({ thread: toThread(thread), items: rows.map(toMessage) });
  });

  r.delete('/chats/:id', (req, res) => {
    const thread = ownedThread(req.auth!.user.id, intParam(req));
    run(db, 'delete from chat_threads where id = ?', thread.id);
    res.status(204).end();
  });

  // Envia a pergunta e devolve o turno do Tutor em streaming (SSE: user, token, done, error).
  r.post('/chats/:id/messages', async (req, res) => {
    const { user } = req.auth!;
    const thread = ownedThread(user.id, intParam(req));
    const input = parseBody(messageInputSchema, req.body);

    // Limites ANTES de abrir o stream, para responder com JSON e o status certo.
    const wait = ctx.limiters.chat.retryAfter(String(user.id));
    if (wait !== null) throw tooMany(wait);
    if (ctx.activeStreams.has(user.id)) {
      throw new HttpError(429, 'stream_busy', 'Aguarde o Professor Tutor terminar a resposta anterior.');
    }
    // Teto diário (ADR 0003): só com IA real, porque é ela que gasta crédito; a demonstração é de graça.
    const daily = aiCapped ? ctx.aiDaily.retryAfter(aiKey(user.id)) : null;
    if (daily !== null) throw aiDailyLimit(daily, config.aiDailyLimit);
    ctx.limiters.chat.hit(String(user.id));
    if (aiCapped) ctx.aiDaily.hit(aiKey(user.id));
    ctx.activeStreams.add(user.id);

    const abort = new AbortController();
    // A IA respondeu algo (texto ou proposta)? Se o turno terminou em erro sem resposta, a pergunta volta ao teto do dia.
    let answered = false;
    let failed = false;
    // O modo trabalho responde sem IA em alguns casos (recusa, tentativa pedida, encaminhamento, Sem IA): isso não gasta a cota.
    let free = false;
    try {
      openSse(res);
      res.on('close', () => {
        if (!res.writableEnded) abort.abort(); // aluno fechou a aba / desconectou
      });
      const turn = runTutorTurn(
        { db, llm, clock: ctx.clock },
        { student: user, thread, question: input.content, intent: input.intent, onFreeTurn: () => { free = true; }, today: input.today, signal: abort.signal },
      );
      for await (const event of turn) {
        if (event.event === 'token' || event.event === 'proposal') answered = true;
        if (event.event === 'error') failed = true;
        sendSse(res, event);
      }
    } catch (e) {
      failed = true;
      console.error('[api] falha no turno do tutor:', e);
      sendSse(res, { event: 'error', data: { code: 'ai_unavailable', message: 'O Professor Tutor não conseguiu responder agora. Tente novamente em instantes.' } });
    } finally {
      if (aiCapped && (free || (failed && !answered))) ctx.aiDaily.refund(aiKey(user.id));
      ctx.activeStreams.delete(user.id);
      if (!res.writableEnded) res.end();
    }
  });

  return r;
}

function openSse(res: Response): void {
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.socket?.setNoDelay(true);
}

/** O turno já devolve eventos do contrato; aqui só vão para o fio: `event: <nome>\ndata: <JSON>\n\n`. */
function sendSse(res: Response, ev: ChatEvent): void {
  if (!res.writableEnded && !res.destroyed) res.write(`event: ${ev.event}\ndata: ${JSON.stringify(ev.data)}\n\n`);
}
