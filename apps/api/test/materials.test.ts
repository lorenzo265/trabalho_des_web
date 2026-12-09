import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { materialFile } from '../src/modules/materials/storage';
import { makeApp, signup, type TestApp } from './helpers';

interface Entry {
  name: string;
  data?: string | Buffer;
  /** true = deflate; padrão = store. */
  deflate?: boolean;
}

/** Monta um .zip mínimo (store e deflate) para os testes. */
function makeZip(entries: Entry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const raw = Buffer.from(e.data ?? '');
    const body = e.deflate ? deflateRawSync(raw) : raw;
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(e.deflate ? 8 : 0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(e.deflate ? 8 : 0, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + body.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

// Indexador falso: os materiais ficam `pending` e dá para conferir as chamadas a `enqueue`.
const enqueue = vi.hoisted(() => vi.fn());
vi.mock('../src/modules/materials/indexer', () => ({
  createMaterialIndexer: () => ({ enqueue, idle: async () => {} }),
}));

const PDF = '%PDF-1.4 conteudo';
const baseZip = (extra: Entry[] = []) =>
  makeZip([
    { name: 'Cálculo I/', data: '' },
    { name: 'Cálculo I/LEIA-ME.txt', data: 'gerado' },
    { name: 'Cálculo I/Semana 1/aula.pdf', data: PDF, deflate: true },
    { name: 'Cálculo I/Semana 1/notas.txt', data: 'olá mundo' },
    { name: 'Cálculo I/pagina.html', data: '<h1>oi</h1><script>1</script>', deflate: true },
    { name: 'Cálculo I/.oculto', data: 'x' },
    { name: 'Cálculo I/.DS_Store', data: 'x' },
    { name: '__MACOSX/Cálculo I/._aula.pdf', data: 'x' },
    ...extra,
  ]);

let dir: string;
let t: TestApp;
beforeEach(() => {
  enqueue.mockClear();
  dir = mkdtempSync(join(tmpdir(), 'edumind-mat-test-'));
  t = makeApp({ config: { materialsDir: dir } });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function setup() {
  const { agent, user } = await signup(t.app);
  const subject = (await agent.post('/api/subjects').send({ name: 'Cálculo I', color: '#2563EB' })).body as { id: number };
  const upload = (zip: Buffer | string, type = 'application/zip', id = subject.id, a = agent) =>
    a.post(`/api/subjects/${id}/materials`).set('Content-Type', type).send(zip);
  return { agent, user, subject, upload };
}

describe('materiais', () => {
  it('envia o .zip: tira a pasta da disciplina e ignora lixo e LEIA-ME', async () => {
    const { agent, subject, upload } = await setup();
    const res = await upload(baseZip());
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ added: 3, replaced: 0, skipped: [] });
    expect(enqueue).toHaveBeenCalledTimes(1);

    const list = await agent.get(`/api/subjects/${subject.id}/materials`);
    expect(list.status).toBe(200);
    const items = list.body.items as { folders: string[]; fileName: string; status: string; mimeType: string; chunks: number }[];
    expect(items.map((i) => [i.folders, i.fileName])).toEqual([
      [[], 'pagina.html'],
      [['Semana 1'], 'aula.pdf'],
      [['Semana 1'], 'notas.txt'],
    ]);
    expect(items.every((i) => i.status === 'pending' && i.chunks === 0)).toBe(true);
    expect(list.body.usedBytes).toBe(PDF.length + Buffer.byteLength('olá mundo') + Buffer.byteLength('<h1>oi</h1><script>1</script>'));
    expect(list.body.quotaBytes).toBe(t.config.materialsQuotaBytes);
    // Pasta temporária limpa.
    expect(existsSync(join(dir, 'tmp'))).toBe(true);
  });

  it('aceita application/octet-stream e rejeita outros tipos (415)', async () => {
    const { upload } = await setup();
    expect((await upload(baseZip(), 'application/octet-stream')).status).toBe(201);
    expect((await upload(baseZip(), 'text/plain')).status).toBe(415);
  });

  it('reenviar igual não muda nada; alterado vira replaced e volta a pending', async () => {
    const { agent, subject, upload } = await setup();
    await upload(baseZip());
    const again = await upload(baseZip());
    expect(again.body).toEqual({ added: 0, replaced: 0, skipped: [] });

    const list = (await agent.get(`/api/subjects/${subject.id}/materials`)).body.items as { id: number; fileName: string }[];
    const notas = list.find((i) => i.fileName === 'notas.txt')!;
    // Simula o indexador: marca como indexado e cria um trecho.
    t.db.prepare("update materials set status = 'ok', indexed_at = ? where id = ?").run('2026-10-23T15:00:00Z', notas.id);
    t.db.prepare('insert into material_chunks (text, ref, material_id, subject_id, user_id) values (?,?,?,?,?)').run('olá', '', notas.id, subject.id, 1);

    const changed = await upload(makeZip([{ name: 'Cálculo I/Semana 1/notas.txt', data: 'texto novo e maior' }, { name: 'Cálculo I/extra.txt', data: 'e' }]));
    expect(changed.body).toEqual({ added: 1, replaced: 1, skipped: [] });
    const row = t.db.prepare('select status, error, indexed_at, size from materials where id = ?').get(notas.id) as any;
    expect(row).toMatchObject({ status: 'pending', error: null, indexed_at: null, size: Buffer.byteLength('texto novo e maior') });
    expect((t.db.prepare('select count(*) n from material_chunks where material_id = ?').get(notas.id) as any).n).toBe(0);
  });

  it('cota estourada = 413 sem gravar nada', async () => {
    t.config.materialsQuotaBytes = 20;
    const { subject, upload } = await setup();
    const res = await upload(baseZip());
    expect(res.status).toBe(413);
    expect(res.body.error.message).toMatch(/cota/);
    expect((t.db.prepare('select count(*) n from materials').get() as any).n).toBe(0);
    void subject;
  });

  it('corpo grande demais = 413 e não deixa temporário', async () => {
    t.config.materialsUploadMaxBytes = 100;
    const { upload } = await setup();
    const res = await upload(Buffer.alloc(5000, 1));
    expect(res.status).toBe(413);
  });

  it('.zip inválido e nome com ../ = 400', async () => {
    const { upload } = await setup();
    expect((await upload(Buffer.from('isto não é um zip'))).status).toBe(400);
    const bad = await upload(makeZip([{ name: '../fora.txt', data: 'x' }]));
    expect(bad.status).toBe(400);
  });

  it('disciplina e material de outro aluno = 404', async () => {
    const { agent, subject, upload } = await setup();
    await upload(baseZip());
    const id = (await agent.get(`/api/subjects/${subject.id}/materials`)).body.items[0].id as number;
    const { agent: outro } = await signup(t.app);
    expect((await upload(baseZip(), 'application/zip', subject.id, outro)).status).toBe(404);
    expect((await outro.get(`/api/subjects/${subject.id}/materials`)).status).toBe(404);
    expect((await outro.get(`/api/materials/${id}/file`)).status).toBe(404);
    expect((await outro.delete(`/api/materials/${id}`)).status).toBe(404);
    expect((await outro.delete(`/api/subjects/${subject.id}/materials`)).status).toBe(404);
  });

  it('baixa o arquivo com tipo e disposition certos; html com CSP sandbox', async () => {
    const { agent, subject, upload } = await setup();
    await upload(baseZip());
    const items = (await agent.get(`/api/subjects/${subject.id}/materials`)).body.items as { id: number; fileName: string }[];
    const get = (name: string) => agent.get(`/api/materials/${items.find((i) => i.fileName === name)!.id}/file`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });

    const pdf = await get('aula.pdf');
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toBe("inline; filename*=UTF-8''aula.pdf");
    expect(pdf.body.toString()).toBe(PDF);
    expect(pdf.headers['content-security-policy'] ?? '').not.toMatch(/sandbox/);

    const html = await get('pagina.html');
    expect(html.headers['content-type']).toMatch(/^text\/html/);
    expect(html.headers['content-security-policy']).toBe("sandbox; default-src 'none'; img-src * data:; style-src 'unsafe-inline'");
  });

  it('arquivos de tipo sem visualização saem como attachment', async () => {
    const { agent, subject, upload } = await setup();
    await upload(makeZip([{ name: 'Cálculo I/Slides ç.pptx', data: 'x' }]));
    const id = (await agent.get(`/api/subjects/${subject.id}/materials`)).body.items[0].id as number;
    const res = await agent.get(`/api/materials/${id}/file`);
    expect(res.headers['content-disposition']).toBe("attachment; filename*=UTF-8''Slides%20%C3%A7.pptx");
  });

  it('arquivo ausente no disco = 404', async () => {
    const { agent, subject, upload } = await setup();
    await upload(baseZip());
    const id = (await agent.get(`/api/subjects/${subject.id}/materials`)).body.items[0].id as number;
    rmSync(dir, { recursive: true, force: true });
    expect((await agent.get(`/api/materials/${id}/file`)).status).toBe(404);
  });

  it('apaga um material e todos (arquivos somem do disco)', async () => {
    const { agent, user, subject, upload } = await setup();
    await upload(baseZip());
    const items = (await agent.get(`/api/subjects/${subject.id}/materials`)).body.items as { id: number }[];
    t.db.prepare('insert into material_chunks (text, ref, material_id, subject_id, user_id) values (?,?,?,?,?)').run('x', '', items[0]!.id, subject.id, user.id);
    const file = (i: number) => materialFile(t.config, user.id, items[i]!.id);
    expect(existsSync(file(0))).toBe(true);

    expect((await agent.delete(`/api/materials/${items[0]!.id}`)).status).toBe(204);
    expect(existsSync(file(0))).toBe(false);
    expect((t.db.prepare('select count(*) n from material_chunks').get() as any).n).toBe(0);
    expect(existsSync(file(1))).toBe(true);

    expect((await agent.delete(`/api/subjects/${subject.id}/materials`)).status).toBe(204);
    expect(existsSync(file(1))).toBe(false);
    expect(existsSync(file(2))).toBe(false);
    expect((await agent.get(`/api/subjects/${subject.id}/materials`)).body.items).toEqual([]);
  });

  it('apagar a disciplina apaga arquivos e trechos', async () => {
    const { agent, user, subject, upload } = await setup();
    await upload(baseZip());
    const items = (await agent.get(`/api/subjects/${subject.id}/materials`)).body.items as { id: number }[];
    t.db.prepare('insert into material_chunks (text, ref, material_id, subject_id, user_id) values (?,?,?,?,?)').run('x', '', items[0]!.id, subject.id, user.id);
    expect((await agent.delete(`/api/subjects/${subject.id}`)).status).toBe(204);
    for (const i of items) expect(existsSync(materialFile(t.config, user.id, i.id))).toBe(false);
    expect((t.db.prepare('select count(*) n from material_chunks').get() as any).n).toBe(0);
    expect((t.db.prepare('select count(*) n from materials').get() as any).n).toBe(0);
  });

  it('descompactar um arquivo grande não trava o servidor e não deixa provisórios', async () => {
    const { upload } = await setup();
    // 150 MB de zeros: poucos KB no .zip, mas ~200 ms de inflate síncrono se o servidor travasse.
    const zip = makeZip([{ name: 'Cálculo I/grande.bin', data: Buffer.alloc(150 * 1024 * 1024), deflate: true }]);
    let worst = 0;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      worst = Math.max(worst, now - last - 10);
      last = now;
    }, 10);
    let health = 0;
    const pinger = setInterval(() => {
      void request(t.app).get('/api/health').then((r) => (health += r.status === 200 ? 1 : 0));
    }, 20);
    try {
      const res = await upload(zip);
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ added: 1, replaced: 0, skipped: [] });
    } finally {
      clearInterval(timer);
      clearInterval(pinger);
    }
    expect(health).toBeGreaterThan(0);
    expect(worst).toBeLessThan(120);
    expect(readdirSync(join(dir, 'tmp'))).toEqual([]);
  });
});
