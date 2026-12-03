// Gera os ícones do app instalável (PWA) a partir do desenho do logo (o mesmo de public/favicon.svg).
// Uso: node apps/web/scripts/make-icons.mjs   (precisa do Chromium do Playwright; CHROMIUM_PATH opcional)
// Saída em apps/web/public/icons/. Os PNGs ficam no git: só rode de novo se o logo mudar.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(OUT, { recursive: true });

// Capelo (desenho do logo, caixa 64×64, centro visual em 32,32.5).
const GLYPH = `
  <path d="M32 14 8 26l24 12 24-12-24-12Z" fill="#60a5fa"/>
  <path d="M18 33v10c0 4 6.3 8 14 8s14-4 14-8V33l-14 7-14-7Z" fill="#fff"/>
  <rect x="52" y="27" width="3" height="16" rx="1.5" fill="#fbbf24"/>`;
const NAVY = '#1b3a5f';

/** `rounded`: cantos arredondados com fundo transparente (ícone "any"). Sem ele, quadrado cheio (o sistema recorta). */
const svg = ({ rounded, scale }) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" ${rounded ? 'rx="16"' : ''} fill="${NAVY}"/>
  <g transform="translate(32 32.5) scale(${scale}) translate(-32 -32.5)">${GLYPH}</g>
</svg>`;

const ICONS = [
  { file: 'icon-192.png', size: 192, rounded: true, scale: 1 },
  { file: 'icon-512.png', size: 512, rounded: true, scale: 1 },
  // "maskable": o Android recorta em círculo/gota; o desenho fica dentro da zona segura (círculo de 80%).
  { file: 'maskable-512.png', size: 512, rounded: false, scale: 0.72 },
  // iPhone/iPad: quadrado cheio, o iOS arredonda os cantos sozinho.
  { file: 'apple-touch-icon.png', size: 180, rounded: false, scale: 0.86 },
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage();
for (const icon of ICONS) {
  await page.setViewportSize({ width: icon.size, height: icon.size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg(icon).replace('<svg ', `<svg width="${icon.size}" height="${icon.size}" `)}</body></html>`,
  );
  await page.screenshot({ path: join(OUT, icon.file), omitBackground: true, clip: { x: 0, y: 0, width: icon.size, height: icon.size } });
  console.log(`ok  ${icon.file} (${icon.size}×${icon.size})`);
}
await browser.close();
