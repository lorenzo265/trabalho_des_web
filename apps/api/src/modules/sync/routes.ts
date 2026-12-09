import { Router } from 'express';
import { lexImportSchema, scrapeResultSchema } from '@edumind/contracts';
import type { Ctx } from '../../context';
import { insert, one, run } from '../../db/db';
import type { SyncRunRow } from '../../db/rows';
import { HttpError, tooMany } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import { toSyncRun } from '../../lib/mappers';
import { requireAuth } from '../../middleware/auth';
import { loadSession, markChecked } from '../lex/sessions';
import { assertFreshReading, importScrape } from './import';

const SCRAPE_TIMEOUT_MS = 5 * 60_000;

export function syncRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db, config } = ctx;
  r.use('/sync', requireAuth);

  const latest = (userId: number, running: boolean) =>
    one<SyncRunRow>(
      db,
      `select * from sync_runs where user_id = ? and status ${running ? "=" : "!="} 'running' order by id desc limit 1`,
      userId,
    );

  r.get('/sync', (req, res) => {
    const userId = req.auth!.user.id;
    const current = latest(userId, true);
    const last = latest(userId, false);
    res.json({
      source: config.scraperSource,
      current: current ? toSyncRun(current) : null,
      last: last ? toSyncRun(last) : null,
    });
  });

  // Dispara a leitura em segundo plano (202). As credenciais do portal vêm do ambiente, nunca do cliente.
  r.post('/sync', (req, res) => {
    const userId = req.auth!.user.id;
    if (latest(userId, true)) throw new HttpError(409, 'sync_running', 'Já existe uma sincronização em andamento.');
    // LEX: o aluno precisa ter conectado a própria sessão (login assistido) antes de sincronizar.
    if (config.scraperSource === 'portal') {
      const session = ctx.secrets ? loadSession(db, ctx.secrets, userId) : 'none';
      if (session === 'none') throw new HttpError(409, 'lex_not_connected', 'Conecte sua conta do LEX antes de sincronizar.');
      if (session.status === 'expired') throw new HttpError(409, 'lex_session_expired', 'Sua sessão do LEX venceu. Entre no LEX de novo e reconecte.');
    }
    const runId = insert(
      db,
      "insert into sync_runs (user_id, source, status, started_at) values (?, ?, 'running', ?)",
      userId, config.scraperSource, ctx.now(),
    );

    const job = runSync(ctx, userId, runId).finally(() => ctx.pendingSyncs.delete(job));
    ctx.pendingSyncs.add(job);

    res.status(202).json(toSyncRun(one<SyncRunRow>(db, 'select * from sync_runs where id = ?', runId)!));
  });

  /**
   * Importação pelo favorito "EduMind ← LEX": a leitura foi feita no navegador do aluno, logado no próprio LEX
   * (nenhuma senha ou sessão do LEX chega aqui). Os dados só afetam a conta de quem envia. Vira uma execução de sync
   * normal: entra no histórico e gera novidades a partir da segunda vez.
   */
  r.post('/lex/import', requireAuth, (req, res) => {
    const userId = req.auth!.user.id;
    const wait = ctx.limiters.lexImport.retryAfter(String(userId));
    if (wait !== null) throw tooMany(wait);
    ctx.limiters.lexImport.hit(String(userId));
    const reading = parseBody(lexImportSchema, req.body);
    assertFreshReading(db, userId, reading.fetchedAt); // 409 antes de criar o registro da sincronização
    if (latest(userId, true)) throw new HttpError(409, 'sync_running', 'Já existe uma sincronização em andamento. Espere terminar e importe de novo.');

    const runId = insert(db, "insert into sync_runs (user_id, source, status, started_at) values (?, 'portal', 'running', ?)", userId, ctx.now());
    try {
      const stats = importScrape(db, userId, { ...reading, source: 'portal' }, ctx.now(), { syncRunId: runId });
      run(db, "update sync_runs set status = 'ok', finished_at = ?, stats_json = ? where id = ?", ctx.now(), JSON.stringify(stats), runId);
    } catch (e) {
      run(db, "update sync_runs set status = 'error', finished_at = ?, error = ? where id = ?", ctx.now(), 'Falha ao importar a leitura do LEX.', runId);
      throw e;
    }
    res.status(201).json(toSyncRun(one<SyncRunRow>(db, 'select * from sync_runs where id = ?', runId)!));
  });

  return r;
}

async function runSync(ctx: Ctx, userId: number, runId: number): Promise<void> {
  const { db, config } = ctx;
  const finish = (status: 'ok' | 'error', stats: unknown, error: string | null) =>
    run(
      db,
      'update sync_runs set status = ?, finished_at = ?, stats_json = ?, error = ? where id = ?',
      status, ctx.now(), stats ? JSON.stringify(stats) : null, error, runId,
    );

  let timer: NodeJS.Timeout | undefined;
  const portal = config.scraperSource === 'portal';
  try {
    const session = portal && ctx.secrets ? loadSession(db, ctx.secrets, userId) : 'none';
    if (portal && session === 'none') throw new Error('Conecte sua conta do LEX antes de sincronizar.');
    const raw = await Promise.race([
      ctx.scrape({
        source: config.scraperSource,
        baseUrl: config.portalUrl,
        // No LEX não há usuário e senha no servidor: vale a sessão do próprio aluno.
        username: portal ? '' : config.portalUser,
        password: portal ? '' : config.portalPassword,
        chromiumPath: config.chromiumPath,
        ...(portal && session !== 'none' ? { storageState: session.state } : {}),
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('tempo esgotado ao ler a plataforma')), SCRAPE_TIMEOUT_MS);
      }),
    ]);
    const parsed = scrapeResultSchema.safeParse(raw);
    if (!parsed.success) throw new Error('a plataforma retornou dados em formato inesperado');
    finish('ok', importScrape(db, userId, parsed.data, ctx.now(), { syncRunId: runId }), null);
    if (portal) markChecked(db, userId, 'ok', ctx.now());
  } catch (e) {
    // O LEX recusou a sessão: marca como vencida para a tela pedir a reconexão.
    if (portal && (e as { code?: string }).code === 'invalid_credentials') markChecked(db, userId, 'expired', ctx.now());
    const text = e instanceof Error ? e.message : String(e);
    const msg = config.portalPassword ? text.split(config.portalPassword).join('***') : text;
    finish('error', null, `Não foi possível sincronizar: ${msg}`.slice(0, 300));
  } finally {
    clearTimeout(timer);
  }
}
