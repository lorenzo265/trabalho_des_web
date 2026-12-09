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

  it('depois de migrar, ficam só as 2 cópias mais recentes (as outras, de versões antigas, são apagadas)', () => {
    const path = join(tmpDir(), 'edumind.db');
    const old = new Database(path);
    migrate(old, MIGRATIONS.slice(0, -1));
    old.prepare("insert into users (email, name, password_hash, created_at) values ('a@b.c', 'A', 'x', '2026-01-01')").run();
    old.close();
    for (const v of [2, 3, 7, MIGRATIONS.length - 1]) writeFileSync(`${path}.antes-da-v${v}`, `copia ${v}`);
    writeFileSync(join(tmpDir(), 'outro.db.antes-da-v1'), 'de outro banco'); // não é deste banco: fica
    writeFileSync(`${path}.antes-da-vX`, 'nome estranho'); // sem número de versão: fica

    openDb(path).close();
    const kept = readdirSync(tmpDir()).filter((f) => f.startsWith('edumind.db.antes-da-v')).sort();
    expect(kept).toEqual([`edumind.db.antes-da-v${MIGRATIONS.length}`, `edumind.db.antes-da-v${MIGRATIONS.length - 1}`, 'edumind.db.antes-da-vX'].sort());
    expect(existsSync(join(tmpDir(), 'outro.db.antes-da-v1'))).toBe(true);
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
  it('migração 10: disciplinas do LEX ganham o nome oficial; manuais ficam sem; trabalho_pronto vira anotação no trabalho', () => {
    const db = new Database(':memory:');
    migrate(db, MIGRATIONS.slice(0, 9));
    db.exec(`insert into users (email, name, password_hash, created_at) values ('a@b.c', 'A', 'x', '2026-01-01'), ('d@e.f', 'D', 'x', '2026-01-01');
      insert into subjects (user_id, name, color, source, external_id, created_at) values
        (1, 'Redes', '#2563EB', 'scraper', 'lex-1', '2026-01-01'),
        (1, 'Cálculo', '#2563EB', 'manual', 'lex-2', '2026-01-01'),
        (1, 'Minha matéria', '#2563EB', 'manual', null, '2026-01-01'),
        (2, 'Física', '#2563EB', 'scraper', 'lex-9', '2026-01-01');
      insert into assignments (user_id, subject_id, external_id, title, due_date, status, updated_at) values
        (1, 1, 'a1', 'Pendente com ajuste', '2026-12-10', 'pendente', 'x'),
        (1, 1, 'a2', 'Já entregue', '2026-12-10', 'entregue', 'x'),
        (1, 1, 'a3', 'Sem ajuste', '2026-12-10', 'pendente', 'x'),
        (2, 4, 'b1', 'Do outro aluno', '2026-12-10', 'pendente', 'x');
      insert into plan_adjustments (user_id, payload, source, ends_on, created_at) values
        (1, '{"kind":"trabalho_pronto","assignmentId":1}', 'aluno', '2026-12-17', '2026-12-01T10:00:00.000Z'),
        (1, '{"kind":"trabalho_pronto","assignmentId":2}', 'aluno', '2026-12-17', '2026-12-01T10:00:00.000Z'),
        (1, '{"kind":"trabalho_pronto","assignmentId":4}', 'aluno', '2026-12-17', '2026-12-01T10:00:00.000Z'),
        (1, 'isto não é json', 'aluno', '2026-12-17', '2026-12-01T10:00:00.000Z'),
        (1, '{"kind":"foco","subjectId":1,"until":"2026-12-12"}', 'tutor', '2026-12-12', '2026-12-01T10:00:00.000Z');
      insert into proposals (user_id, kind, summary, payload, status, created_at, expires_at) values
        (1, 'plan_adjustment', 'Pronto', '{"adjustment":{"kind":"trabalho_pronto","assignmentId":1}}', 'pending', '2026-12-01T10:00:00.000Z', '2099-01-01T00:00:00.000Z'),
        (1, 'plan_adjustment', 'Foco', '{"adjustment":{"kind":"foco","subjectId":1,"until":"2026-12-12"}}', 'pending', '2026-12-01T10:00:00.000Z', '2099-01-01T00:00:00.000Z'),
        (1, 'plan_adjustment', 'Quebrada', 'não é json', 'pending', '2026-12-01T10:00:00.000Z', '2099-01-01T00:00:00.000Z'),
        (1, 'plan_adjustment', 'Já aplicada', '{"adjustment":{"kind":"trabalho_pronto","assignmentId":2}}', 'applied', '2026-12-01T10:00:00.000Z', '2099-01-01T00:00:00.000Z');`);
    migrate(db);

    expect(db.prepare('select name, official_name o, alias, source, hidden_at h, left_lex_at l from subjects order by id').all()).toEqual([
      { name: 'Redes', o: 'Redes', alias: null, source: 'scraper', h: null, l: null },
      { name: 'Cálculo', o: 'Cálculo', alias: null, source: 'scraper', h: null, l: null }, // vinculada por nome: deixava de ser "manual"
      { name: 'Minha matéria', o: null, alias: null, source: 'manual', h: null, l: null },
      { name: 'Física', o: 'Física', alias: null, source: 'scraper', h: null, l: null },
    ]);
    // Só o pendente do próprio aluno vira "entreguei fora do LEX", com a data em que o ajuste foi criado.
    expect(db.prepare('select external_id e, delivered_outside_at d, left_lex_at l from assignments order by id').all()).toEqual([
      { e: 'a1', d: '2026-12-01T10:00:00.000Z', l: null },
      { e: 'a2', d: null, l: null },
      { e: 'a3', d: null, l: null },
      { e: 'b1', d: null, l: null },
    ]);
    // Os ajustes viraram anotação e saíram da tabela; o que não é trabalho_pronto (e o JSON quebrado) fica.
    expect(db.prepare('select payload from plan_adjustments order by id').all()).toEqual([
      { payload: 'isto não é json' },
      { payload: '{"kind":"foco","subjectId":1,"until":"2026-12-12"}' },
    ]);
    expect(db.prepare('select summary, status from proposals order by id').all()).toEqual([
      { summary: 'Pronto', status: 'expired' },
      { summary: 'Foco', status: 'pending' },
      { summary: 'Quebrada', status: 'pending' },
      { summary: 'Já aplicada', status: 'applied' },
    ]);
    expect(db.prepare('select fetched_at f from sync_runs').all()).toEqual([]);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('migração 11: metas ganham tópico e trabalho nulos; apagar o tópico ou o trabalho solta o vínculo e mantém a meta', () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    migrate(db, MIGRATIONS.slice(0, 10));
    db.exec(`insert into users (email, name, password_hash, created_at) values ('a@b.c', 'A', 'x', '2026-01-01');
      insert into subjects (user_id, name, color, created_at) values (1, 'Física', '#2563EB', '2026-01-01');
      insert into topics (subject_id, title) values (1, 'Cinemática');
      insert into assignments (user_id, subject_id, external_id, title, due_date, updated_at) values (1, 1, 'e1', 'Lista 1', '2026-12-10', 'x');
      insert into daily_goals (user_id, subject_id, goal_date, description, done) values (1, 1, '2026-12-01', 'Meta antiga', 1);`);
    migrate(db);

    expect(version(db)).toBe(MIGRATIONS.length);
    expect(db.prepare('select description, done, topic_id t, assignment_id a from daily_goals').all()).toEqual([
      { description: 'Meta antiga', done: 1, t: null, a: null },
    ]);
    db.exec(`insert into daily_goals (user_id, subject_id, goal_date, description, topic_id, assignment_id) values (1, 1, '2026-12-02', 'Com vínculo', 1, 1);`);
    db.exec('delete from topics where id = 1; delete from assignments where id = 1;');
    expect(db.prepare('select description, topic_id t, assignment_id a from daily_goals order by id').all()).toEqual([
      { description: 'Meta antiga', t: null, a: null },
      { description: 'Com vínculo', t: null, a: null },
    ]);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });
});
