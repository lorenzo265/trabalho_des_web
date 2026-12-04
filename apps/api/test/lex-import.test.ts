import type { ScrapeResult } from '@edumind/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { MINUTE } from '../src/clock';
import { T0, makeApp, signup, type TestApp } from './helpers';

/** Leitura no formato que o favorito manda (mesmo formato do scraper). */
const reading = (over: { grade?: number | null; due?: string; extraCourse?: boolean } = {}): ScrapeResult => ({
  source: 'portal',
  fetchedAt: T0,
  courses: [
    {
      externalId: '_11524_1',
      name: 'DISPOSITIVOS MÓVEIS',
      professor: 'Rogério Ramos',
      room: null,
      lessons: [],
      assignments: [
        { externalId: '_col1', title: 'Projeto G2', description: null, dueDate: over.due ?? '2026-11-27', status: over.grade == null ? 'pendente' : 'corrigido', grade: over.grade ?? null },
      ],
    },
    ...(over.extraCourse ? [{ externalId: '_200_1', name: 'BANCO DE DADOS', professor: null, room: null, lessons: [], assignments: [] }] : []),
  ],
});

let t: TestApp;
beforeEach(() => {
  t = makeApp();
});

describe('importar pelo favorito do LEX', () => {
  it('exige login', async () => {
    const res = await request(t.app).post('/api/lex/import').send(reading());
    expect(res.status).toBe(401);
  });

  it('importa disciplinas e trabalhos e registra uma sincronização com as contagens', async () => {
    const { agent } = await signup(t.app);
    const res = await agent.post('/api/lex/import').send(reading({ extraCourse: true }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ source: 'portal', status: 'ok', stats: { subjects: 2, assignments: 1, changes: 0 } });
    const subjects = (await agent.get('/api/subjects')).body.items.map((s: { name: string; professor: string | null }) => [s.name, s.professor]);
    expect(subjects).toEqual(expect.arrayContaining([['DISPOSITIVOS MÓVEIS', 'Rogério Ramos'], ['BANCO DE DADOS', null]]));
    const sync = (await agent.get('/api/sync')).body;
    expect(sync.last).toMatchObject({ id: res.body.id, status: 'ok' });
  });

  it('importar de novo não duplica e a segunda vez gera novidades (nota lançada, prazo mudou)', async () => {
    const { agent } = await signup(t.app);
    await agent.post('/api/lex/import').send(reading());
    const again = await agent.post('/api/lex/import').send(reading());
    expect(again.body.stats).toMatchObject({ created: 0, changes: 0 });
    const changed = await agent.post('/api/lex/import').send(reading({ grade: 9, due: '2026-11-30' }));
    expect(changed.body.stats.changes).toBeGreaterThanOrEqual(2);
    const kinds = (await agent.get('/api/changes')).body.items.map((c: { kind: string }) => c.kind);
    expect(kinds).toEqual(expect.arrayContaining(['grade_posted', 'assignment_due_changed']));
    expect((await agent.get('/api/subjects')).body.items).toHaveLength(1);
  });

  it('os dados de um aluno não aparecem para outro', async () => {
    const a = await signup(t.app);
    const b = await signup(t.app);
    await a.agent.post('/api/lex/import').send(reading());
    expect((await b.agent.get('/api/subjects')).body.items).toHaveLength(0);
  });

  it('recusa leitura fora do formato (422) e grande demais (422 ou 413)', async () => {
    const { agent } = await signup(t.app);
    const bad = await agent.post('/api/lex/import').send({ source: 'portal', fetchedAt: 'ontem', courses: [] });
    expect(bad.status).toBe(422);
    const many = reading();
    many.courses = Array.from({ length: 61 }, (_, i) => ({ ...many.courses[0]!, externalId: `_c${i}`, name: `Disciplina ${i}` }));
    const tooMany = await agent.post('/api/lex/import').send(many);
    expect(tooMany.status).toBe(422);
    expect(tooMany.body.error.message).toMatch(/grande demais/);
    const huge = { ...reading(), padding: 'x'.repeat(3_200_000) };
    expect((await agent.post('/api/lex/import').send(huge)).status).toBe(413);
  });

  it('aceita até alguns MB só nesta rota; o resto da API continua com o limite pequeno', async () => {
    const { agent } = await signup(t.app);
    const big = reading();
    big.courses[0]!.assignments = Array.from({ length: 500 }, (_, i) => ({
      externalId: `_a${i}`, title: `Trabalho ${i} ${'·'.repeat(200)}`, description: 'd'.repeat(300), dueDate: '2026-11-27', status: 'pendente', grade: null,
    }));
    expect(JSON.stringify(big).length).toBeGreaterThan(200_000);
    expect((await agent.post('/api/lex/import').send(big)).status).toBe(201);
    const other = await agent.post('/api/subjects').send({ name: 'x'.repeat(200_000) });
    expect(other.status).toBe(413);
  });

  it('limite de 20 importações a cada 10 minutos por aluno', async () => {
    const { agent } = await signup(t.app);
    for (let i = 0; i < 20; i++) expect((await agent.post('/api/lex/import').send(reading())).status).toBe(201);
    const blocked = await agent.post('/api/lex/import').send(reading());
    expect(blocked.status).toBe(429);
    t.clock.advance(10 * MINUTE + 1);
    expect((await agent.post('/api/lex/import').send(reading())).status).toBe(201);
  });

  it('não importa durante uma sincronização pelo servidor', async () => {
    const { agent, user } = await signup(t.app);
    t.db.prepare("insert into sync_runs (user_id, source, status, started_at) values (?, 'portal', 'running', ?)").run(user.id, T0);
    const res = await agent.post('/api/lex/import').send(reading());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('sync_running');
  });
});
