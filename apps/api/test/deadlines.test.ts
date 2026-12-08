import { describe, expect, it } from 'vitest';
import { LIMITS, daysUntil, deadlineUrgency, describeDeadline, dueLabel, openDeadlines } from '@edumind/contracts';
import { loadStudyData, renderStudyContext, summarizeStudy } from '../src/modules/chat/study-context';
import { planFor } from '../src/modules/plan/repo';
import { makeApp, signup } from './helpers';

/** Regras puras de prazo (packages/contracts/src/deadlines.ts): as mesmas no front e na API. */
describe('prazos (contrato puro)', () => {
  it('daysUntil conta dias de calendário, inclusive na virada de mês e de ano', () => {
    expect(daysUntil('2026-11-07', '2026-11-06')).toBe(1);
    expect(daysUntil('2026-11-06', '2026-11-06')).toBe(0);
    expect(daysUntil('2026-10-30', '2026-11-06')).toBe(-7);
    expect(daysUntil('2026-03-02', '2026-02-27')).toBe(3);
    expect(daysUntil('2027-01-01', '2026-12-31')).toBe(1);
  });

  it.each([
    [-8, 'stale'], [-7, 'overdue'], [-1, 'overdue'], [0, 'today'], [1, 'tomorrow'], [2, 'soon'], [3, 'soon'], [4, 'later'], [30, 'later'],
  ] as const)('%i dias → %s', (days, urgency) => expect(deadlineUrgency(days)).toBe(urgency));

  it.each([
    [0, 'hoje'], [1, 'amanhã'], [5, 'em 5 dias'], [-1, 'venceu ontem'], [-5, 'venceu há 5 dias'],
  ] as const)('rótulo para %i → %s', (days, label) => expect(dueLabel(days)).toBe(label));

  it('describeDeadline junta os três', () => {
    expect(describeDeadline('2026-11-04', '2026-11-06')).toEqual({ daysLeft: -2, urgency: 'overdue', label: 'venceu há 2 dias' });
  });

  it('openDeadlines: pendentes, sem os vencidos há mais de 7 dias, do prazo mais próximo ao mais distante', () => {
    const a = (id: number, dueDate: string, status = 'pendente') => ({ id, dueDate, status });
    const list = openDeadlines(
      [a(1, '2026-12-20'), a(2, '2026-09-01'), a(3, '2026-11-07'), a(4, '2026-10-30'), a(5, '2026-10-29'), a(6, '2026-11-06', 'entregue')],
      '2026-11-06',
    );
    expect(list.map((x) => x.id)).toEqual([4, 3, 1]);
  });
});

/**
 * Tutor, plano e lembretes precisam concordar sobre quais prazos importam hoje.
 * Caso real do LEX: trabalhos "Em atraso"/"Não enviado" chegam como `pendente` e ficam assim para sempre.
 */
describe('prazos: Tutor e plano enxergam o mesmo trabalho', () => {
  const TODAY = '2026-11-06';

  async function seed(extra: [string, string][] = []) {
    const t = makeApp();
    const { agent, user } = await signup(t.app);
    const subject = (await agent.post('/api/subjects').send({ name: 'Banco de Dados', color: '#2563EB' })).body;
    const insert = t.db.prepare(
      `insert into assignments (user_id, subject_id, external_id, title, due_date, status, grade, updated_at)
       values (?, ?, ?, ?, ?, 'pendente', null, 'x')`,
    );
    for (let i = 1; i <= 8; i++) insert.run(user.id, subject.id, `old-${i}`, `Lista antiga ${i}`, `2026-09-0${i}`);
    insert.run(user.id, subject.id, 'next', 'Prova final', '2026-11-07');
    for (const [title, due] of extra) insert.run(user.id, subject.id, title, title, due);
    return { t, user, subject };
  }

  const planTitles = (t: ReturnType<typeof makeApp>, userId: number) => planFor(t.db, userId, TODAY).days.flatMap((d) => d.items).map((i) => i.title);

  it('8 trabalhos perdidos há 2 meses não escondem o que vence amanhã', async () => {
    const { t, user, subject } = await seed();

    // O plano já via o trabalho de amanhã.
    expect(planTitles(t, user.id).some((title) => title.includes('Prova final'))).toBe(true);

    // O Tutor (visão geral e conversa da disciplina) passa a ver o mesmo trabalho.
    for (const scope of [null, subject.id]) {
      const d = loadStudyData(t.db, user.id, scope, TODAY);
      expect(d.assignments.map((a) => a.title)).toEqual(['Prova final']);
      expect(renderStudyContext(d)).toContain('Prova final — prazo 2026-11-07 (amanhã), pendente');
      expect(summarizeStudy(d).nextDue).toEqual({ title: 'Prova final', dueDate: '2026-11-07' });
      // Os antigos não voltam à lista; o Tutor só fica sabendo quantos são.
      expect(d.staleAssignments).toBe(8);
      expect(renderStudyContext(d)).toContain('8 trabalhos antigos ainda constam como pendentes');
      expect(renderStudyContext(d)).not.toContain('Lista antiga');
    }
  });

  it('na borda dos 7 dias de atraso, plano e Tutor decidem igual', async () => {
    const { t, user } = await seed([['Atrasado 7', '2026-10-30'], ['Atrasado 8', '2026-10-29']]);
    const plan = planTitles(t, user.id);
    const tutor = loadStudyData(t.db, user.id, null, TODAY).assignments.map((a) => a.title);

    expect(plan).toContain('Resolver o trabalho atrasado — Atrasado 7');
    expect(tutor).toContain('Atrasado 7');
    expect(plan.some((x) => x.includes('Atrasado 8'))).toBe(false);
    expect(tutor).not.toContain('Atrasado 8');
    // Atrasado 8 passou da janela: some das listas e entra na contagem (8 listas de setembro + ele).
    expect(loadStudyData(t.db, user.id, null, TODAY).staleAssignments).toBe(9);
  });
});

/** Limites de formulário: um valor só, em `LIMITS`, que a API e a tela leem. */
describe('limites compartilhados (LIMITS)', () => {
  it('a meta semanal vai de 30 min a 100 h, e a API recusa o que passa disso', async () => {
    expect(LIMITS.weeklyGoalMinutesMax).toBe(100 * 60);
    const t = makeApp();
    const { agent } = await signup(t.app);
    expect((await agent.patch('/api/me').send({ weeklyGoalMinutes: LIMITS.weeklyGoalMinutesMax })).status).toBe(200);
    expect((await agent.patch('/api/me').send({ weeklyGoalMinutes: LIMITS.weeklyGoalMinutesMax + 1 })).status).toBe(422);
    expect((await agent.patch('/api/me').send({ weeklyGoalMinutes: LIMITS.weeklyGoalMinutesMin - 1 })).status).toBe(422);
  });

  it('uma sessão de estudo passa de 12 h? A API recusa', async () => {
    const t = makeApp();
    const { agent } = await signup(t.app);
    const subject = (await agent.post('/api/subjects').send({ name: 'Redes', color: '#2563EB' })).body;
    const body = { subjectId: subject.id, startedAt: '2026-11-06T10:00:00.000Z', day: '2026-11-06' };
    expect((await agent.post('/api/study-sessions').send({ ...body, minutes: LIMITS.studyMinutesMax })).status).toBe(201);
    expect((await agent.post('/api/study-sessions').send({ ...body, minutes: LIMITS.studyMinutesMax + 1 })).status).toBe(422);
  });
});
