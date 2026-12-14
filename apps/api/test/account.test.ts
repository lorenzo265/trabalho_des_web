import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HOUR } from '../src/clock';
import { materialFile } from '../src/modules/materials/storage';
import { GoogleError, type GoogleClient, type GoogleProfile } from '../src/modules/auth/google';
import { adminAgent, device, makeApp, signup, type TestApp } from './helpers';

let t: TestApp;
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'edumind-conta-'));
  t = makeApp({ config: { materialsDir: dir } });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const count = (sql: string, ...p: unknown[]) => (t.db.prepare(sql).get(...p) as { c: number }).c;

/** Dá a um aluno: disciplina, tópico, meta, sessão de estudo, trabalho, conversa e um material com arquivo e texto indexado. */
function populate(userId: number) {
  const now = t.clock.now().toISOString();
  const subject = Number(
    t.db
      .prepare("insert into subjects (user_id, name, color, created_at, alias, official_name) values (?, ?, '#2563EB', ?, 'Redes', 'Redes de Computadores II')")
      .run(userId, `Disciplina ${userId}`, now).lastInsertRowid,
  );
  t.db.prepare("insert into topics (subject_id, title) values (?, 'Camada de transporte')").run(subject);
  t.db.prepare("insert into daily_goals (user_id, subject_id, goal_date, description) values (?, ?, '2026-10-23', 'Ler capítulo 3')").run(userId, subject);
  t.db.prepare("insert into study_sessions (user_id, subject_id, started_at, day, minutes) values (?, ?, ?, '2026-10-23', 30)").run(userId, subject, now);
  t.db.prepare("insert into assignments (user_id, subject_id, external_id, title, due_date, updated_at) values (?, ?, 'a1', ?, '2026-11-01', ?)").run(userId, subject, `Trabalho de ${userId}`, now);
  const assignment = (t.db.prepare('select id from assignments where user_id = ?').get(userId) as { id: number }).id;
  const track = Number(t.db.prepare("insert into work_tracks (user_id, assignment_id, brief, created_at, updated_at) values (?, ?, ?, ?, ?)").run(userId, assignment, `Enunciado de ${userId}`, now, now).lastInsertRowid);
  t.db.prepare("insert into work_track_stages (track_id, stage, status, at) values (?, 1, 'feita', ?)").run(track, now);
  t.db.prepare("insert into work_track_events (track_id, kind, level, at) values (?, 'dica', 0, ?)").run(track, now);
  const thread = Number(t.db.prepare("insert into chat_threads (user_id, title, created_at, updated_at) values (?, 'Dúvida', ?, ?)").run(userId, now, now).lastInsertRowid);
  t.db.prepare("insert into chat_messages (thread_id, role, content, created_at) values (?, 'user', ?, ?)").run(thread, `Pergunta de ${userId}`, now);
  const material = Number(
    t.db
      .prepare("insert into materials (user_id, subject_id, file_name, mime_type, size, sha256, status, created_at) values (?, ?, 'aula.txt', 'text/plain', 5, 'abc', 'ok', ?)")
      .run(userId, subject, now).lastInsertRowid,
  );
  t.db.prepare('insert into material_chunks (text, ref, material_id, subject_id, user_id) values (?, ?, ?, ?, ?)').run('texto da aula', '', material, subject, userId);
  const file = materialFile(t.config, userId, material);
  mkdirSync(join(dir, String(userId)), { recursive: true });
  writeFileSync(file, 'texto');
  t.db.prepare("insert into plan_adjustments (user_id, payload, ends_on, created_at) values (?, '{\"kind\":\"foco\"}', '2026-12-01', ?)").run(userId, now);
  t.db.prepare("insert into study_profiles (user_id, answers, created_at, updated_at) values (?, '{}', ?, ?)").run(userId, now, now);
  t.db.prepare("insert into lex_sessions (user_id, payload, connected_at) values (?, 'CIFRADO-SEGREDO', ?)").run(userId, now);
  return { subject, material, file };
}

describe('DELETE /me', () => {
  it('sem login = 401', async () => {
    expect((await request(t.app).delete('/api/me').send({ password: 'x' })).status).toBe(401);
  });

  it('senha errada ou ausente recusa (403) e não apaga nada', async () => {
    const { agent, user } = await signup(t.app);
    const { file } = populate(user.id);
    for (const body of [{ password: 'senha-errada-9' }, {}, { email: 'aluno@teste.com' }]) {
      const res = await agent.delete('/api/me').send(body);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('wrong_confirmation');
    }
    expect((await agent.get('/api/me')).status).toBe(200);
    expect(existsSync(file)).toBe(true);
    expect(count('select count(*) c from users where id = ?', user.id)).toBe(1);
  });

  it('senha certa apaga a conta, os dados, o texto indexado e a pasta de arquivos', async () => {
    const { agent, user, body } = await signup(t.app, { name: 'Ana Paula', email: 'ana@x.com' });
    const other = await signup(t.app);
    const mine = populate(user.id);
    const theirs = populate(other.user.id);
    t.clock.advance(HOUR);

    const res = await agent.delete('/api/me').send({ password: body.password });
    expect(res.status).toBe(204);
    expect(String(res.headers['set-cookie'])).toMatch(/edumind_session=;/); // cookie apagado

    expect((await agent.get('/api/me')).status).toBe(401);
    expect((await request(t.app).post('/api/auth/login').send({ email: 'ana@x.com', password: body.password })).status).toBe(401);
    for (const table of ['subjects', 'daily_goals', 'study_sessions', 'assignments', 'chat_threads', 'work_tracks', 'materials', 'plan_adjustments', 'study_profiles', 'lex_sessions', 'sessions']) {
      expect(count(`select count(*) c from ${table} where user_id = ?`, user.id), table).toBe(0);
    }
    expect(count('select count(*) c from topics where subject_id = ?', mine.subject)).toBe(0);
    expect(count('select count(*) c from chat_messages where content = ?', `Pergunta de ${user.id}`)).toBe(0);
    expect(count('select count(*) c from material_chunks where user_id = ?', user.id)).toBe(0);
    expect(count('select count(*) c from work_track_stages')).toBe(1); // só as da trilha do outro aluno ficam
    expect(count('select count(*) c from work_track_events')).toBe(1);
    expect(existsSync(join(dir, String(user.id)))).toBe(false);
    expect(existsSync(mine.file)).toBe(false);

    // o outro aluno não foi tocado
    expect(count('select count(*) c from material_chunks where user_id = ?', other.user.id)).toBe(1);
    expect(existsSync(theirs.file)).toBe(true);
    expect(count('select count(*) c from subjects where user_id = ?', other.user.id)).toBe(1);
  });

  it('o registro de acessos fica anonimizado: sem nome, e-mail nem IP, com o logout gravado', async () => {
    const { agent, user, body } = await signup(t.app, { name: 'Ana Paula', email: 'ana@x.com' });
    t.db.prepare("update access_logs set ip = '203.0.113.9' where user_id = ?").run(user.id);
    t.clock.advance(HOUR);
    await agent.delete('/api/me').send({ password: body.password });
    const log = t.db.prepare('select * from access_logs').get() as any;
    expect(log).toMatchObject({
      user_id: null, user_name: 'Conta apagada', user_email: '', ip: null,
      logout_reason: 'manual', logout_at: '2026-10-23T16:00:00.000Z',
    });
    expect(JSON.stringify(t.db.prepare('select * from access_logs').all())).not.toMatch(/ana@x\.com|Ana Paula|203\.0\.113/);
  });

  it('tentativas de senha errada têm limite (429)', async () => {
    const { agent } = await signup(t.app);
    for (let i = 0; i < 10; i++) expect((await agent.delete('/api/me').send({ password: 'errada-1234' })).status).toBe(403);
    expect((await agent.delete('/api/me').send({ password: 'errada-1234' })).status).toBe(429);
  });

  it('o admin também pode apagar a própria conta se houver outro admin ativo; o último não', async () => {
    const admin = await adminAgent(t);
    const res = await admin.delete('/api/me').send({ password: 'admin-12345' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('last_admin');
    expect((await admin.get('/api/me')).status).toBe(200);
  });
});

describe('DELETE /me — conta só do Google', () => {
  const ANA: GoogleProfile = { sub: 'g-ana', email: 'ana@gmail.com', name: 'Ana Google' };
  const google: GoogleClient = {
    authorizeUrl: (p) => `https://google.test/auth?state=${encodeURIComponent(p.state)}`,
    async exchange(p) {
      if (p.code !== 'ok') throw new GoogleError('google_falhou', 'código desconhecido');
      return ANA;
    },
  };

  it('confirma digitando o próprio e-mail (senha não vale: a conta não tem)', async () => {
    const g = makeApp({ config: { googleClientId: 'c', googleClientSecret: 's', materialsDir: dir }, google });
    const agent = device(g.app);
    const start = await agent.get('/api/auth/google');
    const state = new URL(start.headers.location!).searchParams.get('state')!;
    await agent.get(`/api/auth/google/callback?${new URLSearchParams({ code: 'ok', state })}`);
    expect((await agent.post('/api/auth/google/cadastro').send({ acceptPrivacy: true })).status).toBe(201); // aviso aceito, conta criada

    for (const body of [{ password: '' }, { password: 'qualquer-coisa' }, { email: 'outra@gmail.com' }, {}]) {
      const wrong = await agent.delete('/api/me').send(body);
      expect(wrong.status).toBe(403);
    }
    expect((await agent.get('/api/me')).status).toBe(200);

    const ok = await agent.delete('/api/me').send({ email: ' Ana@Gmail.com ' });
    expect(ok.status).toBe(204);
    expect((await agent.get('/api/me')).status).toBe(401);
    expect((g.db.prepare('select count(*) c from users').get() as any).c).toBe(0);
  });
});

describe('DELETE /admin/users/:id usa o mesmo caminho', () => {
  it('apaga arquivos e texto indexado, e anonimiza o log', async () => {
    const admin = await adminAgent(t);
    const { user } = await signup(t.app, { name: 'Ana Paula', email: 'ana@x.com' });
    const mine = populate(user.id);
    t.clock.advance(HOUR);
    expect((await admin.delete(`/api/admin/users/${user.id}`)).status).toBe(204);
    expect(existsSync(mine.file)).toBe(false);
    expect(existsSync(join(dir, String(user.id)))).toBe(false);
    expect(count('select count(*) c from material_chunks where user_id = ?', user.id)).toBe(0);
    expect(t.db.prepare("select user_id, user_name, user_email, ip, logout_reason from access_logs where logout_reason = 'admin'").get()).toEqual({
      user_id: null, user_name: 'Conta apagada', user_email: '', ip: null, logout_reason: 'admin',
    });
  });
});

describe('GET /me/export', () => {
  it('exige login', async () => {
    expect((await request(t.app).get('/api/me/export')).status).toBe(401);
  });

  it('devolve um anexo JSON com version e os dados do próprio aluno, sem hash, segredo nem dado de outro aluno', async () => {
    const { agent, user } = await signup(t.app, { name: 'Ana Paula', email: 'ana@x.com' });
    const other = await signup(t.app, { name: 'Bruno Costa', email: 'bruno@x.com' });
    populate(user.id);
    populate(other.user.id);
    t.db.prepare('update users set google_sub = ? where id = ?').run('g-sub-secreto', user.id);

    const res = await agent.get('/api/me/export');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['content-disposition']).toBe('attachment; filename="edumind-meus-dados-2026-10-23.json"');
    expect(res.headers['cache-control']).toBe('no-store');

    const data = JSON.parse(res.text);
    expect(data.version).toBe(1);
    expect(data.exportedAt).toBe('2026-10-23T15:00:00.000Z');
    expect(data.account).toMatchObject({ id: user.id, name: 'Ana Paula', email: 'ana@x.com', google: true, hasPassword: true });
    expect(data.subjects).toHaveLength(1);
    expect(data.subjects[0]).toMatchObject({ alias: 'Redes', official_name: 'Redes de Computadores II', hidden_at: null }); // colunas novas vêm sozinhas
    expect(data.topics.map((x: any) => x.title)).toEqual(['Camada de transporte']);
    expect(data.dailyGoals).toHaveLength(1);
    expect(data.studySessions).toHaveLength(1);
    expect(data.assignments.map((x: any) => x.title)).toEqual([`Trabalho de ${user.id}`]);
    expect(data.chatThreads[0].messages.map((m: any) => m.content)).toEqual([`Pergunta de ${user.id}`]);
    expect(data.workTracks).toHaveLength(1);
    expect(data.workTracks[0]).toMatchObject({ brief: `Enunciado de ${user.id}`, policy: 'orientar' });
    expect(data.workTracks[0].stages).toMatchObject([{ stage: 1, status: 'feita' }]);
    expect(data.workTracks[0].events).toMatchObject([{ kind: 'dica', level: 0 }]);
    expect(data.materials.map((m: any) => m.file_name)).toEqual(['aula.txt']);
    expect(data.planAdjustments).toHaveLength(1);
    expect(data.studyProfile).toMatchObject({ answers: '{}' });
    expect(data.accessLogs).toHaveLength(1);
    expect(data.lexSession).toMatchObject({ status: 'ok' });

    // nada de segredo: hash de senha, token de sessão, sessão cifrada do LEX, id do Google
    expect(res.text).not.toMatch(/password_hash|token_hash|CIFRADO-SEGREDO|g-sub-secreto|scrypt\$/);
    expect(data.lexSession).not.toHaveProperty('payload');
    expect(data.account).not.toHaveProperty('password_hash');
    expect(data.account).not.toHaveProperty('google_sub');
    // nada do outro aluno
    expect(res.text).not.toMatch(/Bruno|bruno@x\.com/);
    expect(res.text).not.toContain(`Pergunta de ${other.user.id}`);
    expect(res.text).not.toContain(`Trabalho de ${other.user.id}`);
    expect(res.text).not.toContain(`Enunciado de ${other.user.id}`);
    expect(res.text).not.toContain(`Disciplina ${other.user.id}`);
  });
});
