import Database from 'better-sqlite3';
import { accessSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export type Db = Database.Database;

/**
 * Migrações em ordem: a posição (1, 2, …) é o `user_version` depois de aplicada. Só se ACRESCENTA no fim, o número do
 * arquivo é a posição, e arquivo que já chegou na main não muda de nome, conteúdo nem lugar (test/migrations.test.ts confere
 * o que dá para conferir sem o histórico).
 */
export const MIGRATIONS: readonly string[] = ['schema.sql', '002-change-events.sql', '003-grades.sql', '004-lex-sessions.sql', '005-google.sql', '006-materials.sql', '007-study-profile.sql', '008-plan-adjustments.sql', '009-proposals.sql', '010-lex-ownership.sql', '011-metas-vinculo.sql', '012-privacidade.sql', '013-ia-materiais.sql', '014-rate-limit.sql', '015-trilha.sql', '016-tipo-do-trabalho.sql'];

/**
 * Aplica as migrações pendentes, cada uma na sua transação. Idempotente.
 * As chaves estrangeiras ficam DESLIGADAS durante a migração: mudar um CHECK no SQLite exige refazer a tabela, e o
 * `drop table` da tabela velha apagaria em cascata as linhas filhas. No fim de cada migração, `foreign_key_check` tem de
 * voltar vazio, ou ela é desfeita. `files` existe para os testes (caminho relativo = esta pasta).
 */
export function migrate(db: Db, files: readonly string[] = MIGRATIONS): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  if (current >= files.length) return;
  const foreignKeys = db.pragma('foreign_keys', { simple: true }) as number;
  db.pragma('foreign_keys = OFF'); // dentro de uma transação este pragma não faz nada: tem de vir antes
  try {
    for (let v = current; v < files.length; v++) {
      const sql = readFileSync(new URL(files[v]!, import.meta.url), 'utf8');
      db.transaction(() => {
        db.exec(sql);
        const broken = db.pragma('foreign_key_check') as unknown[];
        if (broken.length) throw new Error(`A migração ${files[v]} deixou ${broken.length} referência(s) quebrada(s); nada foi gravado.`);
        db.pragma(`user_version = ${v + 1}`);
      })();
    }
  } finally {
    db.pragma(`foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);
  }
}

/**
 * Antes de migrar um banco em arquivo que já tem dados, grava uma cópia ao lado: `<arquivo>.antes-da-v<N>` (N = primeira
 * migração pendente). Se a cópia já existe (o app caiu na migração e subiu de novo), fica a primeira, a de antes de tudo.
 */
function backupBeforeMigrating(db: Db, path: string): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  if (current === 0 || current >= MIGRATIONS.length) return;
  const copy = `${path}.antes-da-v${current + 1}`;
  if (!existsSync(copy)) db.prepare('vacuum into ?').run(copy);
}

/** Cópias `.antes-da-v*` que ficam ao lado do banco (ADR 0002): as 2 mais recentes. */
export const KEEP_DB_BACKUPS = 2;

/**
 * Apaga as cópias de antes de migrar além das `KEEP_DB_BACKUPS` mais recentes (a mais recente é a de maior N). Roda depois
 * de migrar, então a cópia desta subida já existe. Devolve os nomes apagados.
 */
export function pruneBackups(path: string, keep = KEEP_DB_BACKUPS): string[] {
  const dir = dirname(resolve(path));
  const prefix = `${basename(path)}.antes-da-v`;
  const copies = readdirSync(dir)
    .map((name) => ({ name, n: name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)) ? Number(name.slice(prefix.length)) : NaN }))
    .filter((c) => !Number.isNaN(c.n))
    .sort((a, b) => b.n - a.n);
  const old = copies.slice(keep).map((c) => c.name);
  for (const name of old) rmSync(join(dir, name), { force: true });
  return old;
}

/** Abre (criando a pasta, se preciso) e migra o banco. `:memory:` serve para testes. */
export function openDb(path: string): Db {
  const inMemory = path === ':memory:';
  if (!inMemory) {
    const dir = dirname(resolve(path));
    mkdirSync(dir, { recursive: true });
    try {
      accessSync(dir, constants.W_OK);
    } catch {
      // Sem isto o SQLite só diz "unable to open database file".
      throw new Error(
        `Sem permissão para gravar o banco em ${dir}. O volume foi montado com outro dono: dê permissão ao usuário do app ` +
          '(no Railway, defina a variável RAILWAY_RUN_UID=0; veja docs/deploy.md).',
      );
    }
  }
  const db = new Database(path);
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  if (!inMemory) {
    db.pragma('journal_mode = WAL');
    backupBeforeMigrating(db, path);
  }
  migrate(db);
  if (!inMemory) pruneBackups(path);
  return db;
}

// Atalhos de consulta. Parâmetros devem ser string | number | null (sem boolean/undefined).
export const one = <T>(db: Db, sql: string, ...params: unknown[]): T | undefined =>
  db.prepare(sql).get(...params) as T | undefined;
export const all = <T>(db: Db, sql: string, ...params: unknown[]): T[] =>
  db.prepare(sql).all(...params) as T[];
export const run = (db: Db, sql: string, ...params: unknown[]) => db.prepare(sql).run(...params);
export const insert = (db: Db, sql: string, ...params: unknown[]): number =>
  Number(run(db, sql, ...params).lastInsertRowid);
