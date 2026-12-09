import { describe, expect, it } from 'vitest';
import { tutorActionSchema, type StudyPlan } from '@edumind/contracts';
import { insert, one, openDb, run } from '../src/db/db';
import { applyStudyActions, StudyActionError } from '../src/modules/actions/apply';
import { insertUser } from '../src/modules/auth/users';
import { createProposal } from '../src/modules/proposals';
import { makeApp, signup, type TestApp } from './helpers';

/** Meta com vínculo (ADR 0001, fase 3): a meta criada a partir do plano ou da IA sabe de qual tópico ou trabalho veio. */

const answers = {
  weeklyHours: 8, days: [1, 2, 3, 4, 5], period: 'noite', focus: 'medio', strategies: ['reler', 'grifar'], examPrep: 'vespera',
  assignmentStart: 'perto_do_prazo', selfCheck: 'familiar', hardSubjects: [], anxiety: 'nervoso', distraction: 'celular', practice: 'questoes', goal: 'passar',
};

const NOW = '2026-10-23T15:00:00.000Z';
const TODAY = '2026-10-23';

function world() {
  const db = openDb(':memory:');
  const student = (n: number) => {
    const u = insertUser(db, { name: `Aluno ${n}`, email: `a${n}@t.com`, passwordHash: 'x', createdAt: NOW });
    const subjectId = insert(db, `insert into subjects (user_id, name, color, source, created_at) values (?, 'BD', '#2563EB', 'manual', ?)`, u.id, NOW);
    const topicId = insert(db, 'insert into topics (subject_id, title, position) values (?, ?, 0)', subjectId, 'Normalização');
    const otherSubjectId = insert(db, `insert into subjects (user_id, name, color, source, created_at) values (?, 'Redes', '#2563EB', 'manual', ?)`, u.id, NOW);
    const otherTopicId = insert(db, 'insert into topics (subject_id, title, position) values (?, ?, 0)', otherSubjectId, 'TCP');
    const assignmentId = insert(
      db,
      `insert into assignments (user_id, subject_id, external_id, title, due_date, status, updated_at) values (?, ?, ?, 'Projeto G2', '2026-10-30', 'pendente', ?)`,
      u.id, subjectId, `e${n}`, NOW,
    );
    return { userId: u.id, subjectId, topicId, otherTopicId, assignmentId };
  };
  return { db, a: student(1), b: student(2) };
}

const goal = (db: ReturnType<typeof openDb>, id: number) =>
  one<{ topic_id: number | null; assignment_id: number | null }>(db, 'select topic_id, assignment_id from daily_goals where id = ?', id)!;

describe('goal.create com vínculo (ação de estudo)', () => {
  it('grava o tópico e o trabalho da meta', () => {
    const { db, a } = world();
    const [r] = applyStudyActions(
      db, a.userId,
      [{ type: 'goal.create', subjectId: a.subjectId, goalDate: TODAY, description: 'Estudar', topicId: a.topicId, assignmentId: a.assignmentId }],
      { now: NOW },
    ).results;
    expect(goal(db, r!.id)).toEqual({ topic_id: a.topicId, assignment_id: a.assignmentId });
  });

  it('sem vínculo continua valendo (campos nulos)', () => {
    const { db, a } = world();
    const [r] = applyStudyActions(db, a.userId, [{ type: 'goal.create', subjectId: a.subjectId, goalDate: TODAY, description: 'Estudar' }], { now: NOW }).results;
    expect(goal(db, r!.id)).toEqual({ topic_id: null, assignment_id: null });
  });

  it('tópico ou trabalho de outro aluno = not_found, e nada é gravado', () => {
    const { db, a, b } = world();
    const create = (extra: object) => () =>
      applyStudyActions(db, a.userId, [{ type: 'goal.create', subjectId: a.subjectId, goalDate: TODAY, description: 'Estudar', ...extra }], { now: NOW });
    for (const extra of [{ topicId: b.topicId }, { assignmentId: b.assignmentId }, { topicId: 99999 }]) {
      expect(create(extra)).toThrow(StudyActionError);
      expect(create(extra)).toThrow(/não encontrad/);
    }
    // Tópico do próprio aluno, mas de outra disciplina: também recusado.
    expect(create({ topicId: a.otherTopicId })).toThrow(/não encontrad/);
    expect(one<{ n: number }>(db, 'select count(*) n from daily_goals')!.n).toBe(0);
  });

  it('se o tópico for apagado, a meta fica, sem o vínculo', () => {
    const { db, a } = world();
    const [r] = applyStudyActions(db, a.userId, [{ type: 'goal.create', subjectId: a.subjectId, goalDate: TODAY, description: 'Estudar', topicId: a.topicId }], { now: NOW }).results;
    run(db, 'delete from topics where id = ?', a.topicId);
    expect(goal(db, r!.id)).toEqual({ topic_id: null, assignment_id: null });
  });

  it('com vínculo, ifExists skip reconhece a meta mesmo com outra descrição; sem vínculo, só a descrição igual', () => {
    const { db, a } = world();
    const act = (description: string, extra: object = {}) =>
      applyStudyActions(db, a.userId, [{ type: 'goal.create', subjectId: a.subjectId, goalDate: TODAY, description, ifExists: 'skip', ...extra }], { now: NOW }).results[0]!;
    const first = act('Estudar Normalização (30 min)', { topicId: a.topicId });
    expect(first.outcome).toBe('created');
    expect(act('Revisar Normalização', { topicId: a.topicId })).toEqual({ type: 'goal.create', id: first.id, outcome: 'skipped' });
    expect(act('Estudar Normalização (30 min)').outcome).toBe('skipped'); // meta antiga, sem vínculo: pela descrição
    expect(act('Outra coisa').outcome).toBe('created');
  });
});

describe('o Tutor propõe meta com tópico', () => {
  const propose = (db: ReturnType<typeof openDb>, userId: number, action: object) =>
    createProposal(db, { userId, threadId: null, kind: 'study_actions', input: { summary: 'Uma meta.', actions: [action] } }, { now: NOW, today: TODAY });

  it('aceita topicId opcional, de um tópico do aluno; o de outro aluno é recusado antes do cartão', () => {
    const { db, a, b } = world();
    const base = { type: 'goal.create', subjectId: a.subjectId, goalDate: TODAY, description: 'Revisar' };
    expect(propose(db, a.userId, { ...base, topicId: a.topicId }).status).toBe('pending');
    expect(propose(db, a.userId, base).status).toBe('pending');
    expect(() => propose(db, a.userId, { ...base, topicId: b.topicId })).toThrow(/tópico/);
    expect(() => propose(db, a.userId, { ...base, topicId: a.otherTopicId })).toThrow(/tópico/); // de outra disciplina
  });

  it('o contrato da IA tem topicId, mas não assignmentId (vínculo com trabalho é só do plano)', () => {
    const base = { type: 'goal.create', subjectId: 1, goalDate: TODAY, description: 'Revisar' };
    expect(tutorActionSchema.safeParse({ ...base, topicId: 3 }).success).toBe(true);
    expect(tutorActionSchema.safeParse({ ...base, assignmentId: 3 }).success).toBe(false);
  });
});

describe('POST /study-plan/apply copia o vínculo do plano', () => {
  async function student(t: TestApp) {
    const s = await signup(t.app);
    expect((await s.agent.post('/api/sync')).status).toBe(202);
    await t.services.waitForSyncs();
    expect((await s.agent.put('/api/study-profile').send(answers)).status).toBe(200);
    return s;
  }
  const planDay = async (agent: Awaited<ReturnType<typeof student>>['agent'], date: string) => {
    const plan = (await agent.get(`/api/study-plan?today=${TODAY}`)).body as StudyPlan;
    return plan.days.find((d) => d.date === date)!;
  };

  it('a meta leva o tópico e o trabalho do item, e a tela de metas devolve os títulos', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const subject = (await agent.get('/api/subjects')).body.items[0] as { id: number };
    const topic = (await agent.post(`/api/subjects/${subject.id}/topics`).send({ title: 'Busca em largura' })).body;
    await agent.patch(`/api/topics/${topic.id}`).send({ dueDate: '2026-10-28' });
    const date = TODAY; // o Projeto G2 vence hoje: item do plano ligado ao trabalho
    const day = await planDay(agent, date);
    const linked = day.items.filter((i) => i.topicId !== null || i.assignmentId !== null);
    expect(linked.length).toBeGreaterThan(0);

    await agent.post('/api/study-plan/apply').send({ today: TODAY, date });
    const goals = (await agent.get(`/api/goals?date=${date}`)).body.items as { description: string; topicId: number | null; topicTitle: string | null; assignmentId: number | null; assignmentTitle: string | null }[];
    for (const item of day.items) {
      const g = goals.find((x) => x.description === item.title)!;
      expect(g, item.title).toBeDefined();
      expect(g.topicId).toBe(item.topicId);
      expect(g.assignmentId).toBe(item.assignmentId);
      if (item.topicId !== null) expect(g.topicTitle).toBeTruthy();
      else expect(g.topicTitle).toBeNull();
      if (item.assignmentId !== null) expect(g.assignmentTitle).toBeTruthy();
      else expect(g.assignmentTitle).toBeNull();
    }
  });

  it('a deduplicação usa o vínculo: renomear a meta não faz o plano criá-la de novo', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const date = TODAY; // o Projeto G2 vence hoje: item do plano ligado ao trabalho
    const day = await planDay(agent, date);
    const linked = day.items.filter((i) => i.topicId !== null || i.assignmentId !== null);
    expect(linked.length).toBeGreaterThan(0);

    const first = (await agent.post('/api/study-plan/apply').send({ today: TODAY, date })).body;
    expect(first.created).toBe(day.items.length);
    const goals = (await agent.get(`/api/goals?date=${date}`)).body.items as { id: number; topicId: number | null; assignmentId: number | null }[];
    for (const g of goals.filter((x) => x.topicId !== null || x.assignmentId !== null)) {
      expect((await agent.patch(`/api/goals/${g.id}`).send({ description: 'Escrevi do meu jeito' })).status).toBe(200);
    }
    const second = (await agent.post('/api/study-plan/apply').send({ today: TODAY, date })).body;
    expect(second).toEqual({ created: 0, skipped: day.items.length });
  });

  it('item do plano ligado a um tópico leva o tópico, e a meta mostra o título dele', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const subject = (await agent.get('/api/subjects')).body.items[0] as { id: number };
    const topic = (await agent.post(`/api/subjects/${subject.id}/topics`).send({ title: 'Busca em largura', dueDate: '2026-10-28' })).body;
    const plan = (await agent.get(`/api/study-plan?today=${TODAY}`)).body as StudyPlan;
    const day = plan.days.find((d) => d.items.some((i) => i.topicId === topic.id));
    expect(day, 'o plano deveria ter uma tarefa do tópico').toBeDefined();

    await agent.post('/api/study-plan/apply').send({ today: TODAY, date: day!.date });
    const goals = (await agent.get(`/api/goals?date=${day!.date}`)).body.items as { topicId: number | null; topicTitle: string | null }[];
    expect(goals.filter((g) => g.topicId === topic.id).map((g) => g.topicTitle)).toEqual(['Busca em largura']);
  });
});
