import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express, { type Express } from 'express';
import { googleEnabled } from './config';
import type { AppDeps, Ctx } from './context';
import { DAY, systemClock, MINUTE } from './clock';
import { SqliteRateLimiter } from './lib/rate-limit';
import { SecretBox } from './lib/secret-box';
import { attachAuth } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/errors';
import { originCheck } from './middleware/origin';
import { securityHeaders, webHeaders } from './middleware/security';
import { createAccessService } from './modules/access/service';
import { accountRoutes } from './modules/account';
import { adminRoutes } from './modules/admin/routes';
import { createGoogleClient } from './modules/auth/google';
import { googleRoutes } from './modules/auth/google-routes';
import { authRoutes } from './modules/auth/routes';
import { calendarRoutes } from './modules/calendar/routes';
import { changeRoutes } from './modules/changes/routes';
import { chatRoutes } from './modules/chat/routes';
import { aiProviderLabel } from './modules/chat/select';
import { goalRoutes } from './modules/goals/routes';
import { gradeRoutes } from './modules/grades/routes';
import { lessonRoutes } from './modules/lessons/routes';
import { lexRoutes } from './modules/lex/routes';
import { createMaterialIndexer } from './modules/materials/indexer';
import { materialRoutes } from './modules/materials/routes';
import { planRoutes } from './modules/plan/routes';
import { proposalRoutes } from './modules/proposals';
import { studyRoutes } from './modules/study/routes';
import { subjectRoutes } from './modules/subjects/routes';
import { syncRoutes } from './modules/sync/routes';
import { topicRoutes } from './modules/topics/routes';
import { trackRoutes } from './modules/track/routes';

/** Serviços expostos em `app.locals.services` (varredura de sessões e espera de sync, usados em testes). */
export interface AppServices {
  sweepExpired: () => number;
  waitForSyncs: () => Promise<void>;
  /** Espera a fila de extração de texto dos materiais esvaziar. */
  waitForMaterials: () => Promise<void>;
}

export function createApp(deps: AppDeps): Express {
  const clock = deps.clock ?? systemClock;
  const { db, config } = deps;

  const ctx: Ctx = {
    db,
    config,
    clock,
    now: () => clock().toISOString(),
    access: createAccessService(db, clock, config),
    llm: deps.llm,
    scrape: deps.scrape,
    google: googleEnabled(config)
      ? (deps.google ??
        createGoogleClient({
          clientId: config.googleClientId!,
          clientSecret: config.googleClientSecret!,
          authUrl: config.googleAuthUrl,
          tokenUrl: config.googleTokenUrl,
        }))
      : null,
    materials: createMaterialIndexer({ db, config, now: () => clock().toISOString() }),
    secrets: config.lexSessionKey ? new SecretBox(config.lexSessionKey) : null,
    limiters: {
      // No banco (rate_limit_hits): um deploy não zera as tentativas de senha nem os cadastros por IP.
      login: new SqliteRateLimiter(db, 10, 10 * MINUTE, clock, 'login'),
      register: new SqliteRateLimiter(db, 10, 10 * MINUTE, clock, 'register'),
      chat: new SqliteRateLimiter(db, 20, MINUTE, clock, 'chat'),
      lexImport: new SqliteRateLimiter(db, 20, 10 * MINUTE, clock, 'lex-import'),
    },
    aiDaily: new SqliteRateLimiter(db, config.aiDailyLimit, DAY, clock),
    activeStreams: new Set(),
    pendingSyncs: new Set(),
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use('/api', securityHeaders);
  // JSON pequeno em tudo, exceto a leitura do LEX enviada pelo favorito (todas as disciplinas e trabalhos de uma vez).
  const jsonSmall = express.json({ limit: '100kb' });
  const jsonLexImport = express.json({ limit: '3mb' });
  app.use((req, res, next) => (req.path === '/api/lex/import' ? jsonLexImport : jsonSmall)(req, res, next));
  app.use(originCheck(config));
  app.use(attachAuth(ctx));

  const api = express.Router();
  api.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  api.get('/config', (_req, res) => {
    res.json({
      appName: config.appName,
      aiMode: ctx.llm.mode,
      aiProvider: aiProviderLabel(ctx.llm.mode, config),
      googleEnabled: ctx.google !== null,
      scraperSource: config.scraperSource,
      lexUrl: config.scraperSource === 'portal' ? config.portalUrl : null,
    });
  });
  api.use(
    authRoutes(ctx),
    accountRoutes(ctx),
    googleRoutes(ctx),
    adminRoutes(ctx),
    subjectRoutes(ctx),
    gradeRoutes(ctx),
    topicRoutes(ctx),
    goalRoutes(ctx),
    studyRoutes(ctx),
    chatRoutes(ctx),
    lessonRoutes(ctx),
    trackRoutes(ctx),
    changeRoutes(ctx),
    calendarRoutes(ctx),
    syncRoutes(ctx),
    lexRoutes(ctx),
    materialRoutes(ctx),
    planRoutes(ctx),
    proposalRoutes(ctx),
  );
  app.use('/api', api);
  if (config.webDist) serveWeb(app, config.webDist, config.cookieSecure);
  app.use(notFoundHandler);
  app.use(errorHandler);

  const services: AppServices = {
    sweepExpired: ctx.access.sweepExpired,
    waitForSyncs: async () => {
      while (ctx.pendingSyncs.size) await Promise.all([...ctx.pendingSyncs]);
    },
    waitForMaterials: () => ctx.materials.idle(),
  };
  app.locals.services = services;
  return app;
}

/**
 * Serve o build do front (Vite) na MESMA origem da API: o front chama `/api` com caminho relativo e o cookie de
 * sessão é SameSite=Strict. Arquivos com hash em /assets são cacheados; o resto (index.html) nunca.
 * Qualquer GET que não seja /api e não seja um arquivo cai no index.html (rotas do React Router).
 */
function serveWeb(app: Express, dist: string, secure: boolean): void {
  const index = join(dist, 'index.html');
  if (!existsSync(index)) throw new Error(`WEB_DIST aponta para "${dist}", mas não há index.html lá. Rode: npm run build`);
  const assets = join(dist, 'assets');
  app.use(webHeaders(secure));
  app.use(
    express.static(dist, {
      index: false,
      setHeaders: (res, path) => {
        res.setHeader('Cache-Control', path.startsWith(assets) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }),
  );
  app.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path === '/api' || req.path.startsWith('/api/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(index);
  });
}
