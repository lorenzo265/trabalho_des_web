import { existsSync } from 'node:fs';
import type { ApiConfig } from '../../config';
import { insert, one, run, type Db } from '../../db/db';
import type { MaterialRow } from '../../db/rows';
import { chunkParts } from './extract';
import { createExtractRunner, type ExtractFn } from './extract-runner';
import { materialFile } from './storage';

/**
 * Fila de extração de texto dos materiais (em segundo plano). `enqueue()` acorda a fila; ela processa todos os
 * materiais com status `pending` (de qualquer aluno), um por vez, e grava os trechos em `material_chunks`.
 * `idle()` resolve quando a fila esvazia (testes esperam por ela).
 */
export interface MaterialIndexer {
  enqueue(): void;
  idle(): Promise<void>;
}

type Outcome = { status: 'ok'; chunks: { ref: string; text: string }[] } | { status: 'skipped' | 'failed'; error: string };

const DEFAULT_EXTRACT_TIMEOUT_MS = 60_000;

export function createMaterialIndexer(deps: {
  db: Db;
  config: ApiConfig;
  now: () => string;
  /** Limite de tempo da extração de um material (padrão: `config.materialsExtractTimeoutMs`, 60 s). */
  extractTimeoutMs?: number;
  /** Troca o worker por uma função no próprio processo (testes). */
  extract?: ExtractFn;
}): MaterialIndexer {
  const { db, config, now } = deps;
  const runner = createExtractRunner({
    timeoutMs: deps.extractTimeoutMs ?? config.materialsExtractTimeoutMs ?? DEFAULT_EXTRACT_TIMEOUT_MS,
    extract: deps.extract,
  });
  let scheduled = false;
  let running: Promise<void> | null = null;

  async function analisar(m: MaterialRow): Promise<Outcome> {
    try {
      const path = materialFile(config, m.user_id, m.id);
      if (!existsSync(path)) return { status: 'failed', error: 'arquivo não encontrado' };
      const res = await runner.run(path, m.mime_type, m.file_name);
      if (res.kind === 'skipped') return { status: 'skipped', error: res.reason };
      const chunks = chunkParts(res.parts);
      return chunks.length ? { status: 'ok', chunks } : { status: 'skipped', error: 'sem texto' };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { status: 'failed', error: msg.replace(/\s+/g, ' ').slice(0, 200) || 'falha ao ler o arquivo' };
    }
  }

  function gravar(m: MaterialRow, out: Outcome): void {
    db.transaction(() => {
      // Pode ter sido apagado ou trocado (novo envio) enquanto lia: só grava se continua pendente.
      const atual = one<{ id: number }>(db, `select id from materials where id = ? and status = 'pending'`, m.id);
      if (!atual) return;
      run(db, 'delete from material_chunks where material_id = ?', m.id);
      if (out.status === 'ok') {
        for (const c of out.chunks)
          insert(
            db,
            'insert into material_chunks (text, ref, material_id, subject_id, user_id) values (?, ?, ?, ?, ?)',
            c.text,
            c.ref,
            m.id,
            m.subject_id,
            m.user_id,
          );
        run(db, `update materials set status = 'ok', error = null, indexed_at = ? where id = ?`, now(), m.id);
      } else {
        run(db, 'update materials set status = ?, error = ?, indexed_at = ? where id = ?', out.status, out.error, now(), m.id);
      }
    })();
  }

  async function processar(): Promise<void> {
    let ultimo = 0;
    for (;;) {
      let m: MaterialRow | undefined;
      try {
        m = one<MaterialRow>(db, `select * from materials where status = 'pending' and id > ? order by id limit 1`, ultimo);
      } catch (e) {
        console.warn('[materiais] falha ao consultar a fila:', e);
        return;
      }
      if (!m) return;
      ultimo = m.id;
      try {
        gravar(m, await analisar(m));
      } catch (e) {
        console.warn(`[materiais] falha ao indexar o material ${m.id}:`, e);
        try {
          run(db, `update materials set status = 'failed', error = ?, indexed_at = ? where id = ? and status = 'pending'`, 'erro ao indexar', now(), m.id);
        } catch {
          /* banco fechado: nada a fazer */
        }
      }
      await new Promise<void>((r) => setImmediate(r)); // libera o event loop entre materiais
    }
  }

  function iniciar(): void {
    if (running) return;
    running = processar()
      .catch((e) => console.warn('[materiais] fila interrompida:', e))
      .finally(() => {
        running = null;
        void runner.close().catch(() => {}); // fila vazia: o worker não fica ocupando memória
        // Algo entrou na fila depois da última consulta: recomeça.
        try {
          if (one(db, `select 1 as x from materials where status = 'pending' limit 1`)) enqueue();
        } catch {
          /* banco fechado */
        }
      });
  }

  function enqueue(): void {
    if (scheduled || running) return;
    scheduled = true;
    setImmediate(() => {
      scheduled = false;
      iniciar();
    });
  }

  async function idle(): Promise<void> {
    for (;;) {
      if (running) await running;
      else if (scheduled) await new Promise<void>((r) => setImmediate(r));
      else return;
    }
  }

  enqueue(); // retoma o que ficou pendente antes de um reinício
  return { enqueue, idle };
}

