// Gera a apresentação em PDF (docs/apresentacao/Apresentacao_EduMind.pdf) e o roteiro do apresentador (ROTEIRO.md)
// a partir das fontes dos slides: deck.json (ordem), deck.css (estilo), slides/*.html (conteúdo e notas em <aside>)
// e img/ (capturas e logo). As fontes são as mesmas da apresentação online.
//
// Uso (da raiz do repositório): node docs/apresentacao/build_pdf.mjs
//   CHROMIUM_PATH muda o navegador. Precisa de internet só para as fontes (Inter e Space Grotesk, do Google Fonts);
//   sem ela, usa Arial.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const DIR = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const icons = require('lucide-react');

const deck = JSON.parse(readFileSync(join(DIR, 'deck.json'), 'utf8'));
const css = readFileSync(join(DIR, 'deck.css'), 'utf8');

// Ícones da apresentação (nomes do editor de slides) → ícones equivalentes do lucide.
const ICONS = {
  Activity: 'Activity', Book: 'BookOpen', Chart: 'ChartColumn', Chat: 'MessageCircle', CheckCircle: 'CircleCheck',
  Clock: 'Clock', Cloud: 'Cloud', Code: 'Code', Database: 'Database', Globe: 'Globe', Key: 'Key', Lightbulb: 'Lightbulb',
  Link: 'Link', Lock: 'Lock', PaperPlane: 'Send', Star: 'Star', Trust: 'ShieldCheck', Users: 'Users', Warning: 'TriangleAlert',
};
const svgOf = (name) => {
  const Icon = icons[ICONS[name] ?? name];
  if (!Icon) throw new Error(`ícone sem equivalente no lucide: ${name}`);
  return renderToStaticMarkup(createElement(Icon, { width: '100%', height: '100%', strokeWidth: 2 }));
};

// Seta (x-connector): linha com ponta numa ou nas duas extremidades, na largura, cor e espessura do slide.
function connector(attrs) {
  const style = /style="([^"]*)"/.exec(attrs)?.[1] ?? '';
  const get = (k, d) => new RegExp(`${k}:\\s*([^;]+)`).exec(style)?.[1].trim() ?? d;
  const width = parseFloat(get('width', '72'));
  const color = get('color', '#60A5FA');
  const stroke = parseFloat(get('border-width', '4'));
  const head = /head="(\w+)"/.exec(attrs)?.[1] ?? 'end';
  const h = stroke * 5;
  const y = h / 2;
  const tip = stroke * 3.2;
  const start = head === 'both' ? tip : 0;
  const end = width - tip;
  const arrow = (x, dir) => `<path d="M${x} ${y - tip * 0.85} L${x + dir * tip} ${y} L${x} ${y + tip * 0.85} Z" fill="${color}"/>`;
  return `<svg width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" style="display:block;overflow:visible">` +
    `<line x1="${start}" y1="${y}" x2="${end}" y2="${y}" stroke="${color}" stroke-width="${stroke}"/>` +
    arrow(end, 1) + (head === 'both' ? arrow(tip, -1) : '') + '</svg>';
}

const imgUrl = (id) => pathToFileURL(join(DIR, 'img', `${id}.png`)).href;
const slides = deck.order.map((id) => {
  const html = readFileSync(join(DIR, 'slides', `${id}.html`), 'utf8');
  return {
    id,
    notes: (/<aside>([\s\S]*?)<\/aside>/.exec(html)?.[1] ?? '').trim(),
    title: (/<h[12][^>]*>([\s\S]*?)<\/h[12]>/.exec(html)?.[1] ?? id).replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').trim(),
    html: html
      .replace(/<aside>[\s\S]*?<\/aside>/g, '')
      .replace(/\/_blob\/([0-9a-f]{32})/g, (_, b) => imgUrl(b))
      .replace(/<x-icon([^>]*)name="(\w+)"([^>]*)><\/x-icon>/g, (_, a, name, b) => `<x-icon${a}${b}>${svgOf(name)}</x-icon>`)
      .replace(/<x-connector([^>]*)><\/x-connector>/g, (_, a) => `<span class="xc">${connector(a)}</span>`),
  };
});

const fonts = Object.values(deck.faces ?? {}).map((f) => `<link rel="stylesheet" href="${f.href}">`).join('');
const page = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${fonts}<style>
@page { size: 1920px 1080px; margin: 0; }
html, body { margin: 0; padding: 0; }
${css}
section { width: 1920px; height: 1080px; overflow: hidden; position: relative; break-after: page; }
section:last-child { break-after: auto; }
.rise, .fade { animation: none !important; opacity: 1 !important; transform: none !important; }
x-icon { display: inline-block; flex: none; }
x-icon svg { display: block; }
.xc { display: block; }
.status-table { border-collapse: collapse; }
.status-table th, .status-table td { padding: 12px 16px; text-align: left; }
.status-table tr + tr td { border-top: 1px solid var(--line); }
</style></head><body>${slides.map((s) => s.html).join('\n')}</body></html>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const tab = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const tmp = join(DIR, '.render.html');
  writeFileSync(tmp, page);
  await tab.goto(pathToFileURL(tmp).href, { waitUntil: 'networkidle', timeout: 60_000 }).catch(() => tab.waitForLoadState('load'));
  await tab.evaluate(() => document.fonts.ready);
  // Confere que nenhum slide estoura a área (1920×1080).
  const over = await tab.evaluate(() =>
    [...document.querySelectorAll('section')]
      .filter((s) => [...s.children].some((c) => c.getBoundingClientRect().bottom - s.getBoundingClientRect().top > 1080 + 1))
      .map((s) => s.id),
  );
  if (over.length) console.warn(`aviso: conteúdo passando da borda em ${over.join(', ')}`);
  const fontsOk = await tab.evaluate(() => document.fonts.check('700 72px "Space Grotesk"') && document.fonts.check('400 26px Inter'));
  await tab.pdf({ path: join(DIR, 'Apresentacao_EduMind.pdf'), width: '1920px', height: '1080px', printBackground: true, preferCSSPageSize: true });
  const { rmSync } = await import('node:fs');
  rmSync(tmp, { force: true });
  console.log(`PDF: ${slides.length} slides${fontsOk ? '' : ' (sem as fontes do Google Fonts: usou Arial)'}`);
} finally {
  await browser.close();
}

const md = [
  `# ${deck.title} — roteiro do apresentador`,
  '',
  'Gerado de `docs/apresentacao/slides/*.html` (as notas de cada slide) por `node docs/apresentacao/build_pdf.mjs`.',
  'O PDF com os slides está em [`Apresentacao_EduMind.pdf`](Apresentacao_EduMind.pdf).',
  '',
  ...slides.flatMap((s, i) => [`## ${i + 1}. ${s.title}`, '', s.notes || '_Sem notas._', '']),
].join('\n');
writeFileSync(join(DIR, 'ROTEIRO.md'), md);
console.log('Roteiro: docs/apresentacao/ROTEIRO.md');
