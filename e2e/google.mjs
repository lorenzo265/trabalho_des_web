// Teste de ponta a ponta do login com Google, no BUILD DE PRODUÇÃO, com um Google DE TESTE (não fala com o Google real).
// O script sobe sozinho:
//   - um Google de teste em localhost:4020 (tela "escolha uma conta" + endpoint de token que confere PKCE e segredo);
//   - a API em localhost:3002 servindo apps/web/dist, com GOOGLE_AUTH_URL/GOOGLE_TOKEN_URL apontando para ele e banco temporário.
// Pré-requisito: `npm run build`.  Uso: npm run e2e:google   (CHROMIUM_PATH muda o navegador)
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API_PORT = Number(process.env.E2E_API_PORT ?? 3002);
const GOOGLE_PORT = Number(process.env.E2E_GOOGLE_PORT ?? 4020);
const BASE = `http://localhost:${API_PORT}`;
const GOOGLE = `http://localhost:${GOOGLE_PORT}`;
const CLIENT_ID = 'e2e-cliente.apps.googleusercontent.com';
const CLIENT_SECRET = 'e2e-segredo';
const ADMIN = { email: 'admin@e2e.local', password: 'admin-e2e-12345' };
const DB = join(tmpdir(), `edumind-google-e2e-${process.pid}.db`);

// ------------------------------------------------------------------ Google de teste
/** Erros de protocolo vistos pelo Google de teste (o último passo exige que não haja nenhum). */
const problems = [];
const pendingTx = new Map(); // tela de escolha → dados da autorização
const codes = new Map(); // código → quem entrou + PKCE
let tokenCalls = 0;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function back(res, redirectUri, params) {
  res.writeHead(302, { Location: `${redirectUri}?${new URLSearchParams(params)}` }).end();
}

const google = createServer(async (req, res) => {
  const url = new URL(req.url, GOOGLE);
  if (req.method === 'GET' && url.pathname === '/o/oauth2/v2/auth') {
    const q = Object.fromEntries(url.searchParams);
    const want = { client_id: CLIENT_ID, response_type: 'code', code_challenge_method: 'S256', scope: 'openid email profile' };
    for (const [k, v] of Object.entries(want)) if (q[k] !== v) problems.push(`autorização: ${k}=${q[k]}`);
    if (!q.state || !q.code_challenge || !q.redirect_uri?.startsWith(`${BASE}/api/auth/google/callback`)) problems.push(`autorização incompleta: ${url.search}`);
    const tx = randomBytes(8).toString('hex');
    pendingTx.set(tx, q);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html><meta charset="utf-8">
<title>Google (teste)</title><h1>Escolha uma conta</h1><p>Google de teste do EduMind para ${esc(q.client_id)}</p>
<form action="/o/oauth2/v2/approve" method="get"><input type="hidden" name="tx" value="${tx}">
<label>E-mail <input name="email" type="email"></label> <label>Nome <input name="name"></label>
<button name="acao" value="ok">Continuar</button> <button name="acao" value="cancelar">Cancelar</button></form>`);
    return;
  }
  if (req.method === 'GET' && url.pathname === '/o/oauth2/v2/approve') {
    const q = pendingTx.get(url.searchParams.get('tx'));
    pendingTx.delete(url.searchParams.get('tx'));
    if (!q) return res.writeHead(400).end('tx desconhecida');
    if (url.searchParams.get('acao') === 'cancelar') return back(res, q.redirect_uri, { error: 'access_denied', state: q.state });
    const email = url.searchParams.get('email');
    const code = randomBytes(12).toString('base64url');
    codes.set(code, { email, name: url.searchParams.get('name'), challenge: q.code_challenge, redirectUri: q.redirect_uri });
    return back(res, q.redirect_uri, { code, state: q.state });
  }
  if (req.method === 'POST' && url.pathname === '/token') {
    tokenCalls++;
    let body = '';
    for await (const chunk of req) body += chunk;
    const f = Object.fromEntries(new URLSearchParams(body));
    const c = codes.get(f.code);
    codes.delete(f.code); // código de uso único
    const fail = (why) => {
      problems.push(`token: ${why}`);
      res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'invalid_grant' }));
    };
    if (f.grant_type !== 'authorization_code') return fail(`grant_type=${f.grant_type}`);
    if (f.client_id !== CLIENT_ID || f.client_secret !== CLIENT_SECRET) return fail('cliente ou segredo errados');
    if (!c) return fail('código desconhecido ou reusado');
    if (f.redirect_uri !== c.redirectUri) return fail('redirect_uri diferente da autorização');
    if (createHash('sha256').update(f.code_verifier ?? '').digest('base64url') !== c.challenge) return fail('PKCE não confere');
    const now = Math.floor(Date.now() / 1000);
    const claims = { iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: `sub-${c.email}`, email: c.email, email_verified: true, name: c.name, iat: now, exp: now + 3600 };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(
      JSON.stringify({ access_token: 'at', token_type: 'Bearer', expires_in: 3599, id_token: `${b64({ alg: 'RS256' })}.${b64(claims)}.sem-assinatura` }),
    );
    return;
  }
  res.writeHead(404).end();
});
await new Promise((ok) => google.listen(GOOGLE_PORT, ok));

// ------------------------------------------------------------------ API (build de produção) apontando para o Google de teste
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(GOOGLE_|PUBLIC_URL|OPENROUTER_|TUTOR_|PORT$|LEX_|PORTAL_)/.test(k)) delete env[k];
const api = spawn(join(ROOT, 'node_modules', '.bin', 'tsx'), ['apps/api/src/server.ts'], {
  cwd: ROOT,
  env: {
    ...env,
    API_PORT: String(API_PORT),
    DB_PATH: DB,
    WEB_DIST: join(ROOT, 'apps', 'web', 'dist'),
    SCRAPER_SOURCE: 'mock',
    ADMIN_EMAIL: ADMIN.email,
    ADMIN_PASSWORD: ADMIN.password,
    GOOGLE_CLIENT_ID: CLIENT_ID,
    GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
    GOOGLE_AUTH_URL: `${GOOGLE}/o/oauth2/v2/auth`,
    GOOGLE_TOKEN_URL: `${GOOGLE}/token`,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let apiLog = '';
api.stdout.on('data', (d) => (apiLog += d));
api.stderr.on('data', (d) => (apiLog += d));

function cleanup() {
  api.kill();
  google.close();
  for (const f of [DB, `${DB}-wal`, `${DB}-shm`]) rmSync(f, { force: true });
}
for (let i = 0; ; i++) {
  if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) break;
  if (i === 60 || api.exitCode !== null) {
    console.log(`a API não subiu:\n${apiLog}`);
    cleanup();
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 500));
}

// ------------------------------------------------------------------ passos
const results = [];
let page;
async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ok   ${name}`);
  } catch (e) {
    results.push({ name, ok: false });
    console.log(`  FAIL ${name}\n       ${String(e?.message ?? e).split('\n').slice(0, 4).join('\n       ')}`);
    const file = `${process.env.FAIL_DIR ?? '/tmp'}/google-fail-${results.length}.png`;
    await page?.screenshot({ path: file }).then(() => console.log(`       captura: ${file}`)).catch(() => {});
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const consoleErrors = [];
/** Navegador novo (sem sessão); `mobile` = celular Android. */
async function fresh(mobile = false) {
  const ctx = await browser.newContext(
    mobile
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' }
      : { viewport: { width: 1280, height: 800 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' },
  );
  ctx.setDefaultTimeout(15_000);
  page = await ctx.newPage();
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  return ctx;
}

/** Na tela do Google de teste: escolhe a conta (ou cancela). */
async function chooseGoogleAccount(email, name, action = 'Continuar') {
  await page.waitForURL(`${GOOGLE}/**`);
  if (email) await page.getByLabel('E-mail').fill(email);
  if (name) await page.getByLabel('Nome').fill(name);
  await page.getByRole('button', { name: action }).click();
}

async function skipTour() {
  const skip = page.getByRole('button', { name: 'Pular' });
  if (await skip.waitFor({ timeout: 2000 }).then(() => true, () => false)) await skip.click();
}

const me = () => page.evaluate(async () => (await (await fetch('/api/me')).json()).user);
const ANA = { email: 'ana.google@gmail.com', name: 'Ana Google' };

console.log(`\n[Google] ${BASE} · Google de teste em ${GOOGLE}`);

await step('login mostra o botão "Entrar com Google" ligado', async () => {
  await fresh(true);
  await page.goto(`${BASE}/login`);
  const link = page.getByRole('link', { name: /Entrar com Google/ });
  assert((await link.getAttribute('href')) === '/api/auth/google', `href: ${await link.getAttribute('href')}`);
  assert((await page.getByText('em breve').count()) === 0, 'ainda aparece "em breve"');
});

await step('primeiro acesso pelo Google cria a conta sem senha e entra (com o service worker ativo)', async () => {
  // o app já está instalado/controlado pelo service worker: o login com Google precisa passar por ele
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) await page.reload();
  assert(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'service worker não controla a página');
  await page.getByRole('link', { name: /Entrar com Google/ }).click();
  await chooseGoogleAccount(ANA.email, ANA.name);
  // conta nova: o aviso de privacidade vem antes de a conta existir
  await page.waitForURL(`${BASE}/cadastro/google`);
  await page.getByText(ANA.email).waitFor();
  assert((await page.evaluate(async () => (await fetch('/api/me')).status)) === 401, 'a conta já existia antes do aceite');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.getByText('marque que leu o aviso de privacidade').waitFor();
  await page.getByLabel(/Li o aviso de privacidade/).check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.waitForURL(`${BASE}/`);
  await page.locator('.shell').waitFor();
  await skipTour();
  await page.getByRole('heading', { name: 'Olá, Ana!' }).waitFor();
  const user = await me();
  assert(user.email === ANA.email && user.google === true && user.hasPassword === false, `usuário: ${JSON.stringify(user)}`);
});

await step('conta criada pelo Google não entra por senha', async () => {
  const res = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ANA.email, password: 'qualquer-senha' }) });
  assert(res.status === 401, `login por senha respondeu ${res.status}`);
});

await step('rota protegida → Google → volta para a tela pedida', async () => {
  await page.context().close();
  await fresh();
  await page.goto(`${BASE}/calendario`);
  await page.waitForURL('**/login');
  await page.getByRole('link', { name: /Entrar com Google/ }).click();
  await chooseGoogleAccount(ANA.email, ANA.name);
  await page.waitForURL(`${BASE}/calendario`);
  await page.getByRole('tab', { name: 'Semana' }).waitFor();
  assert((await me()).email === ANA.email, 'entrou em outra conta');
});

await step('cancelar no Google volta ao login com aviso', async () => {
  await page.context().close();
  await fresh(true);
  await page.goto(`${BASE}/login`);
  await page.getByRole('link', { name: /Entrar com Google/ }).click();
  await chooseGoogleAccount(null, null, 'Cancelar');
  await page.waitForURL('**/login?erro=google_cancelado');
  await page.getByRole('alert').filter({ hasText: 'Login com Google cancelado.' }).waitFor();
});

await step('e-mail já cadastrado com senha não se liga sozinho ao Google', async () => {
  await page.getByRole('link', { name: /Entrar com Google/ }).click();
  await chooseGoogleAccount(ADMIN.email, 'Alguém');
  await page.waitForURL('**/login?erro=google_email_cadastrado');
  await page.getByRole('alert').filter({ hasText: 'já tem cadastro com senha' }).waitFor();
  const status = await page.evaluate(async () => (await fetch('/api/me')).status);
  assert(status === 401, `abriu sessão (GET /api/me = ${status})`);
});

await step('conectar o Google no Perfil e depois entrar por ele na mesma conta', async () => {
  await page.context().close();
  await fresh();
  await page.goto(`${BASE}/login`);
  await page.getByLabel('E-mail').fill(ADMIN.email);
  await page.getByLabel('Senha', { exact: true }).fill(ADMIN.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.locator('.shell').waitFor();
  await skipTour();
  await page.goto(`${BASE}/perfil`);
  await page.getByRole('link', { name: 'Conectar Google' }).click();
  await chooseGoogleAccount('admin.pessoal@gmail.com', 'Admin Pessoal');
  await page.waitForURL(`${BASE}/perfil`);
  await page.getByText('Conta Google conectada. Agora você também entra pelo Google.').waitFor();
  await page.getByText('Conectada: você entra com e-mail e senha ou pelo botão do Google.').waitFor();

  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await page.waitForURL('**/login');
  await page.getByRole('link', { name: /Entrar com Google/ }).click();
  await chooseGoogleAccount('admin.pessoal@gmail.com', 'Admin Pessoal');
  // volta para a última tela (o login guarda de onde veio, como no login por senha)
  await page.waitForURL((u) => u.origin === BASE && !u.pathname.startsWith('/login') && !u.pathname.startsWith('/api'));
  await page.locator('.shell').waitFor();
  const user = await me();
  assert(user.email === ADMIN.email && user.role === 'admin' && user.google, `entrou como ${JSON.stringify(user)}`);
});

await step('admin vê o login pelo Google no log de acessos', async () => {
  await page.goto(`${BASE}/admin`);
  await page.getByRole('link', { name: 'Log de acessos' }).click();
  await page.getByLabel('Usuário').fill(ANA.email);
  const row = page.getByRole('row').filter({ hasText: ANA.name }).first();
  await row.waitFor();
  await row.getByRole('cell', { name: 'Google', exact: true }).waitFor();
});

await step('o Google de teste recebeu PKCE, segredo e endereço de retorno certos', async () => {
  assert(tokenCalls === 5, `trocas de código: ${tokenCalls}`); // Ana (2x), e-mail com senha, conectar e entrar como admin
  assert(problems.length === 0, problems.join('; '));
});

await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passos ok`);
if (consoleErrors.length) console.log('Erros na página:\n  ' + [...new Set(consoleErrors)].join('\n  '));
if (failed.length) console.log(`\nLog da API:\n${apiLog}`);
process.exit(failed.length ? 1 : 0);
