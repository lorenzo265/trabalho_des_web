import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configProblems, loadConfig, type ApiConfig } from '../src/config';
import { insert, one, openDb, run, type Db } from '../src/db/db';
import type { MaterialRow } from '../src/db/rows';
import { chunkParts, extractText } from '../src/modules/materials/extract';
import { createMaterialIndexer } from '../src/modules/materials/indexer';
import { buildMatchQuery, searchMaterials } from '../src/modules/materials/search';
import { materialFile } from '../src/modules/materials/storage';

/** .zip mínimo (deflate) só com o que o leitor do servidor precisa. */
function makeZip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name);
    const raw = Buffer.from(content, 'utf8');
    const data = deflateRawSync(raw);
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, data);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}

/** PDF de uma página, escrito à mão (xref com os deslocamentos reais). */
function makePdf(texto: string): Buffer {
  const stream = `BT /F1 12 Tf 72 700 Td (${texto}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offs) pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

const pptx = (slides: string[]) =>
  makeZip(
    Object.fromEntries(
      slides.map((t, i) => [`ppt/slides/slide${i + 1}.xml`, `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`]),
    ),
  );
const docx = (paras: string[]) =>
  makeZip({ 'word/document.xml': `<w:document><w:body>${paras.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('')}</w:body></w:document>` });

let dir: string;
let n = 0;
function arquivo(conteudo: Buffer | string): string {
  const p = join(dir, `f${n++}`);
  writeFileSync(p, conteudo);
  return p;
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'edumind-idx-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('extractText', () => {
  it('PDF: uma parte por página com ref "p. N"', async () => {
    const r = await extractText(arquivo(makePdf('Heranca em orientacao a objetos')), 'application/pdf', 'a.pdf');
    expect(r).toEqual({ kind: 'text', parts: [{ ref: 'p. 1', text: 'Heranca em orientacao a objetos' }] });
  });

  it('PDF corrompido lança erro', async () => {
    await expect(extractText(arquivo('isto não é um pdf'), 'application/pdf', 'x.pdf')).rejects.toThrow();
  });

  it('PPTX: slides em ordem numérica, com entidades decodificadas', async () => {
    const slides = Array.from({ length: 10 }, (_, i) => `Texto ${i + 1}`);
    slides[0] = 'Tom &amp; Jerry';
    const r = await extractText(arquivo(pptx(slides)), 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'a.pptx');
    expect(r.kind).toBe('text');
    if (r.kind !== 'text') return;
    expect(r.parts.map((p) => p.ref)).toEqual(Array.from({ length: 10 }, (_, i) => `slide ${i + 1}`));
    expect(r.parts[0]!.text).toBe('Tom & Jerry');
    expect(r.parts[9]!.text).toBe('Texto 10');
  });

  it('DOCX: parágrafos separados e ref vazia', async () => {
    const r = await extractText(arquivo(docx(['Primeiro', 'Segundo'])), 'application/octet-stream', 'a.docx');
    expect(r).toEqual({ kind: 'text', parts: [{ ref: '', text: 'Primeiro\nSegundo' }] });
  });

  it('HTML: sem script, style nem tags; entidades decodificadas', async () => {
    const html = '<style>p{}</style><script>var segredo=1;</script><p>Ol&aacute; &amp; &lt;b&gt; &#39;x&#39;&nbsp;fim</p>';
    const r = await extractText(arquivo(html), 'text/html', 'a.html');
    expect(r.kind).toBe('text');
    if (r.kind !== 'text') return;
    expect(r.parts[0]!.text).not.toContain('segredo');
    expect(r.parts[0]!.text).not.toContain('p{}');
    expect(r.parts[0]!.text).toContain("& <b> 'x' fim");
  });

  it('TXT e MD', async () => {
    expect(await extractText(arquivo('linha 1\n\n  linha   2'), 'text/plain', 'a.txt')).toEqual({
      kind: 'text',
      parts: [{ ref: '', text: 'linha 1 linha 2' }],
    });
    expect((await extractText(arquivo('# Título'), 'text/markdown', 'a.md')).kind).toBe('text');
  });

  it('imagem, vídeo e vazio viram skipped', async () => {
    expect(await extractText(arquivo('x'), 'image/png', 'a.png')).toEqual({ kind: 'skipped', reason: 'sem texto (imagem)' });
    expect((await extractText(arquivo('x'), 'video/mp4', 'a.mp4')).kind).toBe('skipped');
    expect((await extractText(arquivo('   \n '), 'text/plain', 'v.txt')).kind).toBe('skipped');
  });
});

describe('chunkParts', () => {
  it('corta em ~900 sem partir palavras e mantém a ref', () => {
    const texto = Array.from({ length: 600 }, (_, i) => `palavra${i}`).join(' ');
    const chunks = chunkParts([{ ref: 'p. 2', text: texto }]);
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) {
      expect(c.ref).toBe('p. 2');
      expect(c.text.length).toBeLessThanOrEqual(900);
    }
    expect(chunks.map((c) => c.text).join(' ')).toBe(texto);
  });

  it('limita a 2000 trechos', () => {
    const parts = Array.from({ length: 2500 }, (_, i) => ({ ref: `p. ${i}`, text: 'texto' }));
    expect(chunkParts(parts)).toHaveLength(2000);
  });
});

describe('indexer e busca', () => {
  let db: Db;
  const config = { materialsDir: '' } as ApiConfig;
  const now = () => '2026-01-01T00:00:00.000Z';
  let u1: number, u2: number, s1: number, s2: number, s3: number;

  function material(userId: number, subjectId: number, fileName: string, mime: string, conteudo: Buffer | string | null, folders: string[] = []) {
    const id = insert(
      db,
      `insert into materials (user_id, subject_id, folders, file_name, mime_type, size, sha256, created_at) values (?,?,?,?,?,?,?,?)`,
      userId, subjectId, JSON.stringify(folders), fileName, mime, 1, 'x', now(),
    );
    if (conteudo !== null) {
      mkdirSync(join(config.materialsDir, String(userId)), { recursive: true });
      writeFileSync(materialFile(config, userId, id), conteudo);
    }
    return id;
  }
  const status = (id: number) => one<MaterialRow>(db, 'select * from materials where id = ?', id)!;

  beforeAll(async () => {
    db = openDb(':memory:');
    config.materialsDir = join(dir, 'materiais');
    const user = (e: string) => insert(db, `insert into users (email, name, password_hash, created_at) values (?,?,?,?)`, e, e, 'h', now());
    u1 = user('a@x.com');
    u2 = user('b@x.com');
    const subj = (u: number, nome: string) => insert(db, `insert into subjects (user_id, name, color, created_at) values (?,?,?,?)`, u, nome, '#112233', now());
    s1 = subj(u1, 'POO');
    s2 = subj(u1, 'Banco de Dados');
    s3 = subj(u2, 'POO');
  });

  it('marca status, grava trechos e idle() espera', async () => {
    const idx = createMaterialIndexer({ db, config, now });
    const pdf = material(u1, s1, 'aula.pdf', 'application/pdf', makePdf('A heranca permite reutilizar codigo'), ['Semana 1']);
    const ruim = material(u1, s1, 'ruim.pdf', 'application/pdf', 'lixo');
    const img = material(u1, s1, 'foto.png', 'image/png', 'png');
    const sumido = material(u1, s1, 'sumiu.txt', 'text/plain', null);
    const txt = material(u1, s1, 'notas.txt', 'text/plain', 'Polimorfismo e herança em Java. '.repeat(120));
    material(u1, s2, 'sql.txt', 'text/plain', 'A heranca de tabelas existe em alguns bancos');
    material(u2, s3, 'outro.txt', 'text/plain', 'heranca do outro aluno');
    idx.enqueue();
    await idx.idle();
    expect(status(pdf).status).toBe('ok');
    expect(status(pdf).indexed_at).toBe(now());
    expect(status(ruim).status).toBe('failed');
    expect(status(ruim).error).toBeTruthy();
    expect(status(img)).toMatchObject({ status: 'skipped', error: 'sem texto (imagem)' });
    expect(status(sumido).status).toBe('failed');
    expect(status(txt).status).toBe('ok');
    expect(one<{ n: number }>(db, 'select count(*) n from material_chunks where material_id = ?', txt)!.n).toBeGreaterThan(2);
    expect(one<{ ref: string }>(db, 'select ref from material_chunks where material_id = ?', pdf)!.ref).toBe('p. 1');
    await createMaterialIndexer({ db, config, now }).idle(); // sem nada pendente resolve
  });

  it('busca sem acento, devolve ref, nome e pastas', () => {
    const hits = searchMaterials(db, { userId: u1, subjectId: s1, query: 'Me explica a heranca de código' });
    const pdf = hits.find((h) => h.fileName === 'aula.pdf')!;
    expect(pdf).toMatchObject({ ref: 'p. 1', folders: ['Semana 1'] });
    expect(pdf.text).toContain('heranca');
    expect(searchMaterials(db, { userId: u1, subjectId: s1, query: 'herança' }).length).toBeGreaterThan(0);
  });

  it('respeita aluno e disciplina', () => {
    const todas = searchMaterials(db, { userId: u1, subjectId: null, query: 'heranca', limit: 10 });
    expect(todas.map((h) => h.fileName)).toContain('sql.txt');
    expect(todas.map((h) => h.fileName)).not.toContain('outro.txt');
    const so2 = searchMaterials(db, { userId: u1, subjectId: s2, query: 'heranca', limit: 10 });
    expect(so2.map((h) => h.fileName)).toEqual(['sql.txt']);
  });

  it('ignora materiais não ok, limita 2 por material e o texto a 700', () => {
    const ruim = one<MaterialRow>(db, `select * from materials where file_name = 'ruim.pdf'`)!;
    db.prepare(`insert into material_chunks (text, ref, material_id, subject_id, user_id) values ('heranca fantasma', '', ?, ?, ?)`).run(ruim.id, s1, u1);
    const hits = searchMaterials(db, { userId: u1, subjectId: s1, query: 'heranca polimorfismo', limit: 10 });
    expect(hits.some((h) => h.fileName === 'ruim.pdf')).toBe(false);
    const porMaterial = new Map<number, number>();
    for (const h of hits) porMaterial.set(h.materialId, (porMaterial.get(h.materialId) ?? 0) + 1);
    expect(Math.max(...porMaterial.values())).toBeLessThanOrEqual(2);
    expect(hits.every((h) => h.text.length <= 700)).toBe(true);
    expect(searchMaterials(db, { userId: u1, subjectId: s1, query: 'heranca polimorfismo', limit: 1 })).toHaveLength(1);
  });

  it('operadores do FTS e aspas não quebram a consulta', () => {
    for (const q of ['heranca OR NEAR', 'heranca*', '"heranca', 'NEAR(a b) AND NOT x', '" OR ""', 'a:b - ^c', '']) {
      expect(() => searchMaterials(db, { userId: u1, subjectId: null, query: q })).not.toThrow();
    }
    expect(searchMaterials(db, { userId: u1, subjectId: null, query: 'de da o que' })).toEqual([]);
    expect(buildMatchQuery('Heranca "OR" NEAR* heranca')).toBe('"heranca" OR "near"');
    expect(searchMaterials(db, { userId: u1, subjectId: null, query: '"heranca" OR *' }).length).toBeGreaterThan(0);
  });

  it('não grava se o material foi apagado no meio', async () => {
    const id = material(u1, s1, 'efemero.txt', 'text/plain', 'conteudo efemero unico');
    const idx = createMaterialIndexer({ db, config, now });
    db.prepare('delete from materials where id = ?').run(id);
    await idx.idle();
    expect(one(db, 'select 1 x from material_chunks where material_id = ?', id)).toBeUndefined();
  });

  it('extração que passa do limite de tempo vira failed e a fila segue', async () => {
    const lento = material(u1, s1, 'lento.txt', 'text/plain', 'conteudo lento');
    const rapido = material(u1, s1, 'rapido.txt', 'text/plain', 'conteudo rapido');
    const idx = createMaterialIndexer({
      db,
      config,
      now,
      extractTimeoutMs: 50,
      extract: async (path, mime, nome) => {
        if (nome === 'lento.txt') await new Promise((r) => setTimeout(r, 2000));
        return extractText(path, mime, nome);
      },
    });
    idx.enqueue();
    await idx.idle();
    expect(status(lento)).toMatchObject({ status: 'failed', error: 'tempo esgotado ao extrair o texto' });
    expect(status(rapido).status).toBe('ok');
  });

  it('o worker é encerrado ao estourar o tempo (material failed)', async () => {
    const id = material(u1, s1, 'worker.pdf', 'application/pdf', makePdf('texto do worker'));
    // 1 ms: o worker nem chega a responder (a partida dele leva bem mais que isso).
    const idx = createMaterialIndexer({ db, config, now, extractTimeoutMs: 1 });
    idx.enqueue();
    await idx.idle();
    expect(status(id)).toMatchObject({ status: 'failed', error: 'tempo esgotado ao extrair o texto' });
    // Sem limite apertado, o mesmo material é lido pelo worker normalmente.
    run(db, `update materials set status = 'pending', error = null where id = ?`, id);
    const normal = createMaterialIndexer({ db, config, now });
    normal.enqueue();
    await normal.idle();
    expect(status(id).status).toBe('ok');
    expect(one<{ ref: string }>(db, 'select ref from material_chunks where material_id = ?', id)!.ref).toBe('p. 1');
  });
});

describe('MATERIALS_EXTRACT_TIMEOUT_S na configuração', () => {
  it('padrão 60 s; lê segundos do ambiente; valor que não é número positivo é problema de configuração', () => {
    expect(loadConfig({}).materialsExtractTimeoutMs).toBe(60_000);
    expect(loadConfig({ MATERIALS_EXTRACT_TIMEOUT_S: '5' }).materialsExtractTimeoutMs).toBe(5_000);
    expect(configProblems(loadConfig({ MATERIALS_EXTRACT_TIMEOUT_S: '5' }))).toEqual([]);
    for (const bad of ['abc', '0', '-3']) {
      expect(configProblems(loadConfig({ MATERIALS_EXTRACT_TIMEOUT_S: bad })).join(' ')).toMatch(/MATERIALS_EXTRACT_TIMEOUT_S/);
    }
  });
});
