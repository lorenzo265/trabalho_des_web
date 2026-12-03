import { createHash, randomBytes } from 'node:crypto';

/** Quem entrou pelo Google, já conferido. */
export interface GoogleProfile {
  /** Id estável da conta Google (não muda se o e-mail mudar). */
  sub: string;
  email: string;
  name: string;
}

/** Motivo mostrado ao aluno na tela de login (`/login?erro=...`). */
export type GoogleFailure = 'google_falhou' | 'google_email';

export class GoogleError extends Error {
  constructor(
    readonly reason: GoogleFailure,
    message: string,
  ) {
    super(message);
  }
}

/** O que as rotas precisam do Google (os testes trocam por um falso). */
export interface GoogleClient {
  authorizeUrl(p: { redirectUri: string; state: string; codeChallenge: string }): string;
  exchange(p: { code: string; codeVerifier: string; redirectUri: string }): Promise<GoogleProfile>;
}

export interface GoogleOptions {
  clientId: string;
  clientSecret: string;
  authUrl: string;
  tokenUrl: string;
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
/** Folga para relógios um pouco fora de hora. */
const SKEW_MS = 60_000;

/** PKCE (RFC 7636): o verificador fica no servidor; só o desafio (sha256) vai ao Google. */
export function newPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export const newState = (): string => randomBytes(24).toString('base64url');

/** Cliente OAuth 2.0 / OpenID Connect do Google (fluxo de código com PKCE, feito todo no servidor). */
export function createGoogleClient(o: GoogleOptions): GoogleClient {
  const doFetch = o.fetch ?? fetch;
  const now = o.now ?? Date.now;
  return {
    authorizeUrl({ redirectUri, state, codeChallenge }) {
      const u = new URL(o.authUrl);
      u.search = new URLSearchParams({
        client_id: o.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
      }).toString();
      return u.toString();
    },

    async exchange({ code, codeVerifier, redirectUri }) {
      let res: Response;
      try {
        res = await doFetch(o.tokenUrl, {
          method: 'POST',
          signal: AbortSignal.timeout(o.timeoutMs ?? 10_000),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            code_verifier: codeVerifier,
            redirect_uri: redirectUri,
            client_id: o.clientId,
            client_secret: o.clientSecret,
          }),
        });
      } catch {
        throw new GoogleError('google_falhou', 'o Google não respondeu na troca do código');
      }
      const body = (await res.json().catch(() => null)) as { id_token?: unknown; error?: unknown } | null;
      if (!res.ok || typeof body?.id_token !== 'string') {
        const why = typeof body?.error === 'string' ? ` ${body.error}` : '';
        throw new GoogleError('google_falhou', `o Google recusou a troca do código (HTTP ${res.status}${why})`);
      }
      return profileFromIdToken(body.id_token, o.clientId, now());
    },
  };
}

/**
 * Lê o `id_token` que veio DIRETO do endpoint de token do Google, por HTTPS e autenticado com o segredo do cliente.
 * Nesse caso o OpenID Connect (Core 1.0, seção 3.1.3.7) dispensa conferir a assinatura; conferimos emissor,
 * audiência, validade e se o e-mail é verificado.
 */
export function profileFromIdToken(idToken: string, clientId: string, nowMs: number): GoogleProfile {
  const parts = idToken.split('.');
  let claims: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(parts[1] ?? '', 'base64url').toString('utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) claims = parsed as Record<string, unknown>;
  } catch {
    /* cai no erro abaixo */
  }
  if (parts.length !== 3 || !claims) throw new GoogleError('google_falhou', 'id_token ilegível');
  if (!ISSUERS.has(String(claims.iss)) || claims.aud !== clientId) {
    throw new GoogleError('google_falhou', 'id_token de outro emissor ou de outro cliente');
  }
  if (typeof claims.exp !== 'number' || claims.exp * 1000 + SKEW_MS <= nowMs) {
    throw new GoogleError('google_falhou', 'id_token vencido');
  }
  if (typeof claims.sub !== 'string' || !claims.sub) throw new GoogleError('google_falhou', 'id_token sem sub');
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (!email || (claims.email_verified !== true && claims.email_verified !== 'true')) {
    throw new GoogleError('google_email', 'conta Google sem e-mail verificado');
  }
  const name = typeof claims.name === 'string' ? claims.name.trim() : '';
  return { sub: claims.sub, email, name };
}
