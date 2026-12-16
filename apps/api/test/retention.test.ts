import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY } from '../src/clock';
import { runRetention, startRetention } from '../src/modules/retention';
import { makeApp, signup, type TestApp } from './helpers';

let t: TestApp;
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'edumind-ret-'));
  t = makeApp({ config: { materialsDir: dir } });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Instante `days` dias antes do "agora" do teste. */
const ago = (days: number) => new Date(t.clock.now().getTime() - days * DAY).toISOString();
const dayAgo = (days: number) => ago(days).slice(0, 10);
const retain = () => runRetention(t.db, t.config, t.clock.now().toISOString());
const count = (table: string, where = '1') => (t.db.prepare(`select count(*) c from ${table} where ${where}`).get() as { c: number }).c;

async function aluno() {
  const { user } = await signup(t.app);
  const subject = Number(
    t.db.prepare("insert into subjects (user_id, name, color, created_at) values (?, 'Redes', '#2563EB', ?)").run(user.id, ago(1)).lastInsertRowid,
  );
  return { userId: user.id, subject };
}

describe('registro de acessos e sessões (90 dias)', () => {
  it('apaga o acesso e a sessão encerrada há mais de 90 dias; mantém o resto, inclusive a sessão aberta', async () => {
    const { userId } = await aluno();
    const log = t.db.prepare("insert into access_logs (user_id, user_name, user_email, method, device, ip, login_at) values (?, 'x', 'x@x', 'password', 'd', '1.1.1.1', ?)");
    log.run(userId, ago(91));
    log.run(userId, ago(89));
    const ses = t.db.prepare("insert into sessions (user_id, token_hash, device, created_at, last_seen_at, expires_at, revoked_at, revoke_reason) values (?, ?, 'd', ?, ?, ?, ?, ?)");
    ses.run(userId, 'old', ago(100), ago(100), ago(93), ago(91), 'manual');
    ses.run(userId, 'recent', ago(100), ago(100), ago(93), ago(89), 'manual');
    ses.run(userId, 'open', ago(1), ago(1), ago(-6), null, null);
    const logsBefore = count('access_logs');
    const sessionsBefore = count('sessions');

    const r = retain();
    expect(r).toMatchObject({ accessLogs: 1, sessions: 1 });
    expect(count('access_logs')).toBe(logsBefore - 1);
    expect(count('access_logs', `login_at = '${ago(89)}'`)).toBe(1);
    expect(count('sessions')).toBe(sessionsBefore - 1);
    expect(count('sessions', "token_hash in ('recent', 'open')")).toBe(2);
  });
});

describe('novidades do LEX (180 dias)', () => {
  it('apaga as com mais de 180 dias', async () => {
    const { userId, subject } = await aluno();
    const ev = t.db.prepare("insert into change_events (user_id, subject_id, kind, title, created_at) values (?, ?, 'assignment_new', ?, ?)");
    ev.run(userId, subject, 'velha', ago(181));
    ev.run(userId, subject, 'recente', ago(179));
    expect(retain().changeEvents).toBe(1);
    expect(t.db.prepare('select title from change_events').all()).toEqual([{ title: 'recente' }]);
  });
});

describe('trabalhos que saíram do LEX (30 dias, só sem nota e sem anotação)', () => {
  it('apaga o que passou do prazo sem nota nem anotação; mantém nota, peso informado, entregue fora, tipo informado, trilha, prazo em dia e o que ainda está no LEX', async () => {
    const { userId, subject } = await aluno();
    const add = (ext: string, over: Record<string, unknown> = {}) => {
      const row = { left_lex_at: ago(31), grade: null, weight_informed: 0, delivered_outside_at: null, kind_informed: null, ...over };
      t.db
        .prepare(
          `insert into assignments (user_id, subject_id, external_id, title, due_date, updated_at, left_lex_at, grade, weight_informed, delivered_outside_at, kind_informed)
           values (?, ?, ?, ?, '2026-10-01', ?, ?, ?, ?, ?, ?)`,
        )
        .run(userId, subject, ext, ext, ago(40), row.left_lex_at, row.grade, row.weight_informed, row.delivered_outside_at, row.kind_informed);
    };
    add('apagar');
    add('com-nota', { grade: 7.5 });
    add('com-nota-zero', { grade: 0 });
    add('com-peso', { weight_informed: 1 });
    add('entregue-fora', { delivered_outside_at: ago(35) });
    add('com-trilha');
    add('com-tipo', { kind_informed: 'prova' });
    add('recente', { left_lex_at: ago(29) });
    add('no-lex', { left_lex_at: null });

    // A trilha só nasce na primeira escrita do aluno (enunciado, etapa, conversa em modo trabalho): ter linha é ter anotação.
    const trilha = t.db.prepare("select id from assignments where external_id = 'com-trilha'").get() as { id: number };
    t.db
      .prepare('insert into work_tracks (user_id, assignment_id, brief, created_at, updated_at) values (?, ?, ?, ?, ?)')
      .run(userId, trilha.id, 'enunciado colado', ago(36), ago(36));

    expect(retain().assignments).toBe(1);
    expect((t.db.prepare('select external_id from assignments order by id').all() as any[]).map((r) => r.external_id)).toEqual([
      'com-nota', 'com-nota-zero', 'com-peso', 'entregue-fora', 'com-trilha', 'com-tipo', 'recente', 'no-lex',
    ]);
    expect(t.db.prepare('select count(*) as n from work_tracks').get()).toEqual({ n: 1 });
  });
});

describe('propostas (30 dias)', () => {
  it('apaga as já resolvidas há mais de 30 dias e as pendentes que venceram há mais de 30 dias; mantém as recentes e as pendentes em dia', async () => {
    const { userId } = await aluno();
    const add = t.db.prepare("insert into proposals (user_id, kind, summary, payload, status, created_at, expires_at, decided_at) values (?, 'study_actions', ?, '{}', ?, ?, ?, ?)");
    add.run(userId, 'aplicada-velha', 'applied', ago(40), ago(39), ago(39));
    add.run(userId, 'recusada-velha', 'rejected', ago(40), ago(39), ago(35));
    add.run(userId, 'vencida-velha', 'expired', ago(40), ago(39), ago(39));
    add.run(userId, 'pendente-esquecida', 'pending', ago(40), ago(39), null);
    add.run(userId, 'aplicada-recente', 'applied', ago(10), ago(9), ago(9));
    add.run(userId, 'pendente-em-dia', 'pending', ago(0), ago(-1), null);
    expect(retain().proposals).toBe(4);
    expect((t.db.prepare('select summary from proposals order by id').all() as any[]).map((r) => r.summary)).toEqual(['aplicada-recente', 'pendente-em-dia']);
  });
});

describe('ajustes do plano (30 dias depois de vencer)', () => {
  it('apaga os vencidos há mais de 30 dias; mantém os recentes e os que ainda valem', async () => {
    const { userId } = await aluno();
    const add = t.db.prepare("insert into plan_adjustments (user_id, payload, ends_on, created_at) values (?, ?, ?, ?)");
    add.run(userId, 'velho', dayAgo(31), ago(60));
    add.run(userId, 'vencido-ha-pouco', dayAgo(29), ago(60));
    add.run(userId, 'vale', dayAgo(-5), ago(1));
    expect(retain().planAdjustments).toBe(1);
    expect((t.db.prepare('select payload from plan_adjustments order by id').all() as any[]).map((r) => r.payload)).toEqual(['vencido-ha-pouco', 'vale']);
  });
});

describe('órfãos de exclusões antigas', () => {
  it('apaga trechos sem material e pastas de usuário que não existe; mantém o que é de quem existe', async () => {
    const { userId, subject } = await aluno();
    const mat = Number(
      t.db
        .prepare("insert into materials (user_id, subject_id, file_name, mime_type, size, sha256, created_at) values (?, ?, 'a.txt', 'text/plain', 1, 'x', ?)")
        .run(userId, subject, ago(1)).lastInsertRowid,
    );
    const chunk = t.db.prepare('insert into material_chunks (text, ref, material_id, subject_id, user_id) values (?, ?, ?, ?, ?)');
    chunk.run('do material', '', mat, subject, userId);
    chunk.run('sem material', '', 9999, subject, 8888);
    mkdirSync(join(dir, String(userId)));
    writeFileSync(join(dir, String(userId), String(mat)), 'x');
    mkdirSync(join(dir, '8888'));
    writeFileSync(join(dir, '8888', '1'), 'x');
    mkdirSync(join(dir, 'lixo-manual')); // nome que não é de aluno: nunca é mexido
    writeFileSync(join(dir, 'solto.txt'), 'x');

    const r = retain();
    expect(r).toMatchObject({ orphanChunks: 1, orphanFolders: 1 });
    expect(t.db.prepare('select text from material_chunks').all()).toEqual([{ text: 'do material' }]);
    expect(existsSync(join(dir, '8888'))).toBe(false);
    expect(existsSync(join(dir, String(userId), String(mat)))).toBe(true);
    expect(existsSync(join(dir, 'lixo-manual'))).toBe(true);
    expect(existsSync(join(dir, 'solto.txt'))).toBe(true);
  });

  it('banco sem nenhum usuário (provável volume trocado) não apaga pasta nenhuma', () => {
    mkdirSync(join(dir, '5'));
    writeFileSync(join(dir, '5', '1'), 'x');
    expect(retain().orphanFolders).toBe(0);
    expect(existsSync(join(dir, '5', '1'))).toBe(true);
  });

  it('sem a pasta de materiais, não falha', () => {
    rmSync(dir, { recursive: true, force: true });
    expect(() => retain()).not.toThrow();
  });
});

describe('rotina', () => {
  it('apaga as batidas dos limitadores com mais de 24 h; mantém as recentes', async () => {
    const at = (ms: number) => t.db.prepare('insert into rate_limit_hits (key, at) values (?, ?)').run('login:k', t.clock.now().getTime() - ms);
    at(DAY + 1000);
    at(DAY - 1000);
    expect(retain().rateLimitHits).toBe(1);
    expect(count('rate_limit_hits')).toBe(1);
  });

  it('devolve zeros quando não há o que apagar, e rodar de novo não muda nada', async () => {
    await aluno();
    expect(retain()).toEqual({ accessLogs: 0, sessions: 0, changeEvents: 0, assignments: 0, proposals: 0, planAdjustments: 0, orphanChunks: 0, rateLimitHits: 0, orphanFolders: 0 });
  });

  it('startRetention roda na partida e a cada 24 h, sem segurar o processo', async () => {
    const { userId, subject } = await aluno();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      t.db.prepare("insert into change_events (user_id, subject_id, kind, title, created_at) values (?, ?, 'assignment_new', 'velha', ?)").run(userId, subject, ago(200));
      const timer = startRetention(t.db, t.config, t.clock.now);
      expect(count('change_events')).toBe(0); // rodou na partida
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/retenção.*1 novidade/));
      expect(timer.hasRef()).toBe(false);

      t.db.prepare("insert into change_events (user_id, subject_id, kind, title, created_at) values (?, ?, 'assignment_new', 'velha2', ?)").run(userId, subject, ago(200));
      t.clock.advance(DAY);
      vi.advanceTimersByTime(DAY);
      expect(count('change_events')).toBe(0);
      clearInterval(timer);
    } finally {
      log.mockRestore();
      vi.useRealTimers();
    }
  });
});
