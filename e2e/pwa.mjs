// Teste de ponta a ponta do app instalável (PWA), no BUILD DE PRODUÇÃO (o service worker só existe nele).
// Pré-requisito: `npm run build`, `npm run seed` e a API servindo o front:
//   WEB_DIST=$PWD/apps/web/dist npm run start -w @edumind/api      (porta 3001)
// Uso: npm run e2e:pwa      (E2E_URL muda o endereço; CHROMIUM_PATH, o navegador)
import { chromium } from 'playwright-core';

const BASE = process.env.E2E_URL ?? 'http://localhost:3001';
const DEMO = { email: 'aluno@edumind.local', password: 'aluno12345' };
const ADMIN = { email: process.env.ADMIN_EMAIL ?? 'admin@edumind.local', password: process.env.ADMIN_PASSWORD ?? 'admin12345' };
const DATA_CACHE = 'edumind-dados-v1';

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
    const file = `${process.env.FAIL_DIR ?? '/tmp'}/pwa-fail-${results.length}.png`;
    await page?.screenshot({ path: file }).then(() => console.log(`       captura: ${file}`)).catch(() => {});
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

/** URLs guardadas num cache do Cache Storage (só o caminho). */
const cached = (name) =>
  page.evaluate(async (n) => {
    if (!(await caches.has(n))) return null;
    const keys = await (await caches.open(n)).keys();
    return keys.map((r) => new URL(r.url).pathname + new URL(r.url).search);
  }, name);

async function login(creds) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('E-mail').fill(creds.email);
  await page.getByLabel('Senha', { exact: true }).fill(creds.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.locator('.shell').waitFor();
  const skip = page.getByRole('button', { name: 'Pular' });
  if (await skip.waitFor({ timeout: 1500 }).then(() => true, () => false)) await skip.click();
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'pt-BR',
  timezoneId: 'America/Sao_Paulo',
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
});
ctx.setDefaultTimeout(15_000);
page = await ctx.newPage();
const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(e.message));

console.log(`\n[PWA] ${BASE}`);

await step('manifesto válido, com ícones 192, 512 e maskable', async () => {
  await page.goto(`${BASE}/login`);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const res = await page.request.get(new URL(href, BASE).href);
  assert(res.ok(), `manifesto respondeu ${res.status()}`);
  assert(/manifest\+json|json/.test(res.headers()['content-type'] ?? ''), `tipo do manifesto: ${res.headers()['content-type']}`);
  const m = await res.json();
  assert(m.name && m.short_name === 'EduMind' && m.start_url === '/' && m.display === 'standalone', 'campos básicos do manifesto');
  const sizes = m.icons.map((i) => `${i.sizes}:${i.purpose ?? 'any'}`);
  for (const want of ['192x192:any', '512x512:any', '512x512:maskable']) assert(sizes.includes(want), `falta o ícone ${want}`);
  for (const icon of m.icons) {
    const r = await page.request.get(new URL(icon.src, BASE).href);
    assert(r.ok() && r.headers()['content-type'] === 'image/png', `ícone ${icon.src}: ${r.status()} ${r.headers()['content-type']}`);
  }
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  assert((await page.request.get(new URL(apple, BASE).href)).ok(), 'apple-touch-icon');
});

await step('sw.js servido sem cache longo', async () => {
  const r = await page.request.get(`${BASE}/sw.js`);
  assert(r.ok(), `sw.js respondeu ${r.status()}`);
  assert(/javascript/.test(r.headers()['content-type'] ?? ''), `tipo do sw.js: ${r.headers()['content-type']}`);
  assert(/no-cache/.test(r.headers()['cache-control'] ?? ''), `cache-control do sw.js: ${r.headers()['cache-control']}`);
});

await step('service worker assume a página e guarda os arquivos do app', async () => {
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 20_000 });
  const keys = await page.evaluate(() => caches.keys());
  const shell = keys.find((k) => k.startsWith('edumind-app-'));
  assert(shell, `sem cache do app (caches: ${keys.join(', ')})`);
  const files = await cached(shell);
  assert(files.includes('/') && files.includes('/manifest.webmanifest'), 'index e manifesto no cache');
  assert(files.some((f) => /^\/assets\/Tutor-.*\.js$/.test(f)), 'a tela do Tutor (carregada sob demanda) também fica guardada');
});

await step('com conexão, os dados da conta ficam guardados', async () => {
  await login(DEMO);
  await page.getByRole('heading', { name: /Olá, Gustavo!/ }).waitFor();
  await page.getByRole('region', { name: 'Entregas' }).waitFor();
  await page.getByRole('link', { name: 'Matérias', exact: true }).last().click();
  await page.getByText('Banco de Dados').first().waitFor();
  await page.getByRole('link', { name: 'Hoje', exact: true }).last().click();
  await page.getByRole('region', { name: 'Entregas' }).waitFor();
  await page.waitForLoadState('networkidle');
  const data = await cached(DATA_CACHE);
  assert(data?.includes('/api/me') && data.includes('/api/subjects'), `dados guardados: ${JSON.stringify(data)}`);
});

await step('sem conexão, o app abre com os dados guardados e avisa', async () => {
  await ctx.setOffline(true);
  await page.reload();
  await page.getByRole('heading', { name: /Olá, Gustavo!/ }).waitFor();
  await page.getByRole('status').filter({ hasText: 'Sem conexão' }).waitFor();
  await page.getByRole('link', { name: 'Matérias', exact: true }).last().click();
  await page.getByText('Banco de Dados').first().waitFor();
});

await step('sem conexão, a tela do Tutor abre (arquivo guardado) e um endereço direto também', async () => {
  await page.getByRole('link', { name: 'Tutor', exact: true }).last().click();
  await page.getByText('Chat de Aprendizado').first().waitFor();
  await page.goto(`${BASE}/calendario`);
  await page.getByRole('tab', { name: 'Semana' }).waitFor();
  // Mês nunca aberto com conexão: a mensagem fala da falta de internet, não de "API fora do ar".
  await page.getByText(/ainda não está guardado neste aparelho/).first().waitFor();
  await page.getByRole('status').filter({ hasText: 'Sem conexão' }).waitFor();
});

await step('a conexão volta e o aviso some', async () => {
  await ctx.setOffline(false);
  await page.getByRole('status').filter({ hasText: 'Sem conexão' }).waitFor({ state: 'detached' });
});

await step('sair apaga os dados guardados: sem conexão, abre o login e não a conta', async () => {
  await page.goto(`${BASE}/perfil`);
  await page.getByRole('heading', { name: 'App na tela inicial' }).waitFor();
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await page.waitForURL('**/login');
  const data = await cached(DATA_CACHE);
  assert(!data || !data.includes('/api/me'), `ainda há dados da conta: ${JSON.stringify(data)}`);
  await ctx.setOffline(true);
  await page.goto(`${BASE}/`);
  await page.waitForURL('**/login');
  await ctx.setOffline(false);
});

await step('área do admin nunca fica guardada no aparelho', async () => {
  await login(ADMIN);
  await page.goto(`${BASE}/admin`);
  await page.getByRole('heading', { name: /Logins nos últimos 14 dias/ }).waitFor();
  await page.waitForLoadState('networkidle');
  const data = (await cached(DATA_CACHE)) ?? [];
  assert(!data.some((u) => u.startsWith('/api/admin')), `admin guardado: ${data.filter((u) => u.startsWith('/api/admin'))}`);
});

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passos ok`);
if (consoleErrors.length) console.log('Erros na página:\n  ' + [...new Set(consoleErrors)].join('\n  '));
process.exit(failed.length ? 1 : 0);
