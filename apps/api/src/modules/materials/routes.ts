import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Router } from 'express';
import type { MaterialsResponse, MaterialsUpload } from '@edumind/contracts';
import type { Ctx } from '../../context';
import { all, insert, one, run } from '../../db/db';
import type { MaterialRow } from '../../db/rows';
import { HttpError, notFound } from '../../lib/errors';
import { intParam } from '../../lib/http';
import { toMaterial } from '../../lib/mappers';
import { requireAuth } from '../../middleware/auth';
import { requireSubject } from '../subjects/repo';
import { deleteChunks, materialFile, mimeFor, removeMaterialFiles } from './storage';
import { extractZipEntryToFile, fileSource, hashZipEntry, listZip, safeEntryName, ZipError } from './zip';

/** Maior arquivo aceito dentro do .zip (maior que isso vai para `skipped`). */
const ENTRY_MAX_BYTES = 200 * 1024 * 1024;
const IGNORED_NAMES = new Set(['.ds_store', 'thumbs.db']);
/** Tipos que o navegador pode mostrar na própria aba. */
const INLINE_MIME = /^(application\/pdf|image\/|text\/(plain|csv|markdown|html))/;

interface Incoming {
  folders: string[];
  fileName: string;
  entry: ReturnType<typeof listZip>[number];
}

/** Arquivos úteis do .zip, já sem a pasta da disciplina e sem o lixo de sistema. */
function pickEntries(zipEntries: ReturnType<typeof listZip>): Incoming[] {
  const files: { parts: string[]; entry: (typeof zipEntries)[number] }[] = [];
  for (const entry of zipEntries) {
    if (entry.isDirectory) continue;
    const name = safeEntryName(entry.name);
    if (name === null) throw new ZipError(`Nome de arquivo inválido no .zip: ${entry.name}`);
    const parts = name.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    const base = parts[parts.length - 1]!;
    if (parts[0] === '__MACOSX' || IGNORED_NAMES.has(base.toLowerCase()) || parts.some((p) => p.startsWith('.'))) continue;
    files.push({ parts, entry });
  }
  // O favorito põe tudo numa pasta com o nome da disciplina: tira essa pasta (o LEIA-ME.txt da raiz não conta).
  const isReadme = (p: string[]) => p.length === 1 && p[0]!.toLowerCase() === 'leia-me.txt';
  const real = files.filter((f) => !isReadme(f.parts));
  const first = real[0]?.parts[0];
  if (real.length > 0 && real.every((f) => f.parts.length >= 2 && f.parts[0] === first)) {
    for (const f of real) f.parts = f.parts.slice(1);
  }
  return files
    .filter((f) => !isReadme(f.parts))
    .map((f) => ({ folders: f.parts.slice(0, -1), fileName: f.parts[f.parts.length - 1]!, entry: f.entry }));
}

/** Plano de gravação de um arquivo do .zip. */
interface Plan {
  folders: string;
  fileName: string;
  entry: Incoming['entry'];
  size: number;
  sha: string;
  existing: MaterialRow | undefined;
}

export function materialRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db, config } = ctx;
  r.use('/subjects/:id/materials', requireAuth);
  r.use('/materials', requireAuth);

  const usedBytes = (userId: number) =>
    one<{ n: number }>(db, 'select coalesce(sum(size), 0) as n from materials where user_id = ?', userId)!.n;

  r.post('/subjects/:id/materials', async (req, res) => {
    const userId = req.auth!.user.id;
    const subject = requireSubject(db, userId, intParam(req));
    if (!req.is(['application/zip', 'application/x-zip-compressed', 'application/octet-stream'])) {
      throw new HttpError(415, 'unsupported_media_type', 'Envie o arquivo .zip (Content-Type application/zip).');
    }
    const max = config.materialsUploadMaxBytes;
    const tooBig = () => new HttpError(413, 'payload_too_large', `O arquivo passa de ${Math.round(max / 1024 / 1024)} MB.`);
    if (Number(req.headers['content-length'] ?? 0) > max) throw tooBig();

    // 1) Corpo em arquivo temporário, por stream, cortando no limite.
    const tmpDir = join(config.materialsDir, 'tmp');
    mkdirSync(tmpDir, { recursive: true });
    const tmp = join(tmpDir, randomUUID());
    const written: string[] = []; // arquivos provisórios já gravados (para apagar se algo falhar)
    const staged: { from: string; to: string }[] = [];
    try {
      let total = 0;
      const limiter = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          total += chunk.length;
          if (total > max) cb(tooBig());
          else cb(null, chunk);
        },
      });
      await pipeline(req, limiter, createWriteStream(tmp));

      // 2) Lê o índice do .zip e calcula o sha256 de cada arquivo (sem manter o conteúdo na memória).
      const src = fileSource(tmp);
      const skipped: string[] = [];
      const plans: Plan[] = [];
      try {
        let incoming: Incoming[];
        try {
          incoming = pickEntries(listZip(src));
        } catch (e) {
          if (e instanceof ZipError) throw new HttpError(400, 'zip_invalid', e.message || 'Arquivo .zip inválido.');
          throw e;
        }
        const existing = new Map(
          all<MaterialRow>(db, 'select * from materials where subject_id = ?', subject.id).map((m) => [`${m.folders}\u0000${m.file_name}`, m]),
        );
        const seen = new Map<string, Plan>();
        for (const f of incoming) {
          const label = [...f.folders, f.fileName].join('/');
          if (f.entry.size > ENTRY_MAX_BYTES) {
            skipped.push(`${label} (maior que ${ENTRY_MAX_BYTES / 1024 / 1024} MB)`);
            continue;
          }
          let hashed: { size: number; sha256: string };
          try {
            hashed = await hashZipEntry(tmp, f.entry, ENTRY_MAX_BYTES);
          } catch (e) {
            skipped.push(`${label} (${e instanceof Error && e.message ? 'não foi possível ler' : 'ilegível'})`);
            continue;
          }
          const folders = JSON.stringify(f.folders);
          const key = `${folders}\u0000${f.fileName}`;
          seen.set(key, {
            folders,
            fileName: f.fileName,
            entry: f.entry,
            size: hashed.size,
            sha: hashed.sha256,
            existing: existing.get(key),
          });
        }
        plans.push(...seen.values());

        // 3) Só o que muda: igual (mesmo sha) não conta.
        const changes = plans.filter((p) => !p.existing || p.existing.sha256 !== p.sha);
        const replacedBytes = changes.reduce((s, p) => s + (p.existing?.size ?? 0), 0);
        const newBytes = changes.reduce((s, p) => s + p.size, 0);
        if (usedBytes(userId) - replacedBytes + newBytes > config.materialsQuotaBytes) {
          throw new HttpError(
            413,
            'quota_exceeded',
            `Os materiais passariam da sua cota de ${Math.round(config.materialsQuotaBytes / 1024 / 1024)} MB.`,
          );
        }

        // 4) Descompacta (com await, sem travar a API) só o que muda, em arquivos provisórios dentro de `tmp/`.
        const parts = new Map<Plan, string>();
        for (const p of changes) {
          const part = join(tmpDir, `${randomUUID()}.part`);
          written.push(part);
          await extractZipEntryToFile(tmp, p.entry, part, ENTRY_MAX_BYTES);
          parts.set(p, part);
        }

        // 5) Só o banco na transação; os arquivos já prontos são renomeados para o definitivo depois de confirmar.
        const result: MaterialsUpload = { added: 0, replaced: 0, skipped };
        const now = ctx.now();
        db.transaction(() => {
          for (const p of changes) {
            let id: number;
            if (p.existing) {
              id = p.existing.id;
              run(
                db,
                `update materials set mime_type = ?, size = ?, sha256 = ?, status = 'pending', error = null, indexed_at = null where id = ?`,
                mimeFor(p.fileName), p.size, p.sha, id,
              );
              deleteChunks(db, [id]);
              result.replaced++;
            } else {
              id = insert(
                db,
                `insert into materials (user_id, subject_id, folders, file_name, mime_type, size, sha256, status, created_at)
                 values (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
                userId, subject.id, p.folders, p.fileName, mimeFor(p.fileName), p.size, p.sha, now,
              );
              result.added++;
            }
            const final = materialFile(config, userId, id);
            mkdirSync(dirname(final), { recursive: true });
            staged.push({ from: parts.get(p)!, to: final });
          }
        })();
        for (const s of staged) renameSync(s.from, s.to);
        staged.length = 0;
        written.length = 0;
        ctx.materials.enqueue();
        res.status(201).json(result);
      } finally {
        src.close();
      }
    } catch (e) {
      for (const f of written) rmSync(f, { force: true });
      throw e;
    } finally {
      rmSync(tmp, { force: true });
    }
  });

  r.get('/subjects/:id/materials', (req, res) => {
    const userId = req.auth!.user.id;
    const subject = requireSubject(db, userId, intParam(req));
    const rows = all<MaterialRow & { chunks: number }>(
      db,
      `select m.*, (select count(*) from material_chunks c where c.material_id = m.id) as chunks
       from materials m where m.subject_id = ? and m.user_id = ?`,
      subject.id, userId,
    );
    const items = rows.map((m) => toMaterial(m, m.chunks));
    const byName = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
    items.sort((a, b) => byName.compare(a.folders.join('/'), b.folders.join('/')) || byName.compare(a.fileName, b.fileName));
    const body: MaterialsResponse = { items, usedBytes: usedBytes(userId), quotaBytes: config.materialsQuotaBytes };
    res.json(body);
  });

  r.get('/materials/:id/file', (req, res) => {
    const userId = req.auth!.user.id;
    const m = one<MaterialRow>(db, 'select * from materials where id = ? and user_id = ?', intParam(req), userId);
    if (!m) throw notFound('Material');
    const path = materialFile(config, userId, m.id);
    if (!existsSync(path)) throw notFound('Arquivo');
    const inline = INLINE_MIME.test(m.mime_type);
    const encoded = encodeURIComponent(m.file_name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    res.setHeader('Content-Type', m.mime_type.startsWith('text/') ? `${m.mime_type}; charset=utf-8` : m.mime_type);
    res.setHeader('Content-Length', String(statSync(path).size));
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encoded}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // HTML é conteúdo de terceiros: sem scripts, sem origem própria, sem rede (só imagens).
    if (m.mime_type === 'text/html' || m.mime_type === 'image/svg+xml') {
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; img-src * data:; style-src 'unsafe-inline'");
    } else if (m.mime_type === 'application/pdf') {
      // O leitor de PDF do navegador não abre com `default-src 'none'`; o PDF não roda nada na origem do app.
      res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    }
    createReadStream(path).on('error', () => res.destroy()).pipe(res);
  });

  const removeMany = (userId: number, rows: { id: number }[]) => {
    const ids = rows.map((x) => x.id);
    db.transaction(() => {
      deleteChunks(db, ids);
      for (const id of ids) run(db, 'delete from materials where id = ?', id);
    })();
    removeMaterialFiles(config, userId, ids);
  };

  r.delete('/materials/:id', (req, res) => {
    const userId = req.auth!.user.id;
    const m = one<{ id: number }>(db, 'select id from materials where id = ? and user_id = ?', intParam(req), userId);
    if (!m) throw notFound('Material');
    removeMany(userId, [m]);
    res.status(204).end();
  });

  r.delete('/subjects/:id/materials', (req, res) => {
    const userId = req.auth!.user.id;
    const subject = requireSubject(db, userId, intParam(req));
    removeMany(userId, all<{ id: number }>(db, 'select id from materials where subject_id = ? and user_id = ?', subject.id, userId));
    res.status(204).end();
  });

  return r;
}
