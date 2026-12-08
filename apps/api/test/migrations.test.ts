import Database from 'better-sqlite3';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { MIGRATIONS, migrate, openDb, type Db } from '../src/db/db';

const dbDir = fileURLToPath(new URL('../src/db/', import.meta.url));
const version = (db: Db) => db.pragma('user_version', { simple: true }) as number;
const count = (db: Db, table: string) => (db.prepare(`select count(*) n from ${table}`).get() as { n: number }).n;

let tmp: string | null = null;
const tmpDir = () => (tmp ??= mkdtempSync(join(tmpdir(), 'edumind-mig-')));
/** Escreve uma migração extra numa pasta temporária e devolve o caminho que `migrate` aceita. */
const extra = (name: string, sql: string) => {
  const file = join(tmpDir(), name);
  writeFileSync(file, sql);
  return pathToFileURL(file).href;
};
afterEach(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
  tmp = null;
});

describe('lista de migrações (protege contra merge de duas branches com migração nova)', () => {
  it('cada .sql da pasta está na lista uma vez, e cada item da lista existe', () => {
    const files = readdirSync(dbDir).filter((f) => f.endsWith('.sql')).sort();
    expect(new Set(MIGRATIONS).size).toBe(MIGRATIONS.length);
    expect([...MIGRATIONS].sort()).toEqual(files);
  });

  it('o número no nome do arquivo é a posição na lista (dois 008 ou ordem trocada falham aqui)', () => {
    expect(MIGRATIONS[0]).toBe('schema.sql');
    MIGRATIONS.slice(1).forEach((file, i) => {
      expect(file, `posição ${i + 2}`).toMatch(new RegExp(`^${String(i + 2).padStart(3, '0')}-[a-z0-9-]+\\.sql$`));
    });
  });

  it('banco novo termina na última versão, e migrar de novo não faz nada', () => {
    const db = openDb(':memory:');
    expect(version(db)).toBe(MIGRATIONS.length);
    migrate(db);
    expect(version(db)).toBe(MIGRATIONS.length);
  });
});

describe('migrar sem perder dados', () => {
  const withData = () => {
    const db = openDb(':memory:');
    db.exec(`insert into users (email, name, password_hash, created_at) values ('a@b.c', 'A', 'x', '2026-01-01');
      insert into subjects (user_id, name, color, created_at) values (1, 'Física', '#2563EB', '2026-01-01');
      insert into topics (subject_id, title) values (1, 'Cinemática');
      insert into assignments (user_id, subject_id, external_id, title, due_date, updated_at) values (1, 1, 'e1', 'Lista 1', '2026-12-10', 'x');`);
    return db;
  };

  it('refazer uma tabela (único jeito de mudar um CHECK no SQLite) não apaga as linhas filhas em cascata', () => {
    const db = withData();
    const rebuild = extra(
      'rebuild-subjects.sql',
      `create table subjects_new (
         id integer primary key autoincrement, user_id integer not null references users(id) on delete cascade,
         name text not null collate nocase, professor text, room text, color text not null,
         source text not null default 'manual' check (source in ('manual','scraper','lex')),
         external_id text, created_at text not null, target_average real not null default 7, unique (user_id, name));
       insert into subjects_new select id, user_id, name, professor, room, color, source, external_id, created_at, target_average from subjects;
       drop table subjects;
       alter table subjects_new rename to subjects;`,
    );
    migrate(db, [...MIGRATIONS, rebuild]);
    expect(version(db)).toBe(MIGRATIONS.length + 1);
    expect([count(db, 'subjects'), count(db, 'topics'), count(db, 'assignments')]).toEqual([1, 1, 1]);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1); // volta a ligar
  });

  it('migração que deixa referência quebrada é desfeita inteira e o banco fica na versão anterior', () => {
    const db = withData();
    const bad = extra('orphan.sql', `insert into topics (subject_id, title) values (999, 'órfão');`);
    expect(() => migrate(db, [...MIGRATIONS, bad])).toThrow(/orphan\.sql deixou 1 referência/);
    expect(version(db)).toBe(MIGRATIONS.length);
    expect(count(db, 'topics')).toBe(1);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
  });

  it('banco em arquivo com migração pendente ganha uma cópia antes; banco novo ou em dia, não', () => {
    const path = join(tmpDir(), 'edumind.db');
    const old = new Database(path);
    migrate(old, MIGRATIONS.slice(0, -1)); // produção uma versão atrás
    old.prepare("insert into users (email, name, password_hash, created_at) values ('a@b.c', 'A', 'x', '2026-01-01')").run();
    old.close();

    openDb(path).close();
    const copy = `${path}.antes-da-v${MIGRATIONS.length}`;
    expect(existsSync(copy)).toBe(true);
    const saved = new Database(copy, { readonly: true });
    expect([version(saved), count(saved, 'users')]).toEqual([MIGRATIONS.length - 1, 1]);
    saved.close();

    openDb(path).close(); // em dia: nenhuma cópia nova
    openDb(join(tmpDir(), 'novo.db')).close(); // banco novo: nada a guardar
    expect(readdirSync(tmpDir()).filter((f) => f.includes('.antes-da-v'))).toEqual([`edumind.db.antes-da-v${MIGRATIONS.length}`]);
  });

  it('migração 8: trabalhos que já tinham peso diferente de 1 contam como "peso informado"; os demais não', () => {
    const db = new Database(':memory:');
    migrate(db, MIGRATIONS.slice(0, 7));
    db.exec(`insert into users (email, name, password_hash, created_at) values ('a@b.c', 'A', 'x', '2026-01-01');
      insert into subjects (user_id, name, color, created_at) values (1, 'Física', '#2563EB', '2026-01-01');
      insert into assignments (user_id, subject_id, external_id, title, due_date, updated_at, weight) values
        (1, 1, 'e1', 'Lista 1', '2026-12-10', 'x', 1), (1, 1, 'e2', 'Lista 2', '2026-12-11', 'x', 2.5);`);
    migrate(db);
    expect(db.prepare('select title, weight_informed w from assignments order by id').all()).toEqual([
      { title: 'Lista 1', w: 0 },
      { title: 'Lista 2', w: 1 },
    ]);
    expect(count(db, 'plan_adjustments')).toBe(0);
  });
});
