import { Router, type Request, type Response } from 'express';
import { googleSignupInputSchema, LIMITS, type GoogleSignupPending } from '@edumind/contracts';
import { MINUTE } from '../../clock';
import type { Ctx } from '../../context';
import { run } from '../../db/db';
import type { UserRow } from '../../db/rows';
import { HttpError, tooMany } from '../../lib/errors';
import { clientIp, parseBody } from '../../lib/http';
import { toUser } from '../../lib/mappers';
import { readCookie } from '../../lib/tokens';
import { GoogleError, newPkce, newState, type GoogleProfile } from './google';
import { sessionCookie, sessionMeta } from './session-cookie';
import { findUserByEmail, findUserByGoogleSub, findUserById, insertUser } from './users';

/** Liga a tentativa de login ao navegador que a começou (contra login CSRF). */
export const GOOGLE_COOKIE = 'edumind_google';
const COOKIE_PATH = '/api/auth/google';
const TTL = 10 * MINUTE;
const MAX_PENDING = 1000;

/** Cookie da conta nova que espera o aceite do aviso de privacidade (só leva a chave da espera, nunca o perfil). */
export const GOOGLE_SIGNUP_COOKIE = 'edumind_google_signup';
const SIGNUP_PATH = '/api/auth/google/cadastro';

/** Tentativa em andamento, guardada só no servidor; o cookie leva apenas o `state`. */
interface Pending {
  verifier: string;
  redirectUri: string;
  next: string;
  /** Conectar o Google a esta conta (já logada) em vez de entrar. */
  linkUserId: number | null;
  expiresAt: number;
}

/** Conta Google nova esperando o aluno ler e aceitar o aviso de privacidade; nada foi criado ainda. */
interface PendingSignup {
  profile: GoogleProfile;
  next: string;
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
 * - `GET /api/auth/google/callback` recebe o retorno do Google, abre a sessão e registra o método `google` no log. Conta
 *   NOVA não é criada aí: o aluno vai para `/cadastro/google`, lê o aviso de privacidade e só então
 *   `POST /api/auth/google/cadastro` cria a conta (e abre a sessão). `GET` dessa rota diz de quem é a espera; `DELETE` cancela.
 * Erros voltam para `/login?erro=<código>` (ou `/perfil?google=<código>` ao conectar).
 */
export function googleRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db, config, google, access, limiters } = ctx;
  const session = sessionCookie(config);
  const stateCookie = { httpOnly: true, sameSite: 'lax' as const, secure: config.cookieSecure, path: COOKIE_PATH };
  const pending = new Map<string, Pending>();
  const signupCookie = { httpOnly: true, sameSite: 'strict' as const, secure: config.cookieSecure, path: SIGNUP_PATH };
  const signups = new Map<string, PendingSignup>();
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

  function rememberSignup(key: string, p: PendingSignup): void {
    const now = nowMs();
    for (const [k, v] of signups) if (v.expiresAt <= now) signups.delete(k);
    while (signups.size >= MAX_PENDING) signups.delete(signups.keys().next().value!);
    signups.set(key, p);
  }

  /** A espera deste navegador (pelo cookie), se ainda vale. */
  function peekSignup(req: Request): { key: string; signup: PendingSignup } | null {
    const key = readCookie(req.headers.cookie, GOOGLE_SIGNUP_COOKIE);
    const signup = key ? signups.get(key) : undefined;
    return key && signup && signup.expiresAt > nowMs() ? { key, signup } : null;
  }
  const signupExpired = () => new HttpError(410, 'signup_expired', 'A tentativa de criar a conta expirou. Entre com o Google de novo.');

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

  r.get('/auth/google/cadastro', (req, res) => {
    const found = peekSignup(req);
    if (!found) throw signupExpired();
    const body: GoogleSignupPending = { email: found.signup.profile.email, name: displayName(found.signup.profile) };
    res.json(body);
  });

  r.post('/auth/google/cadastro', (req, res) => {
    parseBody(googleSignupInputSchema, req.body); // sem o aceite nada acontece, e a espera continua valendo
    const found = peekSignup(req);
    if (!found) throw signupExpired();
    const { profile, next } = found.signup;
    const ip = clientIp(req);
    const wait = limiters.register.retryAfter(ip);
    if (wait !== null) throw tooMany(wait);
    // Passou o tempo da espera: o Google pode ter sido ligado a outra conta, ou o e-mail ter sido cadastrado.
    if (findUserByGoogleSub(db, profile.sub) || findUserByEmail(db, profile.email)) {
      signups.delete(found.key);
      res.clearCookie(GOOGLE_SIGNUP_COOKIE, signupCookie);
      throw new HttpError(409, 'email_taken', 'Este e-mail já está cadastrado. Entre com e-mail e senha.');
    }
    limiters.register.hit(ip);
    signups.delete(found.key);
    const user = insertUser(db, {
      name: displayName(profile),
      email: profile.email,
      passwordHash: '',
      googleSub: profile.sub,
      privacyAcceptedAt: ctx.now(),
      createdAt: ctx.now(),
    });
    const { token } = access.openSession(user, 'google', sessionMeta(req));
    session.set(res, token);
    res.clearCookie(GOOGLE_SIGNUP_COOKIE, signupCookie);
    res.status(201).json({ user: toUser(findUserById(db, user.id)!), next });
  });

  r.delete('/auth/google/cadastro', (req, res) => {
    const found = peekSignup(req);
    if (found) signups.delete(found.key);
    res.clearCookie(GOOGLE_SIGNUP_COOKIE, signupCookie);
    res.status(204).end();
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
    const user: UserRow | undefined = findUserByGoogleSub(db, profile.sub);
    if (!user) {
      // Conta com o mesmo e-mail e sem Google: NÃO liga sozinho. O cadastro por senha não confirma o e-mail, então
      // quem criou a conta pode não ser o dono do e-mail. O dono conecta o Google no Perfil, depois de entrar.
      if (findUserByEmail(db, profile.email)) return fail('google_email_cadastrado');
      // Conta nova: antes de criar, o aluno lê e aceita o aviso de privacidade (tela /cadastro/google).
      if (limiters.register.retryAfter(clientIp(req)) !== null) return fail('muitas_tentativas');
      const key = newState();
      rememberSignup(key, { profile, next, expiresAt: nowMs() + TTL });
      res.cookie(GOOGLE_SIGNUP_COOKIE, key, { ...signupCookie, maxAge: TTL });
      return res.redirect('/cadastro/google');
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
