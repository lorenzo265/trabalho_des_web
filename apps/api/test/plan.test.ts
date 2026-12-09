import { describe, expect, it } from 'vitest';
import {
  applyPlanDayResultSchema,
  planAdjustmentItemSchema,
  planAdjustmentListSchema,
  studyPlanSchema,
  studyProfileResponseSchema,
  type StudyAnswersInput,
} from '@edumind/contracts';
import type { LlmClient, TutorRequest } from '../src/modules/chat/llm';
import { renderTutorPrompt, toPlainChat } from '../src/modules/chat/prompt';
import { summarizeStudy } from '../src/modules/chat/study-context';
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
  requests: TutorRequest[] = [];
  async *stream(req: TutorRequest) {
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

  it('a meta semanal é uma só: mudá-la depois do diagnóstico muda o orçamento do plano', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    await agent.put('/api/study-profile').send(answers({ weeklyHours: 8 }));
    const before = studyPlanSchema.parse((await agent.get(`/api/study-plan?today=${TODAY}`)).body);
    expect(before.weeklyMinutes).toBe(480);

    expect((await agent.patch('/api/me').send({ weeklyGoalMinutes: 240 })).status).toBe(200);
    const after = studyPlanSchema.parse((await agent.get(`/api/study-plan?today=${TODAY}`)).body);
    expect(after.weeklyMinutes).toBe(240);
    const sum = (p: typeof before) => p.days.reduce((n, d) => n + d.capacityMinutes, 0);
    expect(sum(after)).toBeLessThan(sum(before));
    expect(sum(after)).toBeLessThanOrEqual(240);

    // O diagnóstico salvo de novo volta a mandar na meta; as respostas continuam as do aluno.
    const saved = (await agent.put('/api/study-profile').send(answers({ weeklyHours: 12 }))).body;
    expect(saved.answers.weeklyHours).toBe(12);
    expect(studyPlanSchema.parse((await agent.get(`/api/study-plan?today=${TODAY}`)).body).weeklyMinutes).toBe(720);
  });

  it('o ajuste de tempo continua valendo por cima da meta semanal', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    await agent.put('/api/study-profile').send(answers({ weeklyHours: 8 }));
    await agent.patch('/api/me').send({ weeklyGoalMinutes: 600 });
    await agent.post(`/api/study-plan/adjustments?today=${TODAY}`).send({ kind: 'tempo', weeklyMinutes: 120, from: '2026-10-23', until: '2026-10-29' });
    const plan = studyPlanSchema.parse((await agent.get(`/api/study-plan?today=${TODAY}`)).body);
    expect(plan.weeklyMinutes).toBe(600);
    expect(plan.days.slice(0, 7).reduce((n, d) => n + d.capacityMinutes, 0)).toBeLessThanOrEqual(120);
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

  it('com os pesos ainda no padrão, não diz quanto o trabalho vale na média; depois que o aluno informa, diz', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const texts = async () => {
      const plan = studyPlanSchema.parse((await agent.get(`/api/study-plan?today=${TODAY}`)).body);
      return [...plan.priorities.flatMap((p) => p.reasons), ...plan.days.flatMap((d) => d.items.map((i) => i.reason))].join(' | ');
    };
    expect(await texts()).not.toMatch(/% da média/);
    const g2 = (await agent.get('/api/assignments')).body.items.find((a: { title: string }) => a.title === 'Projeto G2');
    expect((await agent.patch(`/api/assignments/${g2.id}`).send({ weight: 4 })).status).toBe(200);
    expect(await texts()).toMatch(/100% da média/);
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

describe('ajustes do plano (/study-plan/adjustments)', () => {
  const ADJ = '/api/study-plan/adjustments';
  const planOf = async (agent: Awaited<ReturnType<typeof student>>['agent'], today = TODAY) =>
    studyPlanSchema.parse((await agent.get(`/api/study-plan?today=${today}`)).body);
  const allItems = (plan: ReturnType<typeof studyPlanSchema.parse>) => plan.days.flatMap((d) => d.items);

  it('exige login', async () => {
    const t = makeApp();
    const { default: request } = await import('supertest');
    expect((await request(t.app).get(ADJ)).status).toBe(401);
    expect((await request(t.app).post(ADJ).send({})).status).toBe(401);
    expect((await request(t.app).delete(`${ADJ}/1`)).status).toBe(401);
  });

  it('prova: guarda, aparece na lista com texto pronto e entra no plano como "você informou"', async () => {
    const t = makeApp();
    const { agent, subjects } = await student(t);
    const ia = subjects.find((s) => s.name === 'Inteligência Artificial')!;
    expect((await agent.get(ADJ)).body).toEqual({ items: [] });

    const res = await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'prova', subjectId: ia.id, date: '2026-10-30', title: 'Prova 1' });
    expect(res.status).toBe(201);
    const item = planAdjustmentItemSchema.parse(res.body);
    expect(item).toMatchObject({ label: 'Prova: Prova 1 (Inteligência Artificial), sexta 30/10', endsOn: '2026-10-30', source: 'aluno' });
    expect(planAdjustmentListSchema.parse((await agent.get(`${ADJ}?today=${TODAY}`)).body).items).toEqual([item]);

    const plan = await planOf(agent);
    const sessions = allItems(plan).filter((i) => i.title.endsWith('— Prova 1'));
    expect(sessions.map((i) => i.title.split(' — ')[0])).toEqual(['Primeira rodada de questões', 'Simulado com tempo', 'Refazer os erros']);
    expect(sessions.every((i) => /você informou/.test(i.reason) && !/% da média/.test(i.reason))).toBe(true);
    expect(plan.priorities.find((p) => p.subjectId === ia.id)!.reasons.join(' ')).toContain('Prova 1 em 30/10 (você informou)');
  });

  it('prova: o texto não repete "Prova:" nem a disciplina quando o título já diz isso', async () => {
    const t = makeApp();
    const { agent, subjects } = await student(t);
    const ia = subjects.find((s) => s.name === 'Inteligência Artificial')!;
    const labelOf = async (title: string, date: string) => {
      const res = await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'prova', subjectId: ia.id, date, title });
      expect(res.status).toBe(201);
      return planAdjustmentItemSchema.parse(res.body).label;
    };
    expect(await labelOf('Prova de Inteligência Artificial', '2026-10-30')).toBe('Prova de Inteligência Artificial, sexta 30/10');
    expect(await labelOf('prova de inteligencia artificial', '2026-10-29')).toBe('prova de inteligencia artificial, quinta 29/10');
    expect(await labelOf('Prova de Redes', '2026-10-28')).toBe('Prova de Redes (Inteligência Artificial), quarta 28/10');
    expect(await labelOf('Simulado de Inteligência Artificial', '2026-10-27')).toBe('Prova: Simulado de Inteligência Artificial, terça 27/10');
    expect(await labelOf('Prova final', '2026-10-25')).toBe('Prova: Prova final (Inteligência Artificial), domingo 25/10');
    expect(await labelOf('Simulado final', '2026-10-26')).toBe('Prova: Simulado final (Inteligência Artificial), segunda 26/10');
  });

  it('"entreguei fora do LEX" tira as etapas do plano; tempo e foco também mudam o plano', async () => {
    const t = makeApp();
    const { agent, subjects } = await student(t);
    const g2 = (await agent.get('/api/assignments')).body.items.find((a: { title: string }) => a.title === 'Projeto G2');
    const mov = subjects.find((s) => s.name === 'Desenvolvimento Móvel')!;
    const ia = subjects.find((s) => s.name === 'Inteligência Artificial')!;
    const before = await planOf(agent);
    expect(allItems(before).some((i) => i.assignmentId === g2.id)).toBe(true);

    const delivered = await agent.patch(`/api/assignments/${g2.id}`).send({ deliveredOutside: true });
    expect(delivered.status).toBe(200);
    expect(delivered.body.deliveredOutsideAt).toEqual(expect.any(String));
    expect(delivered.body.status).toBe('pendente'); // o LEX continua dono da situação
    expect(allItems(await planOf(agent)).some((i) => i.assignmentId === g2.id)).toBe(false);
    // desfazer devolve as etapas
    expect((await agent.patch(`/api/assignments/${g2.id}`).send({ deliveredOutside: false })).body.deliveredOutsideAt).toBeNull();
    expect(allItems(await planOf(agent)).some((i) => i.assignmentId === g2.id)).toBe(true);
    await agent.patch(`/api/assignments/${g2.id}`).send({ deliveredOutside: true });
    expect((await agent.get(`${ADJ}?today=${TODAY}`)).body.items).toEqual([]); // não é mais um ajuste

    await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'foco', subjectId: ia.id, until: '2026-10-27' });
    const focus = (await planOf(agent)).priorities.find((p) => p.subjectId === ia.id)!;
    expect(focus.reasons).toContain('Você pediu foco até 27/10');
    expect(mov.id).not.toBe(ia.id);

    await agent.put('/api/study-profile').send(answers({ weeklyHours: 10 }));
    const normal = await planOf(agent);
    await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'tempo', weeklyMinutes: 180, from: '2026-10-23', until: '2026-10-29' });
    const tight = await planOf(agent);
    const sum = (p: typeof normal) => p.days.reduce((n, d) => n + d.capacityMinutes, 0);
    expect(sum(tight)).toBeLessThan(sum(normal));
    expect(sum(tight)).toBeLessThanOrEqual(180);
    expect((await agent.get(`${ADJ}?today=${TODAY}`)).body.items.map((i: { adjustment: { kind: string } }) => i.adjustment.kind)).toEqual([
      'foco', 'tempo',
    ]);
  });

  it('recusa o que o motor não aceita, com o motivo em português (422)', async () => {
    const t = makeApp();
    const { agent, subjects } = await student(t);
    const ia = subjects[0]!.id;
    const post = (body: object) => agent.post(`${ADJ}?today=${TODAY}`).send(body);
    const reason = async (body: object) => {
      const r = await post(body);
      expect(r.status).toBe(422);
      return r.body.error.message as string;
    };
    expect(await reason({ kind: 'prova', subjectId: 999_999, date: '2026-10-30', title: 'P1' })).toBe('Não achei essa disciplina entre as suas.');
    expect(await reason({ kind: 'prova', subjectId: ia, date: '2026-10-22', title: 'P1' })).toBe('A data da prova já passou.');
    expect(await reason({ kind: 'prova', subjectId: ia, date: '2026-12-31', title: 'P1' })).toMatch(/próximos 60 dias/);
    expect(await reason({ kind: 'prova', subjectId: ia, date: '2026-02-31', title: 'P1' })).toBe('A data da prova não existe.');
    expect(await reason({ kind: 'tempo', weeklyMinutes: 120, from: '2026-10-23', until: '2026-12-01' })).toMatch(/até 14 dias/);
    expect(await reason({ kind: 'tempo', weeklyMinutes: 120, from: '2026-10-28', until: '2026-10-25' })).toBe('O período não é válido.');
    expect(await reason({ kind: 'foco', subjectId: ia, until: '2026-12-01' })).toMatch(/até 14 dias/);
    // app aberto desde antes da mudança: explicação clara, não erro de formato
    expect(await reason({ kind: 'trabalho_pronto', assignmentId: 1 })).toMatch(/Entreguei fora do LEX/);
    expect(await reason({ kind: 'prova', subjectId: ia, date: '2026-10-30', title: '   ' })).toBe('Dê um nome à prova.');
    // tipos fora da lista fechada: não existe ajuste de nota, peso ou prazo
    expect((await post({ kind: 'nota', assignmentId: 1, grade: 10 })).status).toBe(422);
    expect((await post({ kind: 'prazo', assignmentId: 1, date: '2026-12-01' })).status).toBe(422);
    expect((await agent.get(ADJ)).body.items).toEqual([]);
  });

  it('um aluno não usa disciplina nem trabalho de outro, não vê nem apaga os ajustes dele', async () => {
    const t = makeApp();
    const a = await student(t);
    const b = await student(t);
    const aSubject = a.subjects[0]!.id;
    const aWork = (await a.agent.get('/api/assignments')).body.items[0];
    // as disciplinas do B têm outros ids: os do A não existem para ele
    expect(b.subjects.map((s) => s.id)).not.toContain(aSubject);
    expect((await b.agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'foco', subjectId: aSubject, until: '2026-10-27' })).status).toBe(422);
    expect((await b.agent.patch(`/api/assignments/${aWork.id}`).send({ deliveredOutside: true })).status).toBe(404);

    const mine = (await a.agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'foco', subjectId: aSubject, until: '2026-10-27' })).body;
    expect((await b.agent.get(`${ADJ}?today=${TODAY}`)).body.items).toEqual([]);
    expect((await b.agent.delete(`${ADJ}/${mine.id}`)).status).toBe(404);
    expect((await a.agent.get(`${ADJ}?today=${TODAY}`)).body.items).toHaveLength(1);
    expect((await a.agent.delete(`${ADJ}/${mine.id}`)).status).toBe(204);
    expect((await a.agent.get(`${ADJ}?today=${TODAY}`)).body.items).toEqual([]);
    expect((await a.agent.delete(`${ADJ}/${mine.id}`)).status).toBe(404);
  });

  it('remover o ajuste devolve o plano ao que era', async () => {
    const t = makeApp();
    const { agent, subjects } = await student(t);
    const before = await planOf(agent);
    const { body } = await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'foco', subjectId: subjects[0]!.id, until: '2026-10-27' });
    expect(await planOf(agent)).not.toEqual(before);
    await agent.delete(`${ADJ}/${body.id}`);
    expect(await planOf(agent)).toEqual(before);
  });

  it('pedir o mesmo ajuste duas vezes não duplica (200 com o que já existe)', async () => {
    const t = makeApp();
    const { agent, subjects } = await student(t);
    const body = { kind: 'foco', subjectId: subjects[0]!.id, until: '2026-10-27' };
    const first = await agent.post(`${ADJ}?today=${TODAY}`).send(body);
    const again = await agent.post(`${ADJ}?today=${TODAY}`).send(body);
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(again.body.id).toBe(first.body.id);
    expect((await agent.get(`${ADJ}?today=${TODAY}`)).body.items).toHaveLength(1);
  });

  it('o ajuste vale só até o fim do período; vencido, some da lista e do plano', async () => {
    const t = makeApp();
    const { agent, subjects } = await student(t);
    const ia = subjects.find((s) => s.name === 'Inteligência Artificial')!.id;
    await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'prova', subjectId: ia, date: '2026-10-26', title: 'Prova 1' });
    await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'foco', subjectId: ia, until: '2026-10-27' });
    const dated = (d: string) => agent.get(`${ADJ}?today=${d}`).then((r) => r.body.items.map((i: { adjustment: { kind: string } }) => i.adjustment.kind));
    expect(await dated('2026-10-26')).toEqual(['prova', 'foco']);
    expect(await dated('2026-10-27')).toEqual(['foco']);
    expect(await dated('2026-10-28')).toEqual([]);
    const late = await planOf(agent, '2026-10-28');
    expect(late.priorities.flatMap((p) => p.reasons).join(' ')).not.toMatch(/você informou|pediu foco/);
  });

  it('"entreguei fora do LEX": só trabalho a fazer; já entregue ou que saiu do LEX recebe 422; desfazer vale sempre', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const g2 = (await agent.get('/api/assignments')).body.items.find((a: { title: string }) => a.title === 'Projeto G2');
    const patch = (id: number, body: object) => agent.patch(`/api/assignments/${id}`).send(body);
    const first = (await patch(g2.id, { deliveredOutside: true })).body.deliveredOutsideAt;
    expect((await patch(g2.id, { deliveredOutside: true })).body.deliveredOutsideAt).toBe(first); // mantém o instante original
    // o LEX passa a mostrar como entregue: marcar de novo num trabalho assim é recusado, desfazer continua valendo
    t.db.prepare("update assignments set status = 'entregue' where id = ?").run(g2.id);
    expect((await patch(g2.id, { deliveredOutside: false })).body.deliveredOutsideAt).toBeNull();
    const again = await patch(g2.id, { deliveredOutside: true });
    expect(again.status).toBe(422);
    expect(again.body.error.message).toBe('Esse trabalho já consta como entregue no LEX.');
    // saiu do LEX
    t.db.prepare("update assignments set status = 'pendente', left_lex_at = '2026-10-20T10:00:00.000Z' where id = ?").run(g2.id);
    expect((await patch(g2.id, { deliveredOutside: true })).body.error.message).toMatch(/saiu do LEX/);
    // corpo vazio ou com campo que não é do aluno
    expect((await patch(g2.id, {})).status).toBe(422);
    expect((await patch(g2.id, { deliveredOutside: 'sim' })).status).toBe(422);
    // peso e entrega juntos
    t.db.prepare('update assignments set left_lex_at = null where id = ?').run(g2.id);
    const both = (await patch(g2.id, { weight: 30, deliveredOutside: true })).body;
    expect(both).toMatchObject({ weight: 30 });
    expect(both.deliveredOutsideAt).toEqual(expect.any(String));
  });

  it('limita a 20 ajustes valendo', async () => {
    const t = makeApp();
    const { agent, subjects } = await student(t);
    for (let i = 0; i < 20; i++) {
      const r = await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'prova', subjectId: subjects[0]!.id, date: '2026-11-0' + (1 + (i % 9)), title: `Prova ${i}` });
      expect(r.status).toBe(201);
    }
    const extra = await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'prova', subjectId: subjects[0]!.id, date: '2026-11-20', title: 'Mais uma' });
    expect(extra.status).toBe(422);
    expect(extra.body.error.message).toMatch(/20 ajustes/);
  });

  it('apagar o aluno apaga os ajustes (cascata) e a data inválida é recusada', async () => {
    const t = makeApp();
    const { agent, user, subjects } = await student(t);
    await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'foco', subjectId: subjects[0]!.id, until: '2026-10-27' });
    expect((await agent.get(`${ADJ}?today=2026-02-31`)).status).toBe(422);
    t.db.prepare('delete from users where id = ?').run(user.id);
    expect((t.db.prepare('select count(*) n from plan_adjustments').get() as { n: number }).n).toBe(0);
  });

  it('os ajustes valem também para "levar para as metas" e para o Tutor', async () => {
    const llm = new RecordingLlm();
    const t = makeApp({ llm });
    const { agent, subjects } = await student(t);
    await agent.put('/api/study-profile').send(answers());
    const ia = subjects.find((s) => s.name === 'Inteligência Artificial')!.id;
    await agent.post(`${ADJ}?today=${TODAY}`).send({ kind: 'prova', subjectId: ia, date: '2026-10-27', title: 'Prova 1' });
    const applied = (await agent.post('/api/study-plan/apply').send({ today: TODAY, date: '2026-10-26' })).body;
    expect(applied.created).toBeGreaterThan(0);
    const goals = (await agent.get('/api/goals?date=2026-10-26')).body.items as { description: string }[];
    expect(goals.some((g) => g.description.includes('Prova 1'))).toBe(true);

    // o Tutor recebe o mesmo plano que o aluno vê (com as sessões da prova)
    const thread = (await agent.post('/api/chats').send({})).body;
    await agent.post(`/api/chats/${thread.id}/messages`).send({ content: 'por onde começo?', today: TODAY }).buffer(true).parse(sseParser);
    expect(toPlainChat(renderTutorPrompt(llm.requests[0]!)).system).toMatch(/Simulado com tempo — Prova 1/);
  });
});

describe('peso informado (PATCH /assignments/:id)', () => {
  it('marca o peso como informado só quando o aluno o muda, mesmo que seja o valor padrão', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const g2 = (await agent.get('/api/assignments')).body.items[0];
    const informed = () => (t.db.prepare('select weight_informed w from assignments where id = ?').get(g2.id) as { w: number }).w;
    expect(informed()).toBe(0);
    await agent.patch(`/api/assignments/${g2.id}`).send({ weight: 1 });
    expect(informed()).toBe(1);
    // sincronizar de novo com a faculdade não desfaz o que o aluno informou
    t.clock.advance(60 * 60_000);
    await agent.post('/api/sync');
    await t.services.waitForSyncs();
    expect(informed()).toBe(1);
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
    const systemOf = (r: TutorRequest) => toPlainChat(renderTutorPrompt(r)).system;
    expect(summarizeStudy(llm.requests[0]!.study)).not.toHaveProperty('planToday');
    expect(systemOf(llm.requests[0]!)).not.toContain('Modelo de estudo do aluno');

    await agent.put('/api/study-profile').send(answers());
    t.clock.advance(10_000);
    await ask();
    const req = llm.requests[1]!;
    const system = systemOf(req);
    expect(system).toContain('Modelo de estudo do aluno (diagnóstico): Blocos de 25 min');
    expect(system).toContain('Plano de hoje:');
    expect(system).toMatch(/Projeto G2/);
    expect(summarizeStudy(req.study).planToday!.length).toBeGreaterThan(0);
    // o bloco de dados continua delimitado
    expect(system.indexOf('Plano de hoje:')).toBeLessThan(system.indexOf('</dados_do_aluno>'));
  });
});
