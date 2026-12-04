// Grava o vídeo curto de demonstração do EduMind (sem áudio) com Playwright + ffmpeg.
//
// Pré-requisitos (na raiz do repositório):
//   npm ci && cp .env.example .env && npm run seed
//   npm run dev                      # API 3001, web 5173, portal 4010
//   npm run build && WEB_DIST=$PWD/apps/web/dist API_PORT=3003 PORT=3003 npm run start -w @edumind/api   # cena sem conexão
// Uso:
//   CHROMIUM_PATH=/caminho/do/chrome node docs/entrega/video/gravar_video.mjs
// Variáveis opcionais: E2E_URL (dev, padrão http://localhost:5173), PROD_URL (build, padrão http://localhost:3003),
//   SCENES=1,3 (grava só algumas cenas; o MP4 final só sai com todas), KEEP=1 (mantém os .webm em /tmp).
// Saída: docs/entrega/video/EduMind_demo.mp4 (H.264, 1280×800, sem áudio).
import { chromium } from 'playwright-core';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const DEV = process.env.E2E_URL ?? 'http://localhost:5173';
const PROD = process.env.PROD_URL ?? 'http://localhost:3003';
const PORTAL = process.env.PORTAL_URL ?? 'http://localhost:4010';
const DEMO = { email: 'aluno@edumind.local', password: 'aluno12345' };
const ADMIN = { email: process.env.ADMIN_EMAIL ?? 'admin@edumind.local', password: process.env.ADMIN_PASSWORD ?? 'admin12345' };
const WORK = mkdtempSync(join(tmpdir(), 'edumind-video-'));
const only = process.env.SCENES ? new Set(process.env.SCENES.split(',').map(Number)) : null;

const MOBILE = {
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
};
const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Legenda sobreposta: div fixo; o texto vai também em window.name para sobreviver a goto/reload. */
const CAPTION_JS = (text, mobile) => {
  let el = document.getElementById('__legenda');
  if (!el) {
    el = document.createElement('div');
    el.id = '__legenda';
    el.setAttribute('aria-hidden', 'true');
    document.documentElement.appendChild(el);
  }
  el.style.cssText = `position:fixed;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;text-align:center;
    background:rgba(8,12,24,.82);color:#fff;font:600 ${mobile ? 19 : 26}px/1.3 system-ui,sans-serif;padding:${mobile ? '10px 14px' : '14px 26px'};
    border-radius:12px;max-width:${mobile ? '92vw' : '86vw'};bottom:${mobile ? '84px' : '28px'};box-shadow:0 4px 18px rgba(0,0,0,.4)`;
  el.textContent = text;
  window.name = JSON.stringify({ legenda: text, mobile });
};
const INIT = () => {
  const restore = () => {
    try {
      const { legenda, mobile } = JSON.parse(window.name || '{}');
      if (!legenda || document.getElementById('__legenda')) return;
      const el = document.createElement('div');
      el.id = '__legenda';
      el.style.cssText = `position:fixed;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;text-align:center;
        background:rgba(8,12,24,.82);color:#fff;font:600 ${mobile ? 19 : 26}px/1.3 system-ui,sans-serif;padding:${mobile ? '10px 14px' : '14px 26px'};
        border-radius:12px;max-width:${mobile ? '92vw' : '86vw'};bottom:${mobile ? '84px' : '28px'};box-shadow:0 4px 18px rgba(0,0,0,.4)`;
      el.textContent = legenda;
      document.documentElement.appendChild(el);
    } catch {}
  };
  document.addEventListener('DOMContentLoaded', restore);
  restore();
};

/** Roda uma cena: um contexto com gravação de vídeo; devolve o caminho do .webm. */
async function scene(n, kind, fn) {
  if (only && !only.has(n)) return;
  console.log(`\nCena ${n} (${kind})`);
  const dir = join(WORK, `cena${n}`);
  const mobile = kind === 'mobile';
  const size = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  const ctx = await browser.newContext({ ...(mobile ? MOBILE : DESKTOP), recordVideo: { dir, size } });
  ctx.setDefaultTimeout(20_000);
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  const legenda = async (t) => {
    await page.evaluate(`(${CAPTION_JS.toString()})(${JSON.stringify(t)}, ${mobile})`);
  };
  try {
    await fn({ ctx, page, legenda, mobile });
  } finally {
    await wait(1500);
    await ctx.close(); // fecha e finaliza o vídeo
  }
  const f = readdirSync(dir).find((x) => x.endsWith('.webm'));
  renameSync(join(dir, f), join(WORK, `cena${n}.webm`));
}

const pausa = (page, ms = 2000) => page.waitForTimeout(ms);
async function digitar(page, loc, texto) {
  await loc.click();
  await loc.pressSequentially(texto, { delay: 90 });
}
async function entrar(page, base, creds, legenda) {
  await page.goto(`${base}/login`);
  await legenda?.('Login com e-mail e senha');
  await pausa(page, 2000);
  await digitar(page, page.getByLabel('E-mail'), creds.email);
  await pausa(page, 800);
  await digitar(page, page.getByLabel('Senha', { exact: true }), creds.password);
  await pausa(page, 1000);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.locator('.shell').waitFor();
  const skip = page.getByRole('button', { name: 'Pular' });
  if (await skip.waitFor({ timeout: 1500 }).then(() => true, () => false)) {
    await skip.click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  }
}
const portal = (acao) => {
  const r = spawnSync('npm', ['run', `portal:${acao}`], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`portal:${acao} falhou: ${r.stderr || r.stdout}`);
};
async function sincronizar(page) {
  const ultimo = async () => (await (await page.request.get(`${DEV}/api/sync`)).json()).last;
  const antes = (await ultimo())?.id ?? 0;
  await page.getByRole('button', { name: 'Sincronizar', exact: true }).click();
  for (const limite = Date.now() + 90_000; Date.now() < limite; await page.waitForTimeout(500)) {
    const l = await ultimo();
    if (l && l.id > antes && l.status !== 'running') return l;
  }
  throw new Error('a sincronização não terminou a tempo');
}

// ------------------------------------------------------------------ 1. Login e Início (celular)
await scene(1, 'mobile', async ({ page, legenda }) => {
  await entrar(page, DEV, DEMO, legenda);
  await page.getByRole('heading', { name: /Olá, Gustavo!/ }).waitFor();
  await legenda('Início: lembretes de prazo e matérias do semestre');
  await pausa(page, 3000);
  await page.mouse.wheel(0, 500);
  await pausa(page, 2500);
  await page.mouse.wheel(0, 600);
  await pausa(page, 2500);
  await page.mouse.wheel(0, -1200);
  await pausa(page, 1500);
  await page.getByRole('link', { name: 'Perfil' }).last().click();
  await legenda('Perfil: dispositivos conectados e sair da conta');
  await page.getByRole('heading', { name: 'Dispositivos conectados' }).waitFor();
  await pausa(page, 2500);
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await page.waitForURL('**/login');
  await legenda('Logout registrado no log de acessos');
  await pausa(page, 2500);
});

// ------------------------------------------------------------------ 2. Aulas e novidades (computador)
await scene(2, 'desktop', async ({ page, legenda }) => {
  portal('reset'); // portal limpo; a sincronização inicial é a linha de base
  await entrar(page, DEV, DEMO, legenda);
  await page.getByRole('link', { name: 'Aulas' }).first().click();
  await page.getByRole('heading', { name: 'Sincronizar com a faculdade' }).waitFor();
  await legenda('Aulas: sincronizando com o portal da faculdade (demonstração)');
  await pausa(page, 2000);
  await sincronizar(page);
  await legenda('Primeira sincronização: linha de base, ainda sem novidades');
  await pausa(page, 3000);
  portal('mudar');
  await legenda('O portal muda: trabalho novo, prazo, nota, aula e sala');
  await pausa(page, 2500);
  await legenda('Sincronizando de novo…');
  await sincronizar(page);
  await page.getByRole('heading', { name: 'Novidades da faculdade' }).waitFor();
  await page.getByRole('list', { name: 'Novidades' }).getByText('Prazo alterado').first().waitFor();
  await legenda('Novidades da faculdade: o app mostra o que mudou');
  await page.getByRole('heading', { name: 'Novidades da faculdade' }).scrollIntoViewIfNeeded();
  await pausa(page, 4000);
  await page.getByRole('button', { name: 'Marcar como vistas' }).click();
  await pausa(page, 2000);
});
portal('reset'); // devolve o portal ao estado original

// ------------------------------------------------------------------ 3. Calendário, trabalhos e notas (computador)
await scene(3, 'desktop', async ({ page, legenda }) => {
  await entrar(page, DEV, DEMO, legenda);
  await page.getByRole('link', { name: 'Calendário' }).first().click();
  await page.locator('.cal-grid').waitFor();
  await page.locator('.cal-chip').first().waitFor();
  await legenda('Calendário do mês: aulas e prazos nas cores das disciplinas');
  await pausa(page, 3500);
  await page.getByRole('tab', { name: 'Semana' }).click();
  await legenda('Visão da semana');
  await pausa(page, 2500);
  await page.getByRole('tab', { name: 'Mês' }).click();
  await pausa(page, 1500);
  await page.getByRole('link', { name: 'Disciplinas' }).first().click();
  await page.getByRole('link', { name: /Desenvolvimento de Dispositivos Móveis/ }).first().click();
  await page.getByRole('tab', { name: /Trabalhos/ }).click();
  await page.locator('#h-proj').waitFor();
  await legenda('Trabalhos da disciplina, notas e projeção da média');
  await pausa(page, 3500);
  const meta = page.getByLabel('Média desejada');
  const original = await meta.inputValue();
  await meta.fill('');
  await meta.pressSequentially('10', { delay: 150 });
  await meta.press('Enter');
  await page.getByText('Meta fora de alcance').waitFor();
  await legenda('Média desejada 10: meta fora de alcance');
  await pausa(page, 3500);
  await meta.fill('');
  await meta.pressSequentially('7', { delay: 150 });
  await meta.press('Enter');
  await page.getByText(/Precisa de .* nos restantes|Meta garantida/).waitFor();
  await legenda('Média desejada 7: quanto precisa tirar nos trabalhos que faltam');
  await pausa(page, 4000);
  if (original && original !== '7') {
    await meta.fill(original);
    await meta.press('Enter');
    await pausa(page, 800);
  }
});

// ------------------------------------------------------------------ 4. Tutor IA (computador)
await scene(4, 'desktop', async ({ page, legenda }) => {
  await entrar(page, DEV, DEMO, legenda);
  await page.getByRole('link', { name: 'Disciplinas' }).first().click();
  await page.getByRole('link', { name: /Engenharia de Software|Desenvolvimento de Dispositivos Móveis/ }).first().click();
  await legenda('Dentro de uma disciplina: Perguntar ao Tutor');
  await pausa(page, 2500);
  await page.getByRole('button', { name: 'Perguntar ao Tutor' }).click();
  await page.getByLabel('Sua dúvida').waitFor();
  await legenda('Tutor IA em modo demonstração (sem chave de IA): respostas de exemplo');
  await pausa(page, 3000);
  await digitar(page, page.getByLabel('Sua dúvida'), 'Pode me explicar o que é um Requisito Funcional?');
  await pausa(page, 1200);
  await page.getByRole('button', { name: 'Enviar pergunta' }).click();
  await legenda('Tutor IA (modo demonstração): a resposta chega em streaming');
  await page.locator('.bubble.assistant').last().waitFor();
  await page.getByRole('button', { name: 'Enviar pergunta' }).waitFor({ timeout: 30_000 });
  await pausa(page, 4500);
});

// ------------------------------------------------------------------ 5. Sem conexão (celular, build de produção)
await scene(5, 'mobile', async ({ ctx, page, legenda }) => {
  await entrar(page, PROD, DEMO, legenda);
  await page.getByRole('heading', { name: /Olá, Gustavo!/ }).waitFor();
  await page.getByRole('region', { name: 'Prazos próximos' }).waitFor();
  await legenda('App instalável: o Início abre com conexão');
  await page.getByRole('link', { name: 'Disciplinas' }).last().click(); // aquece o cache das consultas
  await page.getByText('Banco de Dados').first().waitFor();
  await page.getByRole('link', { name: 'Início' }).last().click();
  await page.getByRole('region', { name: 'Prazos próximos' }).waitFor();
  await page.waitForLoadState('networkidle');
  await pausa(page, 2500);
  await ctx.setOffline(true);
  await legenda('Rede cortada: recarregando a página…');
  await pausa(page, 1500);
  await page.reload();
  await page.getByRole('heading', { name: /Olá, Gustavo!/ }).waitFor();
  await page.getByRole('status').filter({ hasText: 'Sem conexão' }).waitFor();
  await legenda('Sem conexão: o app abre com os últimos dados e avisa');
  await pausa(page, 3500);
  await page.getByRole('link', { name: 'Disciplinas' }).last().click();
  await page.getByText('Banco de Dados').first().waitFor();
  await legenda('As disciplinas continuam disponíveis');
  await pausa(page, 3000);
  await ctx.setOffline(false);
});

// ------------------------------------------------------------------ 6. Administrador (computador)
await scene(6, 'desktop', async ({ page, legenda }) => {
  await entrar(page, DEV, ADMIN, legenda);
  await page.goto(`${DEV}/admin`);
  await page.getByText('Sessões ativas').first().waitFor();
  await page.getByRole('heading', { name: /Logins nos últimos 14 dias/ }).waitFor();
  await legenda('Administrador: visão geral de usuários, sessões e logins');
  await pausa(page, 4000);
  await page.getByRole('link', { name: 'Log de acessos' }).click();
  await page.getByLabel('Usuário').fill(DEMO.email);
  await page.getByText('Saiu do app').first().waitFor();
  await legenda('Log de acessos: quem entrou, quando, e o logout');
  await pausa(page, 3000);
  await page.getByText('Saiu do app').first().scrollIntoViewIfNeeded();
  await pausa(page, 3500);
});

// ------------------------------------------------------------------ montagem com ffmpeg
await browser.close();
if (only) {
  console.log(`\nSó algumas cenas gravadas; arquivos em ${WORK}`);
  process.exit(0);
}
const scenes = [1, 2, 3, 4, 5, 6];
const mp4s = [];
for (const n of scenes) {
  const out = join(WORK, `cena${n}.mp4`);
  const mobile = n === 1 || n === 5;
  const vf = mobile
    ? 'fps=25,scale=-2:800,pad=1280:800:(ow-iw)/2:0:color=0x0f172a,format=yuv420p'
    : 'fps=25,scale=1280:800,format=yuv420p';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(WORK, `cena${n}.webm`), '-vf', vf, '-an',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-movflags', '+faststart', out]);
  mp4s.push(out);
}
const lista = join(WORK, 'lista.txt');
writeFileSync(lista, mp4s.map((f) => `file '${f}'`).join('\n'));
const FINAL = join(HERE, 'EduMind_demo.mp4');
mkdirSync(HERE, { recursive: true });
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', '-an', '-movflags', '+faststart', FINAL]);
console.log(`\nVídeo gravado: ${FINAL}`);
if (!process.env.KEEP) rmSync(WORK, { recursive: true, force: true });
else console.log(`Cenas mantidas em ${WORK}`);
