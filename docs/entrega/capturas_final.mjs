// Capturas do relatório final que o `npm run e2e:shots` não grava: login com o botão do Google ativo,
// Perfil com "Conta Google" e "App na tela inicial", e a faixa "Sem conexão" do app instalável.
//
// Precisa do BUILD DE PRODUÇÃO (o service worker só existe nele) e da API com credenciais do Google
// (valores de teste bastam: a captura não chega a falar com o Google):
//   npm run build && npm run seed
//   WEB_DIST=$PWD/apps/web/dist GOOGLE_CLIENT_ID=teste.apps.googleusercontent.com GOOGLE_CLIENT_SECRET=teste \
//     PUBLIC_URL=http://localhost:3001 npm run start -w @edumind/api
//   node docs/entrega/capturas_final.mjs        (E2E_URL muda o endereço; CHROMIUM_PATH, o navegador)
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const BASE = process.env.E2E_URL ?? 'http://localhost:3001';
const OUT = join(dirname(fileURLToPath(import.meta.url)), 'telas');
const MOBILE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'pt-BR',
  timezoneId: 'America/Sao_Paulo',
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
};

const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
});

async function shot(page, name) {
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`captura: ${name}.png`);
}

async function skipTour(page) {
  const skip = page.getByRole('button', { name: 'Pular' });
  if (await skip.waitFor({ timeout: 1500 }).then(() => true, () => false)) await skip.click();
}

try {
  const ctx = await browser.newContext(MOBILE);
  const page = await ctx.newPage();

  await page.goto(`${BASE}/login`);
  await page.getByRole('link', { name: /Google/ }).first().waitFor();
  await shot(page, '23-login-google');

  await page.getByLabel('E-mail').fill('aluno@edumind.local');
  await page.getByLabel('Senha', { exact: true }).fill('aluno12345');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await skipTour(page);

  await page.goto(`${BASE}/perfil`);
  // Rola até o cartão "Conta Google", deixando espaço para o cabeçalho fixo.
  await page.locator('#h-google').waitFor();
  await page.locator('#h-google').evaluate((el) => {
    const card = el.closest('section') ?? el;
    window.scrollTo(0, card.getBoundingClientRect().top + window.scrollY - 72);
  });
  await shot(page, '24-perfil-google-instalar');

  // Sem conexão: o service worker já controla a página e guardou o Início; a rede cai e a página recarrega.
  await page.goto(`${BASE}/`);
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 20_000 });
  await page.reload();
  await page.waitForLoadState('networkidle');
  await ctx.setOffline(true);
  await page.reload();
  await page.getByText('Sem conexão.').waitFor();
  await shot(page, '25-sem-conexao');
  await ctx.close();
} finally {
  await browser.close();
}
