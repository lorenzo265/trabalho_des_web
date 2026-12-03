import { Router, type Request, type Response } from 'express';
import { LIMITS } from '@edumind/contracts';
import { MINUTE } from '../../clock';
import type { Ctx } from '../../context';
import { run } from '../../db/db';
import type { UserRow } from '../../db/rows';
import { clientIp } from '../../lib/http';
import { readCookie } from '../../lib/tokens';
import { GoogleError, newPkce, newState, type GoogleProfile } from './google';
import { sessionCookie, sessionMeta } from './session-cookie';
import { findUserByEmail, findUserByGoogleSub, findUserById, insertUser } from './users';

/** Liga a tentativa de login ao navegador que a começou (contra login CSRF). */
export const GOOGLE_COOKIE = 'edumind_google';
const COOKIE_PATH = '/api/auth/google';
const TTL = 10 * MINUTE;
const MAX_PENDING = 1000;

/** Tentativa em andamento, guardada só no servidor; o cookie leva apenas o `state`. */
interface Pending {
  verifier: string;
  redirectUri: string;
  next: string;
  /** Conectar o Google a esta conta (já logada) em vez de entrar. */
  linkUserId: number | null;
  expiresAt: number;
}

/** Só caminhos do próprio app (nada de `//outro.site`, `/api` ou voltar ao login). */
export function safeNext(v: unknown): string {
  if (typeof v !== 'string' || v.length > 300 || !v.startsWith('/') || v.startsWith('//')) return '/';
  if (/[\\\s]/.test(v) || /^\/(api|login|cadastro)(\/|\?|$)/.test(v)) return '/';
  return v;
}

/**
 * Login com Google (OAuth 2.0 + OpenID Connect, fluxo de código com PKCE, todo no servidor).
 * - `GET /api/auth/google?next=/caminho` começa o login; `?conectar=1` (logado) conecta o Google à conta atual.
 * - `GET /api/auth/google/callback` recebe o retorno do Google, abre a sessão e registra o método `google` no log.
 * Erros voltam para `/login?erro=<código>` (ou `/perfil?google=<código>` ao conectar).
 */
export function googleRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db, config, google, access, limiters } = ctx;
  const session = sessionCookie(config);
  const stateCookie = { httpOnly: true, sameSite: 'lax' as const, secure: config.cookieSecure, path: COOKIE_PATH };
  const pending = new Map<string, Pending>();
  const nowMs = () => ctx.clock().getTime();

  function remember(state: string, p: Pending): void {
    const now = nowMs();
    for (const [k, v] of pending) if (v.expiresAt <= now) pending.delete(k);
    while (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value!);
    pending.set(state, p);
  }

  function take(state: string): Pending | null {
    const p = pending.get(state);
    pending.delete(state);
    return p && p.expiresAt > nowMs() ? p : null;
  }

  r.get('/auth/google', (req, res) => {
    const linking = req.query.conectar === '1';
    if (!google) return res.redirect(linking ? '/perfil?google=google_indisponivel' : '/login?erro=google_indisponivel');
    if (linking && !req.auth) return res.redirect('/login');

    const state = newState();
    const { verifier, challenge } = newPkce();
    const origin = config.publicUrl ?? `${req.protocol}://${req.get('host')}`;
    const redirectUri = `${origin}/api/auth/google/callback`;
    remember(state, {
      verifier,
      redirectUri,
      next: linking ? '/perfil' : safeNext(req.query.next),
      linkUserId: linking ? req.auth!.user.id : null,
      expiresAt: nowMs() + TTL,
    });
    res.cookie(GOOGLE_COOKIE, state, { ...stateCookie, maxAge: TTL });
    res.redirect(google.authorizeUrl({ redirectUri, state, codeChallenge: challenge }));
  });

  r.get('/auth/google/callback', async (req, res) => {
    const cookieState = readCookie(req.headers.cookie, GOOGLE_COOKIE);
    res.clearCookie(GOOGLE_COOKIE, stateCookie);
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const p = state && state === cookieState ? take(state) : null;
    const fail = (code: string) =>
      res.redirect(p?.linkUserId ? `/perfil?google=${code}` : `/login?erro=${code}`);

    if (!google) return fail('google_indisponivel');
    if (!p) return fail('google_expirou');
    if (typeof req.query.error === 'string') return fail(req.query.error === 'access_denied' ? 'google_cancelado' : 'google_falhou');
    if (typeof req.query.code !== 'string' || !req.query.code) return fail('google_falhou');

    let profile: GoogleProfile;
    try {
      profile = await google.exchange({ code: req.query.code, codeVerifier: p.verifier, redirectUri: p.redirectUri });
    } catch (e) {
      console.warn(`[api] login com Google falhou: ${e instanceof Error ? e.message : String(e)}`);
      return fail(e instanceof GoogleError ? e.reason : 'google_falhou');
    }

    try {
      if (p.linkUserId) return link(res, p.linkUserId, profile);
      return signIn(req, res, p.next, profile, fail);
    } catch (e) {
      console.error('[api] login com Google:', e);
      return fail('google_falhou');
    }
  });

  /** Conecta o Google à conta logada (o aluno provou a senha antes; o e-mail pode ser outro). */
  function link(res: Response, userId: number, profile: GoogleProfile): void {
    const owner = findUserByGoogleSub(db, profile.sub);
    if (owner && owner.id !== userId) return res.redirect('/perfil?google=google_em_uso');
    const user = findUserById(db, userId);
    if (!user || user.is_active !== 1) return res.redirect('/login?erro=conta_desativada');
    run(db, 'update users set google_sub = ? where id = ?', profile.sub, userId);
    res.redirect('/perfil?google=conectado');
  }

  function signIn(req: Request, res: Response, next: string, profile: GoogleProfile, fail: (code: string) => void): void {
    let user: UserRow | undefined = findUserByGoogleSub(db, profile.sub);
    if (!user) {
      // Conta com o mesmo e-mail e sem Google: NÃO liga sozinho. O cadastro por senha não confirma o e-mail, então
      // quem criou a conta pode não ser o dono do e-mail. O dono conecta o Google no Perfil, depois de entrar.
      if (findUserByEmail(db, profile.email)) return fail('google_email_cadastrado');
      const ip = clientIp(req);
      if (limiters.register.retryAfter(ip) !== null) return fail('muitas_tentativas');
      limiters.register.hit(ip);
      user = insertUser(db, {
        name: displayName(profile),
        email: profile.email,
        passwordHash: '',
        googleSub: profile.sub,
        createdAt: ctx.now(),
      });
    }
    if (user.is_active !== 1) return fail('conta_desativada');
    const { token } = access.openSession(user, 'google', sessionMeta(req));
    session.set(res, token);
    res.redirect(next);
  }

  return r;
}

function displayName(p: GoogleProfile): string {
  const name = (p.name || p.email.split('@')[0] || '').slice(0, LIMITS.nameMax).trim();
  return name.length >= LIMITS.nameMin ? name : 'Aluno';
}
