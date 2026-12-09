import { Router } from 'express';
import { deleteAccountInputSchema } from '@edumind/contracts';
import type { Ctx } from '../../context';
import { utcDate } from '../../lib/dates';
import { HttpError, tooMany } from '../../lib/errors';
import { clientIp, parseBody } from '../../lib/http';
import { verifyPassword } from '../../lib/password';
import { requireAuth } from '../../middleware/auth';
import { sessionCookie } from '../auth/session-cookie';
import { deleteAccount, isLastActiveAdmin } from './delete';
import { exportAccount } from './export';

/** Direitos do aluno sobre os próprios dados (ADR 0002): baixar tudo e apagar a conta. Só o próprio usuário, sempre logado. */
export function accountRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db, config, limiters } = ctx;
  const cookie = sessionCookie(config);

  // GET /me/export: anexo JSON. `no-store` já vem dos cabeçalhos da API; o arquivo tem dado pessoal.
  r.get('/me/export', requireAuth, (req, res) => {
    const data = exportAccount(db, req.auth!.user.id, ctx.now());
    res
      .type('application/json; charset=utf-8')
      .setHeader('Content-Disposition', `attachment; filename="edumind-meus-dados-${utcDate(ctx.clock())}.json"`);
    res.send(JSON.stringify(data, null, 2));
  });

  // DELETE /me: pede a senha (conta com senha) ou o próprio e-mail (conta só do Google). Palpite errado conta no mesmo
  // limite do login, por IP e conta: quem roubou uma sessão não descobre a senha por aqui.
  r.delete('/me', requireAuth, async (req, res) => {
    const { user } = req.auth!;
    const input = parseBody(deleteAccountInputSchema, req.body ?? {});
    const key = `${clientIp(req)}|apagar:${user.id}`;
    const wait = limiters.login.retryAfter(key);
    if (wait !== null) throw tooMany(wait);

    const hasPassword = user.password_hash !== '';
    const confirmed = hasPassword
      ? await verifyPassword(input.password ?? '', user.password_hash)
      : input.email !== undefined && input.email.trim().toLowerCase() === user.email.toLowerCase();
    if (!confirmed) {
      limiters.login.hit(key);
      throw new HttpError(403, 'wrong_confirmation', hasPassword ? 'Senha incorreta.' : 'O e-mail digitado não é o da sua conta.');
    }
    if (isLastActiveAdmin(db, user.id)) {
      throw new HttpError(409, 'last_admin', 'Você é o último administrador ativo. Passe o papel a outra pessoa antes de apagar a conta.');
    }
    limiters.login.reset(key);
    deleteAccount(db, config, user.id, 'manual', ctx.now());
    cookie.clear(res);
    res.status(204).end();
  });

  return r;
}
