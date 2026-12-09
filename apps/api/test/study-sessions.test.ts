import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeApp, signup, type TestApp } from './helpers';

let t: TestApp;
beforeEach(() => {
  t = makeApp();
});

const blue = '#2563EB';

async function setup() {
  const { agent } = await signup(t.app);
  const fisica = (await agent.post('/api/subjects').send({ name: 'Física', color: blue })).body;
  const calculo = (await agent.post('/api/subjects').send({ name: 'Cálculo', color: '#D97706' })).body;
  const log = async (subjectId: number, day: string, minutes: number) =>
    (await agent.post('/api/study-sessions').send({ subjectId, startedAt: `${day}T20:00:00.000Z`, day, minutes })).body as { id: number };
  return { agent, fisica, calculo, log };
}

describe('sessões de estudo: listar', () => {
  it('lista as do aluno no intervalo, da mais recente para a mais antiga, com nome e cor da disciplina', async () => {
    const { agent, fisica, calculo, log } = await setup();
    await log(fisica.id, '2026-10-19', 90);
    await log(calculo.id, '2026-10-21', 45);
    await log(fisica.id, '2026-10-12', 30);

    const res = await agent.get('/api/study-sessions?from=2026-10-19&to=2026-10-25');
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      expect.objectContaining({ subjectId: calculo.id, subjectName: 'Cálculo', subjectColor: '#D97706', day: '2026-10-21', minutes: 45 }),
      expect.objectContaining({ subjectId: fisica.id, subjectName: 'Física', subjectColor: blue, day: '2026-10-19', minutes: 90 }),
    ]);
    // Sem intervalo: tudo.
    expect((await agent.get('/api/study-sessions')).body.items).toHaveLength(3);
  });

  it('não mostra sessões de outro aluno, exige login e recusa data inválida', async () => {
    const a = await setup();
    await a.log(a.fisica.id, '2026-10-19', 90);
    const b = await signup(t.app);
    expect((await b.agent.get('/api/study-sessions')).body.items).toEqual([]);
    expect((await a.agent.get('/api/study-sessions?from=2026-02-31')).status).toBe(422);
    expect((await request(t.app).get('/api/study-sessions')).status).toBe(401);
  });
});

describe('sessões de estudo: corrigir e apagar', () => {
  it('PATCH muda minutos, dia e disciplina; as estatísticas da semana acompanham', async () => {
    const { agent, fisica, calculo, log } = await setup();
    const s = await log(fisica.id, '2026-10-19', 90);

    const res = await agent.patch(`/api/study-sessions/${s.id}`).send({ minutes: 60, day: '2026-10-20', subjectId: calculo.id });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: s.id, minutes: 60, day: '2026-10-20', subjectId: calculo.id, subjectName: 'Cálculo' });

    const week = (await agent.get('/api/stats/week?weekStart=2026-10-19&today=2026-10-23')).body;
    expect(week.totalMinutes).toBe(60);
    expect(week.byDay[1].minutes).toBe(60);
    expect(week.bySubject).toEqual([expect.objectContaining({ subjectId: calculo.id, minutes: 60 })]);

    // Mudar só um campo mantém os outros.
    const only = await agent.patch(`/api/study-sessions/${s.id}`).send({ minutes: 25 });
    expect(only.body).toMatchObject({ minutes: 25, day: '2026-10-20', subjectId: calculo.id });
  });

  it('PATCH valida minutos, dia e disciplina', async () => {
    const { agent, fisica, log } = await setup();
    const other = await signup(t.app);
    const alheia = (await other.agent.post('/api/subjects').send({ name: 'Química', color: blue })).body;
    const s = await log(fisica.id, '2026-10-19', 90);
    const patch = (body: object) => agent.patch(`/api/study-sessions/${s.id}`).send(body);

    expect((await patch({ minutes: 0 })).status).toBe(422);
    expect((await patch({ minutes: 800 })).status).toBe(422);
    expect((await patch({ day: '2026-02-31' })).status).toBe(422);
    expect((await patch({ subjectId: alheia.id })).status).toBe(404); // disciplina de outro aluno
    expect((await patch({ subjectId: 9999 })).status).toBe(404);
    // Nada mudou.
    expect((await agent.get('/api/study-sessions')).body.items[0]).toMatchObject({ minutes: 90, day: '2026-10-19', subjectId: fisica.id });
  });

  it('DELETE apaga a sessão e some da semana', async () => {
    const { agent, fisica, log } = await setup();
    const s = await log(fisica.id, '2026-10-19', 90);
    expect((await agent.delete(`/api/study-sessions/${s.id}`)).status).toBe(204);
    expect((await agent.get('/api/study-sessions')).body.items).toEqual([]);
    expect((await agent.get('/api/stats/week?weekStart=2026-10-19&today=2026-10-23')).body.totalMinutes).toBe(0);
    expect((await agent.delete(`/api/study-sessions/${s.id}`)).status).toBe(404);
  });

  it('só o dono mexe: sessão de outro aluno responde 404 e nada muda', async () => {
    const a = await setup();
    const s = await a.log(a.fisica.id, '2026-10-19', 90);
    const b = await signup(t.app);
    expect((await b.agent.patch(`/api/study-sessions/${s.id}`).send({ minutes: 5 })).status).toBe(404);
    expect((await b.agent.delete(`/api/study-sessions/${s.id}`)).status).toBe(404);
    expect((await a.agent.get('/api/study-sessions')).body.items[0]).toMatchObject({ id: s.id, minutes: 90 });
  });
});
