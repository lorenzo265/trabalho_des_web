import type { NextFunction, Request, Response } from 'express';

/** Cabeçalhos de segurança para a API JSON. */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Cache-Control', 'no-store');
  next();
}

/**
 * Cabeçalhos das páginas do front servido pela API. O front só carrega scripts, estilos e dados da própria origem
 * (estilos inline são usados pelo React em atributos `style`).
 */
export const WEB_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function webHeaders(secure: boolean) {
  return (req: Request, res: Response, next: NextFunction): void => {
    // /api já recebeu os cabeçalhos estritos (inclusive nos 404 em JSON).
    if (req.path === '/api' || req.path.startsWith('/api/')) return next();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', WEB_CSP);
    if (secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    next();
  };
}
