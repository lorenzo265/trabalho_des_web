import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { configProblems, loadConfig } from '../src/config';
import { SecretBox } from '../src/lib/secret-box';
import { makeApp, sampleScrape, signup, type TestApp } from './helpers';

const KEY = 'chave-de-teste-com-mais-de-16';
const LEX = 'https://lex.exemplo.edu.br';
const portal = { scraperSource: 'portal' as const, portalUrl: LEX, lexSessionKey: KEY };

const cookie = (name: string, domain: string, value = `valor-${name}`) => ({ name, value, domain, path: '/', httpOnly: true, secure: true, sameSite: 'Lax' as const });
const sessionFile = () => ({
  cookies: [cookie('BbRouter', 'lex.exemplo.edu.br', 'SEGREDO-DA-SESSAO'), cookie('JSESSIONID', '.exemplo.edu.br'), cookie('login', 'login.microsoftonline.com')],
  origins: [{ origin: LEX, localStorage: [{ name: 'k', value: 'v' }] }],
});

const expiredScrape = async () => {
  throw Object.assign(new Error('A sessão do LEX expirou ou não existe.'), { code: 'invalid_credentials' });
};

async function waitSync(t: TestApp) {
  await t.services.waitForSyncs();
}

describe('SecretBox', () => {
  it('cifra e decifra; adulteração e chave errada devolvem null', () => {
    const box = new SecretBox(KEY);
    const sealed = box.encrypt('{"a":1}');
    expect(sealed).not.toContain('"a"');
    expect(box.decrypt(sealed)).toBe('{"a":1}');
    expect(box.encrypt('{"a":1}')).not.toBe(sealed); // IV novo a cada vez
    // adultera de verdade: inverte um bit do texto cifrado (trocar caracteres do base64 pode não mudar nenhum byte)
    const [v, iv, tag, data] = sealed.split('.');
    const bytes = Buffer.from(data!, 'base64url');
    bytes[0]! ^= 1;
    expect(box.decrypt([v, iv, tag, bytes.toString('base64url')].join('.'))).toBeNull();
    expect(new SecretBox('outra-chave-com-16-ou-mais').decrypt(sealed)).toBeNull();
    expect(box.decrypt('lixo')).toBeNull();
    expect(() => new SecretBox('curta')).toThrow();
  });
});

describe('configProblems', () => {
  it('portal exige chave de cifra e https; mock não exige nada', () => {
    expect(configProblems(loadConfig({}))).toEqual([]);
    const bad = configProblems(loadConfig({ SCRAPER_SOURCE: 'portal', PORTAL_URL: 'http://lex.exemplo.edu.br' }));
    expect(bad).toHaveLength(2);
    expect(configProblems(loadConfig({ SCRAPER_SOURCE: 'portal', PORTAL_URL: LEX, LEX_SESSION_KEY: KEY }))).toEqual([]);
    // LEX de teste em localhost (e2e do favorito) pode ser http
    expect(configProblems(loadConfig({ SCRAPER_SOURCE: 'portal', PORTAL_URL: 'http://localhost:4030', LEX_SESSION_KEY: KEY }))).toEqual([]);
  });
});

describe('conexão com o LEX (/api/lex/session)', () => {
  it('exige login e começa desconectado', async () => {
    const t = makeApp({ config: portal });
    expect((await request(t.app).get('/api/lex/session')).status).toBe(401);
    const { agent } = await signup(t.app);
    expect((await agent.get('/api/lex/session')).body).toEqual({ connected: false, status: null, connectedAt: null, checkedAt: null });
  });

  it('guarda só os cookies do LEX, cifrados, e o aluno pode apagar', async () => {
    const t = makeApp({ config: portal });
    const { agent, user } = await signup(t.app);

    const res = await agent.post('/api/lex/session').send(sessionFile());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ connected: true, status: 'ok', checkedAt: null });

    const row = t.db.prepare('select * from lex_sessions where user_id = ?').get(user.id) as { payload: string };
    expect(row.payload).not.toContain('SEGREDO-DA-SESSAO'); // nunca em texto puro no banco
    const stored = JSON.parse(new SecretBox(KEY).decrypt(row.payload)!);
    expect(stored.cookies.map((c: { name: string }) => c.name)).toEqual(['BbRouter', 'JSESSIONID']); // sem o cookie da Microsoft
    expect(stored.origins).toEqual([]); // sem localStorage

    expect((await agent.delete('/api/lex/session')).status).toBe(204);
    expect((await agent.get('/api/lex/session')).body.connected).toBe(false);
  });

  it('cada aluno só vê a própria conexão', async () => {
    const t = makeApp({ config: portal });
    const a = await signup(t.app);
    const b = await signup(t.app);
    await a.agent.post('/api/lex/session').send(sessionFile());
    expect((await b.agent.get('/api/lex/session')).body.connected).toBe(false);
    await b.agent.delete('/api/lex/session');
    expect((await a.agent.get('/api/lex/session')).body.connected).toBe(true);
  });

  it('rejeita arquivo sem cookies, sem cookies do LEX ou com formato errado', async () => {
    const t = makeApp({ config: portal });
    const { agent } = await signup(t.app);
    for (const body of [{}, { cookies: [] }, { cookies: [cookie('x', 'login.microsoftonline.com')] }, 'texto']) {
      const res = await agent.post('/api/lex/session').send(body as object);
      expect(res.status).toBe(400);
    }
    expect((await agent.post('/api/lex/session').send({ cookies: [cookie('x', 'login.microsoftonline.com')] })).body.error.code).toBe('lex_session_invalid');
  });

  it('com a fonte mock a conexão fica desabilitada (503)', async () => {
    const t = makeApp();
    const { agent } = await signup(t.app);
    const res = await agent.post('/api/lex/session').send(sessionFile());
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('lex_disabled');
  });

  it('sessão cifrada com outra chave é descartada, não quebra o sync', async () => {
    const t = makeApp({ config: portal });
    const { agent, user } = await signup(t.app);
    await agent.post('/api/lex/session').send(sessionFile());
    t.db.prepare('update lex_sessions set payload = ? where user_id = ?').run(new SecretBox('chave-antiga-diferente-123').encrypt('{}'), user.id);
    const res = await agent.post('/api/sync');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('lex_not_connected');
    expect((await agent.get('/api/lex/session')).body.connected).toBe(false);
  });
});

describe('sincronização pelo LEX', () => {
  it('sem conexão não dispara o scraper', async () => {
    const t = makeApp({ config: portal });
    const { agent } = await signup(t.app);
    const res = await agent.post('/api/sync');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('lex_not_connected');
    expect(t.scrape).not.toHaveBeenCalled();
  });

  it('usa a sessão do próprio aluno (sem usuário nem senha) e marca como válida', async () => {
    const t = makeApp({ config: portal });
    const { agent } = await signup(t.app);
    await agent.post('/api/lex/session').send(sessionFile());
    expect((await agent.post('/api/sync')).status).toBe(202);
    await waitSync(t);

    const call = t.scrape.mock.calls[0]![0];
    expect(call).toMatchObject({ source: 'portal', baseUrl: LEX, username: '', password: '' });
    expect((call.storageState as { cookies: { name: string }[] }).cookies.map((c) => c.name)).toEqual(['BbRouter', 'JSESSIONID']);
    expect((await agent.get('/api/sync')).body.last.status).toBe('ok');
    const status = (await agent.get('/api/lex/session')).body;
    expect(status).toMatchObject({ connected: true, status: 'ok' });
    expect(status.checkedAt).not.toBeNull();
  });

  it('o LEX recusar a sessão marca como vencida e pede para reconectar', async () => {
    const t = makeApp({ config: portal, scrape: expiredScrape });
    const { agent } = await signup(t.app);
    await agent.post('/api/lex/session').send(sessionFile());
    await agent.post('/api/sync');
    await waitSync(t);

    const sync = (await agent.get('/api/sync')).body;
    expect(sync.last.status).toBe('error');
    expect(sync.last.error).toContain('sessão do LEX');
    expect((await agent.get('/api/lex/session')).body.status).toBe('expired');

    const again = await agent.post('/api/sync');
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('lex_session_expired');

    // Reconectar volta a permitir.
    await agent.post('/api/lex/session').send(sessionFile());
    expect((await agent.get('/api/lex/session')).body.status).toBe('ok');
    expect((await agent.post('/api/sync')).status).toBe(202);
    await waitSync(t);
  });

  it('um erro qualquer do scraper NÃO marca a sessão como vencida', async () => {
    const t = makeApp({
      config: portal,
      scrape: async () => {
        throw Object.assign(new Error('LEX fora do ar'), { code: 'unreachable' });
      },
    });
    const { agent } = await signup(t.app);
    await agent.post('/api/lex/session').send(sessionFile());
    await agent.post('/api/sync');
    await waitSync(t);
    expect((await agent.get('/api/lex/session')).body.status).toBe('ok');
  });

  it('importa o resultado como no mock (mesma tabela de disciplinas)', async () => {
    const t = makeApp({ config: portal, scrape: async () => ({ ...sampleScrape(), source: 'portal' }) });
    const { agent } = await signup(t.app);
    await agent.post('/api/lex/session').send(sessionFile());
    await agent.post('/api/sync');
    await waitSync(t);
    expect((await agent.get('/api/subjects')).body.items).toHaveLength(2);
  });
});

describe('front servido pela API (WEB_DIST)', () => {
  const dist = mkdtempSync(join(tmpdir(), 'edumind-web-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>EduMind</title><div id="root"></div>');
  writeFileSync(join(dist, 'assets', 'app-abc123.js'), 'console.log(1)');

  it('serve o index, o fallback das rotas do React e arquivos com cache longo', async () => {
    const t = makeApp({ config: { webDist: dist, cookieSecure: true } });
    const home = await request(t.app).get('/');
    expect(home.status).toBe(200);
    expect(home.text).toContain('EduMind');
    expect(home.headers['content-security-policy']).toContain("script-src 'self'");
    expect(home.headers['cache-control']).toBe('no-cache');
    expect(home.headers['strict-transport-security']).toContain('max-age');

    const spa = await request(t.app).get('/aulas/semana');
    expect(spa.status).toBe(200);
    expect(spa.text).toContain('id="root"');

    const asset = await request(t.app).get('/assets/app-abc123.js');
    expect(asset.status).toBe(200);
    expect(asset.headers['cache-control']).toContain('immutable');
  });

  it('a API continua em JSON (404 e headers estritos) e POST fora de /api não vira HTML', async () => {
    const t = makeApp({ config: { webDist: dist } });
    const miss = await request(t.app).get('/api/nao-existe');
    expect(miss.status).toBe(404);
    expect(miss.body.error.code).toBe('not_found');
    expect(miss.headers['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
    expect((await request(t.app).get('/api/health')).body).toEqual({ ok: true });
    expect((await request(t.app).post('/qualquer')).status).toBe(404);
  });

  it('WEB_DIST sem build falha cedo, com mensagem clara', () => {
    expect(() => makeApp({ config: { webDist: join(dist, 'nao-existe') } })).toThrow(/npm run build/);
  });
});
