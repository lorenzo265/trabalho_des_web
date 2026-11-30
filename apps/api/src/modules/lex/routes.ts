import { Router } from 'express';
import { ZodError } from 'zod';
import type { Ctx } from '../../context';
import { HttpError } from '../../lib/errors';
import { requireAuth } from '../../middleware/auth';
import { deleteSession, pickLexCookies, saveSession, sessionStatus } from './sessions';

/**
 * Conexão do aluno com o LEX. O aluno entra no LEX no próprio computador (`npm run lex:login`: senha e MFA ficam lá)
 * e envia o arquivo de sessão. Guardamos só os cookies do LEX, cifrados, e o aluno pode apagá-los a qualquer momento.
 */
export function lexRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db, config, secrets } = ctx;
  r.use('/lex', requireAuth);

  r.get('/lex/session', (req, res) => {
    res.json(sessionStatus(db, req.auth!.user.id));
  });

  r.post('/lex/session', (req, res) => {
    if (config.scraperSource !== 'portal' || !secrets) {
      throw new HttpError(503, 'lex_disabled', 'A conexão com o LEX não está habilitada neste servidor.');
    }
    let state;
    try {
      state = pickLexCookies(req.body, new URL(config.portalUrl).hostname);
    } catch (e) {
      const detail = e instanceof ZodError ? (e.issues[0]?.message ?? '') : '';
      throw new HttpError(400, 'lex_session_invalid', detail || 'Arquivo de sessão inválido. Use o arquivo gerado por `npm run lex:login`.');
    }
    if (state.cookies.length === 0) {
      throw new HttpError(400, 'lex_session_invalid', `O arquivo não tem cookies de ${new URL(config.portalUrl).hostname}. Refaça o login com \`npm run lex:login\`.`);
    }
    saveSession(db, secrets, req.auth!.user.id, state, ctx.now());
    res.status(201).json(sessionStatus(db, req.auth!.user.id));
  });

  r.delete('/lex/session', (req, res) => {
    deleteSession(db, req.auth!.user.id);
    res.status(204).end();
  });

  return r;
}
