import { describe, expect, it, vi } from 'vitest';
import { crc32 } from './zip';
import { attachmentDownloader, lexGetter, listCourseMaterials, packCourse, type CourseMaterials } from './lex-materials';

const BASE = 'https://lex.exemplo.edu.br';
const C = '_10_1';
const NOW = new Date('2026-12-04T12:00:00Z');

/** LEX de mentira: só as rotas de conteúdo e anexos (formato real visto no diagnóstico de 04/12). */
function fakeLex(extra: Record<string, { status?: number; body?: unknown }> = {}) {
  const routes: Record<string, { status?: number; body?: unknown }> = {
    [`/learn/api/public/v1/courses/${C}/contents`]: {
      body: {
        results: [
          { id: '_les1', title: 'Semana 1', hasChildren: true, contentHandler: { id: 'resource/x-bb-lesson' } },
          { id: '_f1', title: 'Plano de ensino', contentHandler: { id: 'resource/x-bb-file' } },
          { id: '_link', title: 'Documentação do React', contentHandler: { id: 'resource/x-bb-externallink', url: 'https://react.dev' } },
          { id: '_t1', title: 'Prova 1', contentHandler: { id: 'resource/x-bb-asmt-test-link' } },
          { id: '_hidden', title: 'Rascunho', availability: { available: 'No' }, contentHandler: { id: 'resource/x-bb-file' } },
          { id: '_locked', title: 'Semana 9', hasChildren: true, contentHandler: { id: 'resource/x-bb-folder' } },
        ],
      },
    },
    [`/learn/api/public/v1/courses/${C}/contents/_les1/children`]: {
      body: {
        results: [
          { id: '_d1', title: 'Leitura da semana', body: '<p>Leiam o capítulo 2.</p>', contentHandler: { id: 'resource/x-bb-document' } },
          { id: '_f2', title: 'Slides', contentHandler: { id: 'resource/x-bb-file' } },
          { id: '_vid', title: 'Gravação', contentHandler: { id: 'resource/x-bb-file' } },
        ],
      },
    },
    [`/learn/api/public/v1/courses/${C}/contents/_locked/children`]: { status: 403 },
    [`/learn/api/public/v1/courses/${C}/contents/_f1/attachments`]: { body: { results: [{ id: '_a1', fileName: 'plano.pdf', mimeType: 'application/pdf' }] } },
    [`/learn/api/public/v1/courses/${C}/contents/_f2/attachments`]: { body: { results: [{ id: '_a2', fileName: 'aula1.pdf', mimeType: 'application/pdf' }] } },
    [`/learn/api/public/v1/courses/${C}/contents/_vid/attachments`]: { body: { results: [{ id: '_a3', fileName: 'aula.mp4', mimeType: 'video/mp4' }] } },
    [`/learn/api/public/v1/courses/${C}/contents/_d1/attachments`]: { body: { results: [] } },
    ...extra,
  };
  const calls: string[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    const r = routes[url.pathname] ?? { status: 404 };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status ?? 200 });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe('materiais do LEX (favorito)', () => {
  it('percorre aulas e pastas e separa arquivos, documentos com texto, links e o que não é arquivo', async () => {
    const { fn, calls } = fakeLex();
    const m = await listCourseMaterials(lexGetter(BASE, fn), { externalId: C, name: 'DISPOSITIVOS MÓVEIS' });
    expect(m.files.map((f) => [f.path.join('/'), f.fileName, f.mimeType])).toEqual([
      ['', 'plano.pdf', 'application/pdf'],
      ['Semana 1', 'aula1.pdf', 'application/pdf'],
      ['Semana 1', 'aula.mp4', 'video/mp4'],
    ]);
    expect(m.documents).toEqual([{ path: ['Semana 1'], title: 'Leitura da semana', html: '<p>Leiam o capítulo 2.</p>' }]);
    expect(m.links).toEqual([{ path: [], title: 'Documentação do React', url: 'https://react.dev' }]);
    expect(m.other).toEqual({ 'asmt-test-link': 1 });
    expect(m.unreadable).toEqual(['Semana 9']);
    expect(calls.some((c) => c.includes('_hidden'))).toBe(false); // item oculto nem é consultado
    expect(calls.every((c) => c.startsWith('/learn/api/public/v1/courses/'))).toBe(true);
  });

  it('sem sessão no LEX: erro de login (o favorito pede para entrar)', async () => {
    const { fn } = fakeLex({ [`/learn/api/public/v1/courses/${C}/contents`]: { status: 401 } });
    await expect(listCourseMaterials(lexGetter(BASE, fn), { externalId: C, name: 'X' })).rejects.toMatchObject({ code: 'invalid_credentials' });
  });

  it('monta o .zip da disciplina: pastas do LEX, documentos em .html sem scripts, links, LEIA-ME; vídeo fica de fora', async () => {
    const m: CourseMaterials = {
      course: { externalId: C, name: 'DISPOSITIVOS MÓVEIS' },
      files: [
        { path: [], contentId: '_f1', attachmentId: '_a1', fileName: 'plano.pdf', mimeType: 'application/pdf' },
        { path: ['Semana 1'], contentId: '_f2', attachmentId: '_a2', fileName: 'aula1.pdf', mimeType: 'application/pdf' },
        { path: ['Semana 1'], contentId: '_f3', attachmentId: '_a4', fileName: 'aula1.pdf', mimeType: 'application/pdf' },
        { path: ['Semana 1'], contentId: '_vid', attachmentId: '_a3', fileName: 'aula.mp4', mimeType: 'video/mp4' },
        { path: ['Semana 2'], contentId: '_bad', attachmentId: '_x', fileName: 'quebrado.pdf', mimeType: 'application/pdf' },
      ],
      documents: [{ path: ['Semana 1'], title: 'Leitura: capítulo 2', html: '<p>Leiam</p><script>alert(1)</script>' }],
      links: [{ path: [], title: 'React', url: 'https://react.dev' }],
      other: { 'asmt-test-link': 2 },
      unreadable: ['Semana 9'],
    };
    const download = vi.fn(async (f: { contentId: string }) => {
      if (f.contentId === '_bad') throw new Error('status 404');
      return new TextEncoder().encode(`%PDF ${f.contentId}`);
    });
    const saved: { name: string; size: number; parts: Uint8Array[] }[] = [];
    const say = vi.fn();
    const r = await packCourse(m, download, (parts, name) => saved.push({ name, size: parts.reduce((n, p) => n + p.length, 0), parts }), say, () => NOW);

    expect(download).toHaveBeenCalledTimes(4); // o vídeo nem é baixado
    expect(saved.map((s) => s.name)).toEqual(['DISPOSITIVOS MOVEIS.zip']); // nome do arquivo baixado sem acento
    const zip = new Uint8Array(saved[0]!.size);
    let o = 0;
    for (const p of saved[0]!.parts) {
      zip.set(p, o);
      o += p.length;
    }
    const text = new TextDecoder().decode(zip);
    for (const name of [
      'DISPOSITIVOS MÓVEIS/plano.pdf',
      'DISPOSITIVOS MÓVEIS/Semana 1/aula1.pdf',
      'DISPOSITIVOS MÓVEIS/Semana 1/aula1 (2).pdf',
      'DISPOSITIVOS MÓVEIS/Semana 1/Leitura capítulo 2.html',
      'DISPOSITIVOS MÓVEIS/Links externos.txt',
      'DISPOSITIVOS MÓVEIS/LEIA-ME.txt',
    ]) {
      expect(text).toContain(name);
    }
    expect(text).not.toContain('Semana 1/aula.mp4'); // o vídeo só aparece citado no LEIA-ME
    expect(text).toContain('Arquivos: 3 ·');
    expect(text).toContain("default-src 'none'"); // a página do documento não roda scripts
    expect(r.zips).toEqual([{ fileName: 'DISPOSITIVOS MOVEIS.zip', bytes: expect.any(Number), files: 6 }]);
    expect(r.skipped).toEqual(['Semana 1 / aula.mp4 (vídeo ou áudio: abra no LEX)', 'Semana 2 / quebrado.pdf (não baixou: status 404)']);
    expect(text).toMatch(/Ficaram de fora:\n- Semana 1 \/ aula\.mp4/);
    expect(text).toContain('O LEX não deixou abrir:\n- Semana 9');
    expect(say).toHaveBeenCalledWith('DISPOSITIVOS MÓVEIS: baixando 1 de 5 · plano.pdf');
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('baixa o anexo pela API do LEX, com o endereço completo (a página tem <base href> para o CDN)', async () => {
    const fn = vi.fn(async () => new Response('%PDF-1.7', { status: 200 })) as unknown as typeof fetch;
    const data = await attachmentDownloader(BASE, C, fn)({ path: [], contentId: '_f1', attachmentId: '_a1', fileName: 'x.pdf', mimeType: null });
    expect(new TextDecoder().decode(data)).toBe('%PDF-1.7');
    const [url, init] = (fn as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!;
    expect(url).toBe(`${BASE}/learn/api/public/v1/courses/${C}/contents/_f1/attachments/_a1/download`);
    expect(init).toMatchObject({ credentials: 'same-origin' });
    const failing = vi.fn(async () => new Response('', { status: 403 })) as unknown as typeof fetch;
    await expect(attachmentDownloader(BASE, C, failing)({ path: [], contentId: 'a', attachmentId: 'b', fileName: 'x', mimeType: null })).rejects.toThrow('status 403');
  });
});
