import { trackSchema, trackSummarySchema, TRACK_STAGE_COUNT } from '@edumind/contracts';
import { describe, expect, it } from 'vitest';
import { makeApp, signup, type TestApp } from './helpers';

/** Um aluno com os trabalhos do LEX de exemplo já importados (sampleScrape: "Projeto G2", de Desenvolvimento Móvel). */
async function student(t: TestApp) {
  const s = await signup(t.app);
  expect((await s.agent.post('/api/sync')).status).toBe(202);
  await t.services.waitForSyncs();
  const items = (await s.agent.get('/api/assignments')).body.items as { id: number; title: string }[];
  return { ...s, assignmentId: items.find((a) => a.title === 'Projeto G2')!.id };
}

describe('Trilha do trabalho (rotas)', () => {
  it('trabalho sem trilha aparece com as sete etapas pendentes, política Orientar e nenhum registro', async () => {
    const t = makeApp();
    const { agent, assignmentId } = await student(t);
    const res = await agent.get(`/api/assignments/${assignmentId}/track`);
    expect(res.status).toBe(200);
    const track = trackSchema.parse(res.body);
    expect(track).toMatchObject({ assignmentId, brief: null, policy: 'orientar', hintLevel: 0, attemptsSinceHint: 0, threadId: null, updatedAt: null });
    expect(track.stages).toHaveLength(TRACK_STAGE_COUNT);
    expect(track.stages.every((s) => s.status === 'pendente')).toBe(true);
    expect(track.record).toEqual({ attempts: 0, hints: [0, 0, 0, 0, 0], refused: 0 });
    // ler não cria nada
    expect((await agent.get('/api/tracks')).body.items).toEqual([]);
  });

  it('guarda o enunciado e a política; enunciado vazio apaga', async () => {
    const t = makeApp();
    const { agent, assignmentId } = await student(t);
    const put = await agent.put(`/api/assignments/${assignmentId}/track`).send({ brief: '  Entregue o DER e as telas.  ', policy: 'entender' });
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({ brief: 'Entregue o DER e as telas.', policy: 'entender' });
    const cleared = await agent.put(`/api/assignments/${assignmentId}/track`).send({ brief: '   ' });
    expect(cleared.body).toMatchObject({ brief: null, policy: 'entender' });
    expect((await agent.put(`/api/assignments/${assignmentId}/track`).send({ policy: 'qualquer' })).status).toBe(422);
    expect((await agent.put(`/api/assignments/${assignmentId}/track`).send({ brief: 'x'.repeat(8001) })).status).toBe(422);
  });

  it('etapas: feita, pulada e de volta a pendente; o resumo mostra a primeira pendente', async () => {
    const t = makeApp();
    const { agent, assignmentId } = await student(t);
    const base = `/api/assignments/${assignmentId}/track/stages`;
    expect((await agent.put(`${base}/1`).send({ status: 'feita' })).body.stages[0]).toMatchObject({ n: 1, status: 'feita' });
    await agent.put(`${base}/2`).send({ status: 'pulada' });
    const summary = (await agent.get('/api/tracks')).body.items.map((i: unknown) => trackSummarySchema.parse(i));
    expect(summary).toEqual([{ assignmentId, policy: 'orientar', done: 1, skipped: 1, currentStage: 3 }]);
    const back = await agent.put(`${base}/2`).send({ status: 'pendente' });
    expect(back.body.stages[1]).toMatchObject({ n: 2, status: 'pendente', at: null });
    expect((await agent.put(`${base}/8`).send({ status: 'feita' })).status).toBe(404);
    expect((await agent.put(`${base}/1`).send({ status: 'quase' })).status).toBe(422);
  });

  it('a etapa 7 só fecha com as seis anteriores resolvidas (puladas valem)', async () => {
    const t = makeApp();
    const { agent, assignmentId } = await student(t);
    const base = `/api/assignments/${assignmentId}/track/stages`;
    expect((await agent.put(`${base}/7`).send({ status: 'feita' })).status).toBe(422);
    for (let n = 1; n <= 6; n++) await agent.put(`${base}/${n}`).send({ status: n % 2 ? 'feita' : 'pulada' });
    const closed = await agent.put(`${base}/7`).send({ status: 'feita' });
    expect(closed.status).toBe(200);
    expect((await agent.get('/api/tracks')).body.items[0]).toMatchObject({ done: 4, skipped: 3, currentStage: null });
  });

  it('resolver uma etapa devolve a Escada de dicas ao degrau 0', async () => {
    const t = makeApp();
    const { agent, assignmentId, user } = await student(t);
    await agent.put(`/api/assignments/${assignmentId}/track`).send({ policy: 'orientar' });
    t.db.prepare('update work_tracks set hint_level = 3, attempts_since_hint = 2 where user_id = ?').run(user.id);
    const res = await agent.put(`/api/assignments/${assignmentId}/track/stages/1`).send({ status: 'feita' });
    expect(res.body).toMatchObject({ hintLevel: 0, attemptsSinceHint: 0 });
  });

  it('a trilha é do aluno: o trabalho de outro dá 404 em tudo', async () => {
    const t = makeApp();
    const a = await student(t);
    const b = await signup(t.app);
    const url = `/api/assignments/${a.assignmentId}`;
    expect((await b.agent.get(`${url}/track`)).status).toBe(404);
    expect((await b.agent.put(`${url}/track`).send({ policy: 'sem_ia' })).status).toBe(404);
    expect((await b.agent.put(`${url}/track/stages/1`).send({ status: 'feita' })).status).toBe(404);
    expect((await b.agent.post(`${url}/thread`)).status).toBe(404);
    expect((await signup(t.app).then((x) => x.agent.get('/api/tracks'))).body.items).toEqual([]);
  });

  it('exige login', async () => {
    const t = makeApp();
    const { default: request } = await import('supertest');
    expect((await request(t.app).get('/api/tracks')).status).toBe(401);
    expect((await request(t.app).get('/api/assignments/1/track')).status).toBe(401);
  });

  it('a conversa do trabalho é uma só por trabalho, ligada a ele, com o nome da disciplina', async () => {
    const t = makeApp();
    const { agent, assignmentId } = await student(t);
    const first = (await agent.post(`/api/assignments/${assignmentId}/thread`)).body;
    const again = (await agent.post(`/api/assignments/${assignmentId}/thread`)).body;
    expect(again.id).toBe(first.id);
    expect(first).toMatchObject({ assignmentId, subjectName: 'Desenvolvimento Móvel', title: 'Trabalho: Projeto G2' });
    expect((await agent.get(`/api/assignments/${assignmentId}/track`)).body.threadId).toBe(first.id);
  });

  it('apagar o trabalho apaga a trilha; a conversa continua, sem o vínculo', async () => {
    const t = makeApp();
    const { agent, assignmentId } = await student(t);
    await agent.put(`/api/assignments/${assignmentId}/track/stages/1`).send({ status: 'feita' });
    const thread = (await agent.post(`/api/assignments/${assignmentId}/thread`)).body;
    t.db.pragma('foreign_keys = ON');
    t.db.prepare('delete from assignments where id = ?').run(assignmentId);
    expect(t.db.prepare('select count(*) n from work_tracks').get()).toEqual({ n: 0 });
    expect(t.db.prepare('select count(*) n from work_track_stages').get()).toEqual({ n: 0 });
    expect(t.db.prepare('select assignment_id from chat_threads where id = ?').get(thread.id)).toEqual({ assignment_id: null });
  });
});
