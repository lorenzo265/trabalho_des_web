import { describe, expect, it } from 'vitest';
import {
  applyPlanDayResultSchema,
  studyPlanSchema,
  studyProfileResponseSchema,
  type StudyAnswersInput,
} from '@edumind/contracts';
import type { LlmClient, LlmRequest } from '../src/modules/chat/llm';
import { makeApp, sseParser, signup, type TestApp } from './helpers';

// Relógio dos testes: 2026-10-23 (sexta-feira), 12h em São Paulo.
const TODAY = '2026-10-23';

const answers = (over: Partial<StudyAnswersInput> = {}): StudyAnswersInput => ({
  weeklyHours: 8,
  days: [1, 2, 3, 4, 5],
  period: 'noite',
  focus: 'medio',
  strategies: ['reler', 'grifar'],
  examPrep: 'vespera',
  assignmentStart: 'perto_do_prazo',
  selfCheck: 'familiar',
  hardSubjects: [],
  anxiety: 'nervoso',
  distraction: 'celular',
  practice: 'questoes',
  goal: 'passar',
  ...over,
});

async function student(t: TestApp) {
  const s = await signup(t.app);
  expect((await s.agent.post('/api/sync')).status).toBe(202);
  await t.services.waitForSyncs();
  const subjects = (await s.agent.get('/api/subjects')).body.items as { id: number; name: string }[];
  return { ...s, subjects };
}

class RecordingLlm implements LlmClient {
  readonly mode = 'demo' as const;
  requests: LlmRequest[] = [];
  async *stream(req: LlmRequest) {
    this.requests.push(req);
    yield 'ok';
  }
}

describe('diagnóstico (/study-profile)', () => {
  it('exige login', async () => {
    const t = makeApp();
    const { default: request } = await import('supertest');
    expect((await request(t.app).get('/api/study-profile')).status).toBe(401);
    expect((await request(t.app).get('/api/study-plan')).status).toBe(401);
  });

  it('começa vazio, salva as respostas, devolve o perfil e atualiza a meta semanal', async () => {
    const t = makeApp();
    const { agent, subjects } = await student(t);
    expect((await agent.get('/api/study-profile')).body).toEqual({ answers: null, profile: null, updatedAt: null });

    const mov = subjects.find((s) => s.name === 'Desenvolvimento Móvel')!;
    const put = await agent.put('/api/study-profile').send(answers({ hardSubjects: [mov.id, 999_999], days: [5, 1, 1, 3] }));
    expect(put.status).toBe(200);
    const body = studyProfileResponseSchema.parse(put.body);
    expect(body.answers).toMatchObject({ days: [1, 3, 5], hardSubjects: [mov.id] }); // dias ordenados; disciplina alheia sai
    expect(body.profile).toMatchObject({ blockMinutes: 25, weeklyMinutes: 480, bufferDays: 1 });
    expect(body.profile!.insights.map((i) => i.id)).toEqual(['concentrado', 'passivo', 'familiaridade', 'ultima_hora']);
    expect(body.updatedAt).toBe('2026-10-23T15:00:00.000Z');
    expect((await agent.get('/api/me')).body.user.weeklyGoalMinutes).toBe(480);
    expect((await agent.get('/api/study-profile')).body).toEqual(put.body);

    // refazer o diagnóstico substitui as respostas
    t.clock.advance(60_000);
    const again = (await agent.put('/api/study-profile').send(answers({ weeklyHours: 12, focus: 'longo' }))).body;
    expect(again.profile).toMatchObject({ blockMinutes: 45, weeklyMinutes: 720 });
    expect(again.updatedAt).toBe('2026-10-23T15:01:00.000Z');
  });

  it('valida as respostas (422)', async () => {
    const t = makeApp();
    const { agent } = await signup(t.app);
    expect((await agent.put('/api/study-profile').send(answers({ days: [] }))).status).toBe(422);
    expect((await agent.put('/api/study-profile').send(answers({ weeklyHours: 0 }))).status).toBe(422);
    expect((await agent.put('/api/study-profile').send({ ...answers(), focus: 'infinito' })).status).toBe(422);
  });

  it('o diagnóstico de um aluno não aparece para outro', async () => {
    const t = makeApp();
    const a = await signup(t.app);
    const b = await signup(t.app);
    await a.agent.put('/api/study-profile').send(answers());
    expect((await b.agent.get('/api/study-profile')).body.answers).toBeNull();
  });
});

describe('plano (/study-plan)', () => {
  it('sem diagnóstico, gera o plano padrão com os dados do aluno', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const plan = studyPlanSchema.parse((await agent.get('/api/study-plan')).body);
    expect(plan).toMatchObject({ today: TODAY, personalized: false, blockMinutes: 25 });
    expect(plan.days).toHaveLength(7);
    expect(plan.priorities.map((p) => p.name).sort()).toEqual(['Desenvolvimento Móvel', 'Inteligência Artificial']);
    // Projeto G2 vence hoje: vira tarefa de hoje
    expect(plan.days[0]!.items.some((i) => i.kind === 'trabalho' && i.title.includes('Projeto G2'))).toBe(true);
    // aula de hoje (23/10) é revisada no próximo dia de estudo (sábado, no padrão)
    expect(plan.days.flatMap((d) => d.items).find((i) => i.title === 'Revisar a aula: Dicas de telas')!.date).toBe('2026-10-24');
  });

  it('com diagnóstico, respeita os dias e a forma de praticar do aluno', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    await agent.put('/api/study-profile').send(answers({ days: [2, 4], practice: 'flashcards' }));
    const plan = studyPlanSchema.parse((await agent.get(`/api/study-plan?today=${TODAY}`)).body);
    expect(plan.personalized).toBe(true);
    const busy = plan.days.filter((d) => d.items.length).map((d) => d.date);
    // só terças e quintas, mais hoje (o trabalho que vence hoje é urgente)
    expect(busy.every((d) => ['2026-10-23', '2026-10-27', '2026-10-29'].includes(d))).toBe(true);
    expect(plan.days.flatMap((d) => d.items).some((i) => i.kind === 'pratica' && /cartões/.test(i.detail))).toBe(true);
  });

  it('valida a data', async () => {
    const t = makeApp();
    const { agent } = await signup(t.app);
    expect((await agent.get('/api/study-plan?today=2026-02-31')).status).toBe(422);
  });

  it('leva as tarefas de um dia para as Metas, sem duplicar', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    await agent.put('/api/study-profile').send(answers());
    const plan = (await agent.get(`/api/study-plan?today=${TODAY}`)).body;
    const day = plan.days.find((d: { date: string }) => d.date === '2026-10-26');
    expect(day.items.length).toBeGreaterThan(0);

    const first = applyPlanDayResultSchema.parse((await agent.post('/api/study-plan/apply').send({ today: TODAY, date: '2026-10-26' })).body);
    expect(first).toEqual({ created: day.items.length, skipped: 0 });
    const goals = (await agent.get('/api/goals?date=2026-10-26')).body.items;
    expect(goals.map((g: { description: string }) => g.description).sort()).toEqual(day.items.map((i: { title: string }) => i.title).sort());
    expect(goals[0].targetMinutes).toBeGreaterThan(0);

    const second = (await agent.post('/api/study-plan/apply').send({ today: TODAY, date: '2026-10-26' })).body;
    expect(second).toEqual({ created: 0, skipped: day.items.length });
  });

  it('recusa dias fora do plano', async () => {
    const t = makeApp();
    const { agent } = await signup(t.app);
    for (const date of ['2026-10-22', '2026-10-30']) {
      expect((await agent.post('/api/study-plan/apply').send({ today: TODAY, date })).status).toBe(422);
    }
    expect((await agent.post('/api/study-plan/apply').send({ today: TODAY, date: '2026-10-29' })).body).toEqual({ created: 0, skipped: 0 });
  });
});

describe('Tutor IA com o plano', () => {
  it('sem diagnóstico, o contexto do tutor não muda; com diagnóstico, recebe o modelo de estudo e o plano de hoje', async () => {
    const llm = new RecordingLlm();
    const t = makeApp({ llm });
    const { agent } = await student(t);
    const thread = (await agent.post('/api/chats').send({})).body;
    const ask = () => agent.post(`/api/chats/${thread.id}/messages`).send({ content: 'por onde começo?', today: TODAY }).buffer(true).parse(sseParser);

    await ask();
    expect(llm.requests[0]!.context.study).not.toHaveProperty('planToday');
    expect(llm.requests[0]!.system).not.toContain('Modelo de estudo do aluno');

    await agent.put('/api/study-profile').send(answers());
    t.clock.advance(10_000);
    await ask();
    const req = llm.requests[1]!;
    expect(req.system).toContain('Modelo de estudo do aluno (diagnóstico): Blocos de 25 min');
    expect(req.system).toContain('Plano de hoje:');
    expect(req.system).toMatch(/Projeto G2/);
    expect(req.context.study!.planToday!.length).toBeGreaterThan(0);
    // o bloco de dados continua delimitado
    expect(req.system.indexOf('Plano de hoje:')).toBeLessThan(req.system.indexOf('</dados_do_aluno>'));
  });
});
