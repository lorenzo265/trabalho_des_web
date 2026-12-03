import type { Request, Response } from 'express';
import type { ApiConfig } from '../../config';
import { DAY } from '../../clock';
import { clientIp } from '../../lib/http';
import { SESSION_COOKIE } from '../../middleware/auth';
import type { SessionMeta } from '../access/service';

/** Cookie da sessão: HttpOnly e SameSite=Strict; Secure atrás de HTTPS. */
export function sessionCookie(config: ApiConfig) {
  const opts = { httpOnly: true, sameSite: 'strict' as const, secure: config.cookieSecure, path: '/' };
  return {
    set: (res: Response, token: string) => res.cookie(SESSION_COOKIE, token, { ...opts, maxAge: config.sessionDays * DAY }),
    clear: (res: Response) => res.clearCookie(SESSION_COOKIE, opts),
  };
}

/** Dispositivo e IP gravados na sessão e no log de acesso. */
export const sessionMeta = (req: Request): SessionMeta => ({ userAgent: req.get('user-agent') ?? undefined, ip: clientIp(req) });
