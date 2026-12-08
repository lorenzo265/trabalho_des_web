import { chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, openDb } from '../src/db/db';

describe('abrir o banco', () => {
  // Como root o sistema ignora a permissão da pasta; a CI roda como usuário comum e cobre este caso.
  it.skipIf(process.getuid?.() === 0)('pasta sem permissão de escrita: erro claro com a dica do volume', () => {
    const dir = mkdtempSync(join(tmpdir(), 'edumind-db-'));
    chmodSync(dir, 0o555);
    try {
      expect(() => openDb(join(dir, 'edumind.db'))).toThrow(/Sem permissão para gravar o banco em .*RAILWAY_RUN_UID=0/);
    } finally {
      chmodSync(dir, 0o755);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('cria a pasta e migra o banco em arquivo', () => {
    const dir = mkdtempSync(join(tmpdir(), 'edumind-db-'));
    try {
      const db = openDb(join(dir, 'sub', 'edumind.db'));
      expect(db.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
