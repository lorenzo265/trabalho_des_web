import { asciiFileName, safeName, zipStore, type ZipEntry } from './zip';

/**
 * Materiais das disciplinas do LEX, lidos e baixados DENTRO do navegador do aluno (favorito "EduMind ← LEX").
 * Só GET, na API do próprio LEX e com a sessão que o aluno já abriu. Os arquivos vão do LEX direto para o computador
 * dele num .zip por disciplina: nada passa pelo servidor do EduMind.
 *
 * O que o LEX tem (diagnóstico de 04/12): pastas (`x-bb-folder`) e aulas (`x-bb-lesson`) com itens dentro; arquivos
 * (`x-bb-file`, com anexo); documentos do Ultra (`x-bb-document`, quase sempre só texto, às vezes com anexo); links
 * externos; e itens que não são arquivo (provas, links para outras partes do curso), que ficam de fora.
 */

export interface CourseToPack {
  externalId: string;
  name: string;
}

interface Content {
  id?: string;
  title?: string;
  body?: string;
  hasChildren?: boolean;
  contentHandler?: { id?: string; url?: string };
  availability?: { available?: string };
}
interface Attachment {
  id?: string;
  fileName?: string;
  mimeType?: string;
}
interface Paged<T> {
  results?: T[];
  paging?: { nextPage?: string };
}

export interface MaterialFile {
  path: string[];
  contentId: string;
  attachmentId: string;
  fileName: string;
  mimeType: string | null;
}
export interface MaterialDoc {
  path: string[];
  title: string;
  html: string;
}
export interface MaterialLink {
  path: string[];
  title: string;
  url: string;
}
export interface CourseMaterials {
  course: CourseToPack;
  files: MaterialFile[];
  documents: MaterialDoc[];
  links: MaterialLink[];
  /** Itens que não são arquivo (provas, links internos…), por tipo. */
  other: Record<string, number>;
  /** Pastas que o LEX não deixou abrir (ainda não liberadas, por exemplo). */
  unreadable: string[];
}

/** GET em JSON na API do LEX, sempre com o endereço completo (a página do Ultra declara <base href> para o CDN). */
export type LexGet = (path: string) => Promise<{ status: number; json: unknown }>;

export function lexGetter(base: string, doFetch: typeof fetch = (...a) => fetch(...a)): LexGet {
  return async (path) => {
    const res = await doFetch(path.startsWith('http') ? path : `${base}${path}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
    return { status: res.status, json: res.ok ? await res.json().catch(() => null) : null };
  };
}

const MAX_DEPTH = 8;
const MAX_ITEMS = 3000;

async function getAll<T>(get: LexGet, path: string): Promise<{ status: number; items: T[] }> {
  const items: T[] = [];
  let next: string | undefined = path;
  let status = 200;
  for (let i = 0; next && i < 30; i++) {
    const r = await get(next);
    status = r.status;
    if (status !== 200) break;
    const body = r.json as Paged<T> | null;
    items.push(...(body?.results ?? []));
    next = body?.paging?.nextPage || undefined;
  }
  return { status, items };
}

/** Percorre pastas e aulas da disciplina e separa arquivos, documentos com texto e links. */
export async function listCourseMaterials(get: LexGet, course: CourseToPack, onItem?: (seen: number) => void): Promise<CourseMaterials> {
  const out: CourseMaterials = { course, files: [], documents: [], links: [], other: {}, unreadable: [] };
  const cid = encodeURIComponent(course.externalId);
  const root = await getAll<Content>(get, `/learn/api/public/v1/courses/${cid}/contents?limit=200`);
  if (root.status === 401) throw Object.assign(new Error('sessão do LEX ausente'), { code: 'invalid_credentials' });
  if (root.status !== 200) {
    out.unreadable.push(`(conteúdo da disciplina: status ${root.status})`);
    return out;
  }
  const queue = root.items.map((c) => ({ c, path: [] as string[], depth: 0 }));
  let seen = 0;
  while (queue.length && seen < MAX_ITEMS) {
    const { c, path, depth } = queue.shift()!;
    seen++;
    onItem?.(seen);
    if (!c.id || c.availability?.available === 'No') continue;
    const title = (c.title ?? '').trim() || 'Sem título';
    const kind = c.contentHandler?.id ?? '';
    const id = encodeURIComponent(c.id);

    if (c.hasChildren && depth < MAX_DEPTH) {
      const kids = await getAll<Content>(get, `/learn/api/public/v1/courses/${cid}/contents/${id}/children?limit=200`);
      if (kids.status !== 200) out.unreadable.push([...path, title].join(' / '));
      for (const k of kids.items) queue.push({ c: k, path: [...path, title], depth: depth + 1 });
      continue;
    }
    if (kind === 'resource/x-bb-file' || kind === 'resource/x-bb-document') {
      const att = await getAll<Attachment>(get, `/learn/api/public/v1/courses/${cid}/contents/${id}/attachments`);
      for (const a of att.items) {
        if (!a.id) continue;
        out.files.push({ path, contentId: c.id, attachmentId: a.id, fileName: a.fileName?.trim() || title, mimeType: a.mimeType ?? null });
      }
      if (kind === 'resource/x-bb-document' && c.body && c.body.replace(/<[^>]*>/g, '').trim()) {
        out.documents.push({ path, title, html: c.body });
      }
      continue;
    }
    if (kind === 'resource/x-bb-externallink' && c.contentHandler?.url) {
      out.links.push({ path, title, url: c.contentHandler.url });
      continue;
    }
    const label = kind.replace(/^resource\/x-bb-/, '') || 'sem tipo';
    out.other[label] = (out.other[label] ?? 0) + 1;
  }
  return out;
}

/** Vídeos e arquivos muito grandes ficam fora do .zip (o aluno abre no LEX). */
export const SKIP_MIME = /^(video|audio)\//i;
export const MAX_FILE_BYTES = 300 * 1024 * 1024;
const MAX_ZIP_BYTES = 1.8 * 1024 * 1024 * 1024;

export interface PackProgress {
  (message: string): void;
}

export interface PackResult {
  zips: { fileName: string; bytes: number; files: number }[];
  skipped: string[];
}

/** Página HTML de um documento do LEX, sem scripts (o texto vem do LEX; abrimos como arquivo local). */
function documentPage(doc: MaterialDoc, courseName: string): Uint8Array {
  const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
  return new TextEncoder().encode(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8">` +
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src * data:; style-src 'unsafe-inline'">` +
      `<title>${esc(doc.title)}</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:860px;margin:32px auto;padding:0 16px">` +
      `<p style="color:#64748B">${esc(courseName)}${doc.path.length ? ` · ${esc(doc.path.join(' / '))}` : ''} · baixado do LEX pelo EduMind</p>` +
      `<h1>${esc(doc.title)}</h1>${doc.html}</body></html>`,
  );
}

/**
 * Baixa os arquivos de uma disciplina e monta o(s) .zip (pastas iguais às do LEX). `download` busca os bytes de um
 * anexo; `save` entrega o .zip ao navegador. Devolve o que foi salvo e o que ficou de fora (com o motivo).
 */
export async function packCourse(
  m: CourseMaterials,
  download: (f: MaterialFile) => Promise<Uint8Array>,
  save: (parts: Uint8Array[], fileName: string) => void,
  say: PackProgress,
  now: () => Date = () => new Date(),
): Promise<PackResult> {
  const courseDir = safeName(m.course.name, 'Disciplina');
  const result: PackResult = { zips: [], skipped: [] };
  const used = new Set<string>();
  const unique = (parts: string[]) => {
    const base = [courseDir, ...parts.slice(0, -1).map((p) => safeName(p))].join('/');
    const file = safeName(parts[parts.length - 1]!, 'arquivo');
    const dot = file.lastIndexOf('.');
    const [stem, ext] = dot > 0 ? [file.slice(0, dot), file.slice(dot)] : [file, ''];
    let name = `${base}/${file}`;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base}/${stem} (${i})${ext}`;
    used.add(name.toLowerCase());
    return name;
  };

  let entries: ZipEntry[] = [];
  let bytes = 0;
  let part = 1;
  const flush = (last: boolean) => {
    if (!entries.length) return;
    const suffix = part > 1 || !last ? ` (parte ${part})` : '';
    const fileName = `${asciiFileName(m.course.name, 'Disciplina')}${suffix}.zip`;
    save(zipStore(entries), fileName);
    result.zips.push({ fileName, bytes, files: entries.length });
    entries = [];
    bytes = 0;
    part++;
  };

  const total = m.files.length;
  for (const [i, f] of m.files.entries()) {
    const label = [...f.path, f.fileName].join(' / ');
    if (f.mimeType && SKIP_MIME.test(f.mimeType)) {
      result.skipped.push(`${label} (vídeo ou áudio: abra no LEX)`);
      continue;
    }
    say(`${m.course.name}: baixando ${i + 1} de ${total} · ${f.fileName}`);
    let data: Uint8Array;
    try {
      data = await download(f);
    } catch (e) {
      result.skipped.push(`${label} (não baixou: ${e instanceof Error ? e.message : String(e)})`);
      continue;
    }
    if (data.length > MAX_FILE_BYTES) {
      result.skipped.push(`${label} (maior que ${MAX_FILE_BYTES / 1024 / 1024} MB: abra no LEX)`);
      continue;
    }
    if (bytes + data.length > MAX_ZIP_BYTES) flush(false);
    entries.push({ name: unique([...f.path, f.fileName]), data, date: now() });
    bytes += data.length;
  }

  for (const d of m.documents) {
    const data = documentPage(d, m.course.name);
    entries.push({ name: unique([...d.path, `${d.title}.html`]), data, date: now() });
    bytes += data.length;
  }

  const enc = new TextEncoder();
  if (m.links.length) {
    const text = m.links.map((l) => `${[...l.path, l.title].join(' / ')}\n  ${l.url}`).join('\n\n');
    entries.push({ name: `${courseDir}/Links externos.txt`, data: enc.encode(`${text}\n`), date: now() });
  }
  const other = Object.entries(m.other).map(([k, n]) => `${k} ×${n}`).join(', ');
  const readme = [
    `Materiais de ${m.course.name}, baixados do LEX pelo EduMind em ${now().toLocaleString('pt-BR')}.`,
    `Arquivos: ${m.files.length - result.skipped.length} · Documentos (texto, em .html): ${m.documents.length} · Links externos: ${m.links.length}.`,
    other ? `Itens que não são arquivo (ficam no LEX): ${other}.` : '',
    result.skipped.length ? `\nFicaram de fora:\n- ${result.skipped.join('\n- ')}` : '',
    m.unreadable.length ? `\nO LEX não deixou abrir:\n- ${m.unreadable.join('\n- ')}` : '',
    '\nOs materiais são dos professores: use só para estudar.',
  ]
    .filter(Boolean)
    .join('\n');
  entries.push({ name: `${courseDir}/LEIA-ME.txt`, data: enc.encode(`${readme}\n`), date: now() });
  flush(true);
  return result;
}

/** Baixa um anexo pela API do LEX (o LEX redireciona para o servidor de arquivos do Blackboard, que libera a leitura). */
export function attachmentDownloader(base: string, courseId: string, doFetch: typeof fetch = (...a) => fetch(...a)) {
  return async (f: MaterialFile): Promise<Uint8Array> => {
    const url = `${base}/learn/api/public/v1/courses/${encodeURIComponent(courseId)}/contents/${encodeURIComponent(f.contentId)}/attachments/${encodeURIComponent(f.attachmentId)}/download`;
    const res = await doFetch(url, { credentials: 'same-origin', signal: AbortSignal.timeout(5 * 60_000) });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  };
}
