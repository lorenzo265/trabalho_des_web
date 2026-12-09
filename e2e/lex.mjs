// Teste de ponta a ponta do favorito "EduMind ← LEX", no BUILD DE PRODUÇÃO, com um LEX DE TESTE (não fala com o LEX real).
// O script sobe sozinho:
//   - um LEX de teste em localhost:4030: página /ultra, "login" em /login-teste e a mesma API REST do Blackboard que o
//     adaptador lê (só com o cookie de sessão), com uma política de segurança (CSP) que só deixa a página falar com ela mesma;
//   - a API do EduMind em localhost:3003 servindo apps/web/dist, em modo LEX, com banco temporário.
// O código do favorito é o mesmo que o aluno arrasta para os favoritos: lido do link na tela Trabalhos e executado na página do LEX.
// Os materiais são baixados de um "servidor de arquivos" em outra origem (localhost:4031), como o files.blackboard.com real.
// A página do LEX de teste declara <base href> para outra origem, como o Ultra real (o favorito precisa usar endereços completos).
// Pré-requisito: `npm run build`.  Uso: npm run e2e:lex   (CHROMIUM_PATH muda o navegador)
import { execFileSync, spawn } from 'node:child_process';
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
const MATERIALS = join(tmpdir(), `edumind-lex-e2e-${process.pid}-materiais`);
/** .zip de Dispositivos Móveis que o favorito baixou (o aluno envia ao EduMind na aba Materiais). */
let materialsZip = '';
const USER = { name: 'Ana LEX', email: `ana.lex.${Date.now().toString(36)}@teste.local`, password: 'senhaForte123' };

// ------------------------------------------------------------------ LEX de teste
const day = 86_400_000;
const iso = (offsetDays) => new Date(Date.now() + offsetDays * day).toISOString();
const term = { startDate: iso(-60), endDate: iso(60) };
const state = { gradeProjeto: null, projetoSumiu: false }; // o "professor" lança a nota e depois tira o trabalho, no meio do teste
/** Pedidos que chegaram ao LEX de teste: método, caminho e se vieram do navegador (cookie) ou de outro lugar. */
const lexRequests = [];

function api(pathname) {
  const courses = {
    _101_1: {
      name: '2026/2 - CIC1P0413N0178 - DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS',
      columns: [
        ...(state.projetoSumiu ? [] : [{ id: '_c1', name: 'Projeto G2', score: { possible: 10 }, grading: { type: 'Attempts', due: iso(7) } }]),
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

// "Servidor de arquivos" do Blackboard: outra origem; o LEX redireciona o download para cá e a leitura é liberada (CORS).
const FILES_PORT = Number(process.env.E2E_FILES_PORT ?? 4031);
const FILES = `http://127.0.0.1:${FILES_PORT}`;
/** PDF de uma página com o texto (de verdade: o EduMind extrai o texto para o Tutor). */
function makePdf(text) {
  const stream = `BT /F1 12 Tf 72 700 Td (${text}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => {
    const at = pdf.length;
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
const fileBodies = {
  'plano.pdf': makePdf('Plano de ensino: avaliacao com Prova 1 e Projeto G2.'),
  'aula1.pdf': makePdf('Slides da aula 1: o ciclo de vida de um componente tem montagem, atualizacao e desmontagem.'),
  'aula2.pdf': makePdf('Slides da aula 2: navegacao entre telas com pilha e abas.'),
};
const filesServer = createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, FILES).pathname.slice(1));
  if (!fileBodies[name]) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': 'application/pdf', 'Access-Control-Allow-Origin': '*' }).end(fileBodies[name]);
});
await new Promise((ok) => filesServer.listen(FILES_PORT, ok));

/** Materiais da disciplina de Dispositivos Móveis (formato visto no LEX real). */
const contents = {
  root: [
    { id: '_les1', title: 'Semana 1: introdução', hasChildren: true, contentHandler: { id: 'resource/x-bb-lesson' } },
    { id: '_plano', title: 'Plano de ensino', contentHandler: { id: 'resource/x-bb-file' } },
    { id: '_link', title: 'Documentação do React', contentHandler: { id: 'resource/x-bb-externallink', url: 'https://react.dev' } },
    { id: '_prova', title: 'Prova 1', contentHandler: { id: 'resource/x-bb-asmt-test-link' } },
  ],
  _les1: [
    { id: '_doc', title: 'Leitura da semana', body: '<p>Leiam o capítulo 2 do livro.</p>', contentHandler: { id: 'resource/x-bb-document' } },
    { id: '_pasta', title: 'Slides', hasChildren: true, contentHandler: { id: 'resource/x-bb-folder' } },
  ],
  _pasta: [
    { id: '_s1', title: 'Aula 1', contentHandler: { id: 'resource/x-bb-file' } },
    { id: '_s2', title: 'Aula 2', contentHandler: { id: 'resource/x-bb-file' } },
    { id: '_video', title: 'Gravação', contentHandler: { id: 'resource/x-bb-file' } },
  ],
};
const attachments = {
  _plano: [{ id: '_a1', fileName: 'plano.pdf', mimeType: 'application/pdf' }],
  _s1: [{ id: '_a2', fileName: 'aula1.pdf', mimeType: 'application/pdf' }],
  _s2: [{ id: '_a3', fileName: 'aula2.pdf', mimeType: 'application/pdf' }],
  _video: [{ id: '_a4', fileName: 'gravacao.mp4', mimeType: 'video/mp4' }],
  _doc: [],
};

function materials(pathname) {
  let m = /^\/learn\/api\/public\/v1\/courses\/([^/]+)\/contents$/.exec(pathname);
  if (m) return { results: decodeURIComponent(m[1]) === '_101_1' ? contents.root : [] };
  m = /^\/learn\/api\/public\/v1\/courses\/_101_1\/contents\/([^/]+)\/children$/.exec(pathname);
  if (m) return contents[decodeURIComponent(m[1])] ? { results: contents[decodeURIComponent(m[1])] } : null;
  m = /^\/learn\/api\/public\/v1\/courses\/_101_1\/contents\/([^/]+)\/attachments$/.exec(pathname);
  if (m) return attachments[decodeURIComponent(m[1])] ? { results: attachments[decodeURIComponent(m[1])] } : null;
  return null;
}

const lexServer = createServer((req, res) => {
  const url = new URL(req.url, LEX);
  const loggedIn = /(?:^|;\s*)BbRouter=sessao-de-teste/.test(req.headers.cookie ?? '');
  lexRequests.push({ method: req.method, path: url.pathname, browser: /Chrome/.test(req.headers['user-agent'] ?? ''), loggedIn });
  // Página restritiva, como um LMS de verdade: scripts e conexões só com a própria origem.
  // (o LEX real só manda frame-ancestors; aqui é mais rígido, liberando só o servidor de arquivos, como o files.blackboard.com)
  const csp = `default-src 'self'; script-src 'self'; connect-src 'self' ${FILES}; style-src 'self'`;
  if (url.pathname === '/login-teste') {
    res.writeHead(302, { 'Set-Cookie': 'BbRouter=sessao-de-teste; Path=/; HttpOnly; SameSite=Lax', Location: '/ultra' }).end();
    return;
  }
  if (url.pathname === '/ultra') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp })
      .end(`<!doctype html><meta charset="utf-8"><base href="${FILES}/ultra/"><title>LEX (teste)</title><h1>LEX de teste</h1><p>${loggedIn ? 'Você está logado.' : 'Você não entrou.'}</p>`);
    return;
  }
  if (url.pathname.startsWith('/learn/api/')) {
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (!loggedIn) return res.writeHead(401, { 'Content-Type': 'application/json' }).end('{"status":401,"message":"API request is not authenticated."}');
    const dl = /^\/learn\/api\/public\/v1\/courses\/_101_1\/contents\/[^/]+\/attachments\/([^/]+)\/download$/.exec(url.pathname);
    if (dl) {
      const att = Object.values(attachments).flat().find((a) => a.id === decodeURIComponent(dl[1]));
      return att ? res.writeHead(302, { Location: `${FILES}/${encodeURIComponent(att.fileName)}` }).end() : res.writeHead(404).end();
    }
    const body = api(url.pathname) ?? materials(url.pathname);
    if (!body) return res.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Security-Policy': csp }).end(JSON.stringify(body));
    return;
  }
  res.writeHead(404).end();
});
await new Promise((ok) => lexServer.listen(LEX_PORT, ok));

// ------------------------------------------------------------------ API do EduMind (build de produção), em modo LEX
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(GOOGLE_|PUBLIC_URL|OPENROUTER_|TUTOR_|PORT$|LEX_|PORTAL_|SCRAPER_|MATERIALS_)/.test(k)) delete env[k];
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
    MATERIALS_DIR: MATERIALS,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let apiLog = '';
apiProc.stdout.on('data', (d) => (apiLog += d));
apiProc.stderr.on('data', (d) => (apiLog += d));
function cleanup() {
  apiProc.kill();
  lexServer.close();
  filesServer.close();
  for (const f of [DB, `${DB}-wal`, `${DB}-shm`, materialsZip].filter(Boolean)) rmSync(f, { force: true });
  rmSync(MATERIALS, { recursive: true, force: true });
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

await step('Trabalhos mostra o favorito "EduMind ← LEX" para arrastar e o link do LEX', async () => {
  const reg = await page.request.post(`${BASE}/api/auth/register`, { data: { ...USER, acceptPrivacy: true } });
  assert(reg.status() === 201, `cadastro: ${reg.status()}`);
  await page.goto(`${BASE}/trabalhos`);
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
let lexTab;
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
  await tab.getByText(/2 disciplinas, 3 trabalhos \(2 a fazer, 1 com nota\)/).waitFor();
  await tab.getByText(/Lido .* no seu navegador/).waitFor(); // a idade real da leitura aparece na prévia
  await tab.getByText('DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS').waitFor();
  await tab.getByText('Carla Souza').waitFor();
  assert((await tab.getByText('DISCIPLINA PASSADA').count()) === 0, 'trouxe disciplina de semestre passado');
  const used = lexRequests.slice(before);
  assert(used.length >= 7 && used.every((r) => r.method === 'GET' && r.browser && r.loggedIn), `pedidos ao LEX: ${JSON.stringify(used)}`);
  await lexPage.getByRole('status').filter({ hasText: 'O EduMind abriu em outra aba' }).waitFor();
  lexTab = lexPage;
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

await step('baixar materiais: um .zip por disciplina, com as pastas do LEX, sem passar pelo EduMind', async () => {
  page = lexTab;
  const before = lexRequests.length;
  const downloads = [];
  lexTab.on('download', (d) => downloads.push(d));
  await lexTab.getByRole('button', { name: 'Baixar materiais (.zip)' }).click();
  await lexTab.getByRole('status').filter({ hasText: /Pronto: 2 pacote\(s\) \.zip/ }).waitFor({ timeout: 30_000 });
  const names = downloads.map((d) => d.suggestedFilename()).sort();
  assert(JSON.stringify(names) === JSON.stringify(['BANCO DE DADOS II.zip', 'DESENVOLVIMENTO PARA DISPOSITIVOS MOVEIS.zip']), `pacotes: ${names}`);
  const disp = downloads.find((d) => d.suggestedFilename().startsWith('DESENVOLVIMENTO'));
  const file = join(tmpdir(), `edumind-materiais-${process.pid}.zip`);
  await disp.saveAs(file);
  const listing = execFileSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print("\\n".join(z.namelist())); print("---"); print(z.read([n for n in z.namelist() if n.endswith("aula1.pdf")][0]).decode())', file], { encoding: 'utf8' });
  materialsZip = file;
  for (const want of [
    'DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS/plano.pdf',
    'DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS/Semana 1 introdução/Slides/aula1.pdf',
    'DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS/Semana 1 introdução/Slides/aula2.pdf',
    'DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS/Semana 1 introdução/Leitura da semana.html',
    'DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS/Links externos.txt',
    'DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS/LEIA-ME.txt',
  ]) {
    assert(listing.includes(want), `faltou ${want} no .zip:\n${listing}`);
  }
  assert(!listing.includes('gravacao.mp4'), 'o vídeo entrou no .zip');
  assert(listing.includes('Slides da aula 1: o ciclo de vida'), 'o PDF não veio inteiro');
  const used = lexRequests.slice(before);
  assert(used.every((r) => r.method === 'GET' && r.browser), `pedidos ao LEX: ${JSON.stringify(used)}`);
  await lexTab.close();
});

await step('o .zip baixado vai para a aba Materiais da disciplina e o Tutor responde com o conteúdo dos PDFs', async () => {
  page = edumindTab;
  assert(materialsZip, 'o passo anterior não baixou o .zip');
  await edumindTab.goto(`${BASE}/disciplinas`);
  await edumindTab.getByText('DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS').first().click();
  await edumindTab.getByRole('tab', { name: 'Materiais' }).click();
  await edumindTab.getByText('Nenhum material enviado').waitFor();
  await edumindTab.getByLabel('Arquivo .zip dos materiais').setInputFiles(materialsZip);
  await edumindTab.getByText(/5 arquivo\(s\) adicionado\(s\)/).waitFor();
  // A pasta da disciplina sai; as pastas do LEX ficam. O LEIA-ME não entra.
  await edumindTab.getByRole('heading', { name: 'Semana 1 introdução / Slides' }).waitFor();
  assert((await edumindTab.getByText('LEIA-ME.txt').count()) === 0, 'o LEIA-ME entrou nos materiais');
  await edumindTab.locator('.materials-list').getByText('Tutor usa').nth(4).waitFor({ timeout: 20_000 });
  assert((await edumindTab.getByText('Lendo para o Tutor…').count()) === 0, 'ainda lendo');
  const pdf = await edumindTab.evaluate(async () => {
    const subjects = (await (await fetch('/api/subjects')).json()).items;
    const s = subjects.find((x) => x.name.startsWith('DESENVOLVIMENTO'));
    const list = (await (await fetch(`/api/subjects/${s.id}/materials`)).json()).items;
    const aula1 = list.find((m) => m.fileName === 'aula1.pdf');
    const res = await fetch(`/api/materials/${aula1.id}/file`);
    return { status: res.status, type: res.headers.get('content-type'), start: (await res.text()).slice(0, 8), chunks: aula1.chunks };
  });
  if (process.env.SHOTS_DIR) await edumindTab.screenshot({ path: join(process.env.SHOTS_DIR, 'materiais.png'), fullPage: true });
  assert(pdf.status === 200 && pdf.type === 'application/pdf' && pdf.start === '%PDF-1.4' && pdf.chunks >= 1, `abrir aula1.pdf: ${JSON.stringify(pdf)}`);

  await edumindTab.getByRole('button', { name: 'Perguntar ao Tutor' }).click();
  await edumindTab.waitForURL('**/tutor**');
  await skipTour(edumindTab);
  await edumindTab.getByPlaceholder('Digite sua dúvida aqui...').fill('Quais são as fases do ciclo de vida de um componente?');
  await edumindTab.getByRole('button', { name: 'Enviar pergunta' }).click();
  const chat = edumindTab.getByRole('region', { name: 'Conversa com o Professor Tutor' });
  await chat.getByText('Nos seus materiais').waitFor({ timeout: 20_000 });
  await chat.getByText(/montagem, atualizacao e desmontagem/).first().waitFor();
  await chat.getByText(/aula1\.pdf, p\. 1/).first().waitFor();
  if (process.env.SHOTS_DIR) await edumindTab.screenshot({ path: join(process.env.SHOTS_DIR, 'tutor-materiais.png') });
  rmSync(materialsZip, { force: true });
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

await step('"Entreguei fora do LEX": o aluno anota no trabalho e a anotação é dele (o LEX segue "pendente")', async () => {
  page = edumindTab;
  await edumindTab.goto(`${BASE}/aulas`);
  await skipTour(edumindTab);
  const row = edumindTab.getByRole('listitem').filter({ hasText: 'Trabalho de modelagem' });
  await row.getByRole('button', { name: 'Entreguei fora do LEX' }).click();
  await edumindTab.getByText('Anotado. O plano não cobra mais esse trabalho.').waitFor();
  const a = await edumindTab.evaluate(async () => (await (await fetch('/api/assignments')).json()).items.find((x) => x.title === 'Trabalho de modelagem'));
  assert(a.status === 'pendente' && a.deliveredOutsideAt, `anotação: ${JSON.stringify(a)}`);
});

await step('o trabalho some do LEX: fica riscado com "Saiu do LEX", não é apagado e a anotação do aluno sobrevive à importação', async () => {
  state.projetoSumiu = true;
  const lexPage = await ctx.newPage();
  await lexPage.goto(`${LEX}/ultra`);
  const [tab] = await Promise.all([ctx.waitForEvent('page'), clickBookmark(lexPage, code)]);
  page = tab;
  await tab.getByRole('button', { name: /Importar para o EduMind/ }).click();
  await tab.getByText(/1 trabalho saiu do LEX/).waitFor();
  const items = await tab.evaluate(async () => (await (await fetch('/api/assignments')).json()).items);
  assert(items.length === 3, `trabalhos: ${items.map((x) => x.title)} (nada é apagado)`);
  const gone = items.find((x) => x.title === 'Projeto G2');
  assert(gone.leftLexAt && gone.grade === 9, `Projeto G2: ${JSON.stringify(gone)}`);
  const kept = items.find((x) => x.title === 'Trabalho de modelagem');
  assert(kept.deliveredOutsideAt && kept.leftLexAt === null, `a anotação não sobreviveu: ${JSON.stringify(kept)}`);
  await tab.goto(`${BASE}/aulas`);
  const row = tab.getByRole('listitem').filter({ hasText: 'Saiu do LEX' });
  await row.getByText('Saiu do LEX').waitFor();
  assert((await row.getByText('Projeto G2', { exact: true }).evaluate((el) => getComputedStyle(el).textDecorationLine)) === 'line-through', 'o título não está riscado');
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
