import { readFileSync } from 'node:fs';
import { fileSource, listZip, readZipEntryBuffer } from './zip';

/** Resultado da extração: partes de texto (com a referência de onde vieram) ou motivo de não haver texto. */
export type Extracted = { kind: 'text'; parts: { ref: string; text: string }[] } | { kind: 'skipped'; reason: string };

const MAX_PAGES = 400;
const MAX_TEXT_FILE = 20 * 1024 * 1024;
const MAX_XML = 50 * 1024 * 1024;

export const normalizeSpaces = (s: string): string => s.replace(/\s+/g, ' ').trim();

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Decodifica entidades comuns (&amp; &lt; &#39; &#x27; …); o que não conhece fica como está. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, g: string) => {
    if (g[0] === '#') {
      const code = g[1]!.toLowerCase() === 'x' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return m;
      return String.fromCodePoint(code);
    }
    return ENTITIES[g.toLowerCase()] ?? m;
  });
}

async function pdfParts(path: string): Promise<{ ref: string; text: string }[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(readFileSync(path));
  // isEvalSupported ainda vale em runtime, mas sumiu dos tipos da v6.
  const task = pdfjs.getDocument({
    data,
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
  } as Parameters<typeof pdfjs.getDocument>[0]);
  const doc = await task.promise;
  try {
    const parts: { ref: string; text: string }[] = [];
    const pages = Math.min(doc.numPages, MAX_PAGES);
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const text = normalizeSpaces(content.items.map((i) => ('str' in i ? i.str : '')).join(' '));
      page.cleanup();
      if (text) parts.push({ ref: `p. ${n}`, text });
    }
    return parts;
  } finally {
    await task.destroy();
  }
}

/** Textos de <tag>…</tag> (ex.: a:t, w:t) de um XML do Office. */
function xmlTexts(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, 'g');
  const out: string[] = [];
  for (const m of xml.matchAll(re)) out.push(decodeEntities(m[1] ?? ''));
  return out.join(' ');
}

async function officeParts(path: string, kind: 'pptx' | 'docx'): Promise<{ ref: string; text: string }[]> {
  const src = fileSource(path);
  let entries: ReturnType<typeof listZip>;
  try {
    entries = listZip(src);
  } finally {
    src.close();
  }
  const read = async (e: (typeof entries)[number]) => (await readZipEntryBuffer(path, e, MAX_XML)).toString('utf8');
  if (kind === 'pptx') {
    const slides = entries
      .map((e) => ({ e, n: /^ppt\/slides\/slide(\d+)\.xml$/.exec(e.name)?.[1] }))
      .filter((s): s is { e: (typeof entries)[number]; n: string } => s.n !== undefined)
      .sort((a, b) => Number(a.n) - Number(b.n));
    const out: { ref: string; text: string }[] = [];
    for (const s of slides) out.push({ ref: `slide ${Number(s.n)}`, text: normalizeSpaces(xmlTexts(await read(s.e), 'a:t')) });
    return out.filter((p) => p.text);
  }
  const doc = entries.find((e) => e.name === 'word/document.xml');
  if (!doc) return [];
  const paragraphs = (await read(doc))
    .split('</w:p>')
    .map((p) => normalizeSpaces(xmlTexts(p, 'w:t')))
    .filter(Boolean);
  const text = paragraphs.join('\n');
  return text ? [{ ref: '', text }] : [];
}

function htmlToText(html: string): string {
  const semTags = html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ');
  return normalizeSpaces(decodeEntities(semTags));
}

function readText(path: string): string {
  const buf = readFileSync(path);
  return buf.subarray(0, MAX_TEXT_FILE).toString('utf8');
}

/**
 * Extrai o texto de um material. PDF corrompido ou .pptx/.docx inválido lançam erro (o indexador marca `failed`);
 * tipos sem texto (imagem, vídeo, áudio, .zip…) voltam `skipped`.
 */
export async function extractText(path: string, mimeType: string, fileName: string): Promise<Extracted> {
  const ext = (fileName.toLowerCase().split('.').pop() ?? '').trim();
  const mime = mimeType.toLowerCase();
  let parts: { ref: string; text: string }[];
  if (mime === 'application/pdf' || ext === 'pdf') parts = await pdfParts(path);
  else if (ext === 'pptx' || mime.includes('presentationml')) parts = await officeParts(path, 'pptx');
  else if (ext === 'docx' || mime.includes('wordprocessingml')) parts = await officeParts(path, 'docx');
  else if (mime === 'text/html' || ext === 'html' || ext === 'htm') parts = [{ ref: '', text: htmlToText(readText(path)) }];
  else if (['txt', 'md', 'csv'].includes(ext) || ['text/plain', 'text/markdown', 'text/csv'].includes(mime))
    parts = [{ ref: '', text: normalizeSpaces(readText(path)) }];
  else if (mime.startsWith('image/')) return { kind: 'skipped', reason: 'sem texto (imagem)' };
  else if (mime.startsWith('video/')) return { kind: 'skipped', reason: 'sem texto (vídeo)' };
  else if (mime.startsWith('audio/')) return { kind: 'skipped', reason: 'sem texto (áudio)' };
  else if (mime === 'application/zip' || ext === 'zip') return { kind: 'skipped', reason: 'arquivo compactado' };
  else return { kind: 'skipped', reason: 'tipo sem leitura de texto' };
  parts = parts.filter((p) => p.text.trim());
  return parts.length ? { kind: 'text', parts } : { kind: 'skipped', reason: 'sem texto' };
}

/**
 * Divide as partes em trechos de ~`size` caracteres, cortando em fim de frase ou espaço (sem cortar palavras) e
 * mantendo a `ref` da parte. No máximo `max` trechos.
 */
export function chunkParts(
  parts: { ref: string; text: string }[],
  size = 900,
  max = 2000,
): { ref: string; text: string }[] {
  const out: { ref: string; text: string }[] = [];
  for (const part of parts) {
    // Mantém quebras de linha só como espaço: o trecho é texto corrido.
    let rest = normalizeSpaces(part.text);
    while (rest && out.length < max) {
      if (rest.length <= size) {
        out.push({ ref: part.ref, text: rest });
        break;
      }
      const win = rest.slice(0, size + 1);
      let cut = -1;
      const sentence = /[.!?;](?=\s)/g;
      for (let m = sentence.exec(win); m; m = sentence.exec(win)) if (m.index + 1 >= size * 0.5) cut = m.index + 1;
      if (cut < 0) cut = win.lastIndexOf(' ');
      if (cut <= 0) cut = size; // palavra gigante sem espaço: corta duro
      out.push({ ref: part.ref, text: rest.slice(0, cut).trim() });
      rest = rest.slice(cut).trim();
    }
    if (out.length >= max) break;
  }
  return out;
}
