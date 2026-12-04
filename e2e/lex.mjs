// Teste de ponta a ponta do favorito "EduMind ← LEX", no BUILD DE PRODUÇÃO, com um LEX DE TESTE (não fala com o LEX real).
// O script sobe sozinho:
//   - um LEX de teste em localhost:4030: página /ultra, "login" em /login-teste e a mesma API REST do Blackboard que o
//     adaptador lê (só com o cookie de sessão), com uma política de segurança (CSP) que só deixa a página falar com ela mesma;
//   - a API do EduMind em localhost:3003 servindo apps/web/dist, em modo LEX, com banco temporário.
// O código do favorito é o mesmo que o aluno arrasta para os favoritos: lido do link na tela Aulas e executado na página do LEX.
// Pré-requisito: `npm run build`.  Uso: npm run e2e:lex   (CHROMIUM_PATH muda o navegador)
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API_PORT = Number(process.env.E2E_API_PORT ?? 3003);
const LEX_PORT = Number(process.env.E2E_LEX_PORT ?? 4030);
const BASE = `http://localhost:${API_PORT}`;
const LEX = `http://localhost:${LEX_PORT}`;
const DB = join(tmpdir(), `edumind-lex-e2e-${process.pid}.db`);
const USER = { name: 'Ana LEX', email: `ana.lex.${Date.now().toString(36)}@teste.local`, password: 'senhaForte123' };

// ------------------------------------------------------------------ LEX de teste
const day = 86_400_000;
const iso = (offsetDays) => new Date(Date.now() + offsetDays * day).toISOString();
const term = { startDate: iso(-60), endDate: iso(60) };
const state = { gradeProjeto: null }; // o "professor" lança a nota no meio do teste
/** Pedidos que chegaram ao LEX de teste: método, caminho e se vieram do navegador (cookie) ou de outro lugar. */
const lexRequests = [];

function api(pathname) {
  const courses = {
    _101_1: {
      name: '2026/2 - CIC1P0413N0178 - DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS',
      columns: [
        { id: '_c1', name: 'Projeto G2', score: { possible: 10 }, grading: { type: 'Attempts', due: iso(7) } },
        { id: '_c2', name: 'Prova 1', score: { possible: 10 }, grading: { type: 'Attempts', due: iso(-20) } },
        { id: '_c3', name: 'Média parcial', score: { possible: 10 }, grading: { type: 'Calculated', due: iso(-1) } },
      ],
      grades: () => [{ columnId: '_c2', status: 'Graded', score: 8.5 }, ...(state.gradeProjeto === null ? [] : [{ columnId: '_c1', status: 'Graded', score: state.gradeProjeto }])],
      teachers: [{ user: { name: { given: 'Rogério', family: 'Ramos' } } }],
    },
    _202_1: {
      name: '2026/2 - CIC1P0420N0179 - BANCO DE DADOS II',
      columns: [{ id: '_d1', name: 'Trabalho de modelagem', score: { possible: 100 }, grading: { type: 'Attempts', due: iso(14) } }],
      grades: () => [],
      teachers: [{ user: { name: { given: 'Carla', family: 'Souza' } } }],
    },
  };
  if (pathname === '/learn/api/v1/users/me') return { id: '_9001_1' };
  if (pathname === '/learn/api/v1/users/me/memberships') {
    return {
      results: [
        ...Object.entries(courses).map(([courseId, c]) => ({ courseId, course: { name: c.name, ...term } })),
        { courseId: '_old_1', course: { name: '2026/1 - X - DISCIPLINA PASSADA', startDate: iso(-300), endDate: iso(-150) } },
      ],
    };
  }
  const m = /^\/learn\/api\/public\/v1\/courses\/([^/]+)\/(gradebook\/columns|gradebook\/users\/_9001_1|users)$/.exec(pathname);
  const course = m && courses[decodeURIComponent(m[1])];
  if (!course) return null;
  if (m[2] === 'gradebook/columns') return { results: course.columns };
  if (m[2] === 'users') return { results: course.teachers };
  return { results: course.grades() };
}

const lexServer = createServer((req, res) => {
  const url = new URL(req.url, LEX);
  const loggedIn = /(?:^|;\s*)BbRouter=sessao-de-teste/.test(req.headers.cookie ?? '');
  lexRequests.push({ method: req.method, path: url.pathname, browser: /Chrome/.test(req.headers['user-agent'] ?? ''), loggedIn });
  // Página restritiva, como um LMS de verdade: scripts e conexões só com a própria origem.
  const csp = "default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self'";
  if (url.pathname === '/login-teste') {
    res.writeHead(302, { 'Set-Cookie': 'BbRouter=sessao-de-teste; Path=/; HttpOnly; SameSite=Lax', Location: '/ultra' }).end();
    return;
  }
  if (url.pathname === '/ultra') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp })
      .end(`<!doctype html><meta charset="utf-8"><title>LEX (teste)</title><h1>LEX de teste</h1><p>${loggedIn ? 'Você está logado.' : 'Você não entrou.'}</p>`);
    return;
  }
  if (url.pathname.startsWith('/learn/api/')) {
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (!loggedIn) return res.writeHead(401, { 'Content-Type': 'application/json' }).end('{"status":401,"message":"API request is not authenticated."}');
    const body = api(url.pathname);
    if (!body) return res.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Security-Policy': csp }).end(JSON.stringify(body));
    return;
  }
  res.writeHead(404).end();
});
await new Promise((ok) => lexServer.listen(LEX_PORT, ok));

// ------------------------------------------------------------------ API do EduMind (build de produção), em modo LEX
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(GOOGLE_|PUBLIC_URL|OPENROUTER_|PORT$|LEX_|PORTAL_|SCRAPER_)/.test(k)) delete env[k];
const apiProc = spawn(join(ROOT, 'node_modules', '.bin', 'tsx'), ['apps/api/src/server.ts'], {
  cwd: ROOT,
  env: {
    ...env,
    API_PORT: String(API_PORT),
    DB_PATH: DB,
    WEB_DIST: join(ROOT, 'apps', 'web', 'dist'),
    SCRAPER_SOURCE: 'portal',
    PORTAL_URL: LEX,
    LEX_SESSION_KEY: 'chave-de-teste-do-e2e-com-mais-de-16',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let apiLog = '';
apiProc.stdout.on('data', (d) => (apiLog += d));
apiProc.stderr.on('data', (d) => (apiLog += d));
function cleanup() {
  apiProc.kill();
  lexServer.close();
  for (const f of [DB, `${DB}-wal`, `${DB}-shm`]) rmSync(f, { force: true });
}
for (let i = 0; ; i++) {
  if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) break;
  if (i === 60 || apiProc.exitCode !== null) {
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
    const file = `${process.env.FAIL_DIR ?? '/tmp'}/lex-fail-${results.length}.png`;
    await page?.screenshot({ path: file }).then(() => console.log(`       captura: ${file}`)).catch(() => {});
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const consoleErrors = [];
async function freshContext() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  ctx.setDefaultTimeout(15_000);
  ctx.on('page', (p) => p.on('pageerror', (e) => consoleErrors.push(e.message)));
  return ctx;
}
async function skipTour(p) {
  const skip = p.getByRole('button', { name: 'Pular' });
  if (await skip.waitFor({ timeout: 2000 }).then(() => true, () => false)) await skip.click();
}
/** Roda o código do favorito na página do LEX, como o clique no favorito. */
const clickBookmark = (lexPage, code) => lexPage.evaluate(code);

console.log(`\n[LEX] ${BASE} · LEX de teste em ${LEX}`);
let code = '';
const ctx = await freshContext();
page = await ctx.newPage();

await step('Aulas mostra o favorito "EduMind ← LEX" para arrastar e o link do LEX', async () => {
  const reg = await page.request.post(`${BASE}/api/auth/register`, { data: USER });
  assert(reg.status() === 201, `cadastro: ${reg.status()}`);
  await page.goto(`${BASE}/aulas`);
  await skipTour(page);
  const link = page.getByRole('link', { name: /EduMind ← LEX/ });
  const href = await link.getAttribute('href');
  assert(href?.startsWith('javascript:'), `href: ${href?.slice(0, 40)}`);
  code = decodeURIComponent(href.slice('javascript:'.length));
  assert(code.includes(JSON.stringify(BASE)), 'o favorito não aponta para este EduMind');
  assert((await page.getByRole('link', { name: 'Abrir o LEX' }).getAttribute('href')) === LEX, 'link do LEX');
});

await step('sem login no LEX, o favorito pede para entrar primeiro e não abre o EduMind', async () => {
  const lexPage = await ctx.newPage();
  await lexPage.goto(`${LEX}/ultra`);
  const opened = [];
  const onPage = (p) => opened.push(p);
  ctx.on('page', onPage);
  await clickBookmark(lexPage, code);
  await lexPage.getByRole('status').filter({ hasText: 'Entre no LEX primeiro' }).waitFor();
  await lexPage.waitForTimeout(500);
  ctx.off('page', onPage);
  assert(opened.every((p) => p.isClosed()), 'ficou uma aba do EduMind aberta');
  await lexPage.close();
});

let edumindTab;
await step('logado no LEX, o favorito lê tudo na página do LEX e abre o EduMind com a prévia', async () => {
  const lexPage = await ctx.newPage();
  await lexPage.goto(`${LEX}/login-teste`);
  await lexPage.getByText('Você está logado.').waitFor();
  const before = lexRequests.length;
  const [tab] = await Promise.all([ctx.waitForEvent('page'), clickBookmark(lexPage, code)]);
  edumindTab = tab;
  page = tab;
  await tab.waitForURL(`${BASE}/importar-lex`);
  await tab.getByRole('heading', { name: 'Confira o que veio do LEX' }).waitFor();
  assert(new URL(tab.url()).hash === '', 'os dados ficaram no endereço');
  await tab.getByText(/2 disciplinas, 3 trabalhos \(2 pendentes, 1 com nota\)/).waitFor();
  await tab.getByText('DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS').waitFor();
  await tab.getByText('Carla Souza').waitFor();
  assert((await tab.getByText('DISCIPLINA PASSADA').count()) === 0, 'trouxe disciplina de semestre passado');
  const used = lexRequests.slice(before);
  assert(used.length >= 7 && used.every((r) => r.method === 'GET' && r.browser && r.loggedIn), `pedidos ao LEX: ${JSON.stringify(used)}`);
  await lexPage.getByRole('status').filter({ hasText: 'Abrindo o EduMind' }).waitFor();
  await lexPage.close();
});

await step('importar grava disciplinas, professores, trabalhos e notas', async () => {
  await edumindTab.getByRole('button', { name: /Importar para o EduMind/ }).click();
  await edumindTab.getByRole('heading', { name: /Importado do LEX/ }).waitFor();
  const data = await edumindTab.evaluate(async () => ({
    subjects: (await (await fetch('/api/subjects')).json()).items.map((s) => `${s.name} · ${s.professor}`).sort(),
    assignments: (await (await fetch('/api/assignments')).json()).items.map((a) => `${a.title}:${a.status}:${a.grade}`).sort(),
  }));
  assert(
    JSON.stringify(data.subjects) === JSON.stringify(['BANCO DE DADOS II · Carla Souza', 'DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS · Rogério Ramos']),
    `disciplinas: ${JSON.stringify(data.subjects)}`,
  );
  assert(
    JSON.stringify(data.assignments) === JSON.stringify(['Projeto G2:pendente:null', 'Prova 1:corrigido:8.5', 'Trabalho de modelagem:pendente:null']),
    `trabalhos: ${JSON.stringify(data.assignments)}`,
  );
  await edumindTab.getByRole('link', { name: 'Ver disciplinas' }).click();
  await edumindTab.getByText('BANCO DE DADOS II').first().waitFor();
});

await step('o professor lança uma nota: clicar no favorito de novo traz a novidade, sem duplicar', async () => {
  state.gradeProjeto = 9;
  const lexPage = await ctx.newPage();
  await lexPage.goto(`${LEX}/ultra`);
  const [tab] = await Promise.all([ctx.waitForEvent('page'), clickBookmark(lexPage, code)]);
  page = tab;
  await tab.getByRole('button', { name: /Importar para o EduMind/ }).click();
  await tab.getByText(/1 novidade desde a última importação/).waitFor();
  const kinds = await tab.evaluate(async () => (await (await fetch('/api/changes')).json()).items.map((c) => c.kind));
  assert(kinds.includes('grade_posted'), `novidades: ${kinds}`);
  const n = await tab.evaluate(async () => (await (await fetch('/api/subjects')).json()).items.length);
  assert(n === 2, `disciplinas duplicadas: ${n}`);
  await lexPage.close();
  await tab.close();
});

await step('sem login no EduMind: o aluno entra e volta para a prévia com os dados', async () => {
  const other = await freshContext();
  const lexPage = await other.newPage();
  await lexPage.goto(`${LEX}/login-teste`);
  const [tab] = await Promise.all([other.waitForEvent('page'), clickBookmark(lexPage, code)]);
  page = tab;
  await tab.waitForURL('**/login');
  await tab.getByLabel('E-mail').fill(USER.email);
  await tab.getByLabel('Senha', { exact: true }).fill(USER.password);
  await tab.getByRole('button', { name: 'Entrar', exact: true }).click();
  await tab.waitForURL(`${BASE}/importar-lex`);
  await tab.getByRole('heading', { name: 'Confira o que veio do LEX' }).waitFor();
  await other.close();
});

await step('o servidor do EduMind nunca falou com o LEX (a leitura foi toda no navegador)', async () => {
  const fromServer = lexRequests.filter((r) => !r.browser);
  assert(fromServer.length === 0, `pedidos ao LEX que não vieram do navegador: ${JSON.stringify(fromServer)}`);
  assert(lexRequests.every((r) => r.method === 'GET'), 'o LEX recebeu algo além de GET');
});

await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passos ok`);
if (consoleErrors.length) console.log('Erros na página:\n  ' + [...new Set(consoleErrors)].join('\n  '));
if (failed.length) console.log(`\nLog da API:\n${apiLog}`);
process.exit(failed.length ? 1 : 0);
