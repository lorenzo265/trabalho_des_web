import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DOMAINS, STUDY_ACTIONS_MAX, tutorActionSchema, tutorProposalInputSchema, type StudyActionInput } from '@edumind/contracts';
import { insert, one, openDb, type Db } from '../src/db/db';
import { applyStudyActions, StudyActionError } from '../src/modules/actions/apply';
import { insertUser } from '../src/modules/auth/users';
import { seedDemo } from '../src/seed/demo';
import { makeApp, signup } from './helpers';

const NOW = '2026-10-23T15:00:00.000Z';
const LATER = '2026-10-24T09:00:00.000Z';

/** Banco em memória com dois alunos, uma disciplina e um tópico para cada um. Sem HTTP. */
function world() {
  const db = openDb(':memory:');
  const student = (n: number) => {
    const u = insertUser(db, { name: `Aluno ${n}`, email: `a${n}@t.com`, passwordHash: 'x', createdAt: NOW });
    const subjectId = insert(db, `insert into subjects (user_id, name, color, source, created_at) values (?, 'BD', '#2563EB', 'manual', ?)`, u.id, NOW);
    const topicId = insert(db, 'insert into topics (subject_id, title, position) values (?, ?, 0)', subjectId, 'Normalização');
    return { userId: u.id, subjectId, topicId };
  };
  return { db, a: student(1), b: student(2) };
}

const goalCount = (db: Db) => one<{ n: number }>(db, 'select count(*) n from daily_goals')!.n;

function failure(fn: () => unknown): StudyActionError {
  try {
    fn();
  } catch (e) {
    if (e instanceof StudyActionError) return e;
    throw e;
  }
  throw new Error('esperava StudyActionError');
}

describe('ações de estudo (applyStudyActions)', () => {
  it('cria meta, diz o que mudou e grava o dono', () => {
    const { db, a } = world();
    const r = applyStudyActions(db, a.userId, [{ type: 'goal.create', subjectId: a.subjectId, goalDate: '2026-10-23', description: '  Ler cap. 3 ' }], { now: NOW });
    expect(r.changed).toEqual(['goals']);
    expect(r.results).toEqual([{ type: 'goal.create', id: expect.any(Number), outcome: 'created' }]);
    expect(one(db, 'select user_id, description, target_minutes from daily_goals where id = ?', r.results[0]!.id)).toEqual({
      user_id: a.userId,
      description: 'Ler cap. 3',
      target_minutes: null,
    });
  });

  it('disciplina, meta ou tópico de outro aluno = not_found, e nada é gravado', () => {
    const { db, a, b } = world();
    const mine = applyStudyActions(db, a.userId, [{ type: 'goal.create', subjectId: a.subjectId, goalDate: '2026-10-23', description: 'A' }], { now: NOW });
    const goalId = mine.results[0]!.id;
    const attempts: StudyActionInput[] = [
      { type: 'goal.create', subjectId: a.subjectId, goalDate: '2026-10-23', description: 'Roubo' },
      { type: 'goal.update', goalId, done: true },
      { type: 'topic.update', topicId: a.topicId, status: 'concluido' },
    ];
    for (const action of attempts) {
      expect(failure(() => applyStudyActions(db, b.userId, [action], { now: NOW }))).toMatchObject({ kind: 'not_found', index: 0 });
    }
    expect(goalCount(db)).toBe(1);
    expect(one(db, 'select done from daily_goals where id = ?', goalId)).toEqual({ done: 0 });
    expect(one(db, 'select status from topics where id = ?', a.topicId)).toEqual({ status: 'pendente' });
  });

  it('valida formato e data de calendário real (invalid)', () => {
    const { db, a } = world();
    expect(failure(() => applyStudyActions(db, a.userId, [{ type: 'goal.create', subjectId: a.subjectId, goalDate: '2026-02-30', description: 'X' }], { now: NOW })))
      .toMatchObject({ kind: 'invalid', message: 'Data inexistente.', index: 0 });
    expect(failure(() => applyStudyActions(db, a.userId, [{ type: 'goal.create', subjectId: a.subjectId, goalDate: 'amanhã', description: 'X' }], { now: NOW })))
      .toMatchObject({ kind: 'invalid', index: 0 });
    expect(failure(() => applyStudyActions(db, a.userId, [{ type: 'topic.update', topicId: a.topicId, dueDate: '2026-13-01' }], { now: NOW })))
      .toMatchObject({ kind: 'invalid', message: 'Prazo inexistente.' });
    // tipo desconhecido (ex.: apagar) não existe na interface
    const unknownType = [{ type: 'subject.delete', subjectId: a.subjectId }] as unknown as StudyActionInput[];
    expect(failure(() => applyStudyActions(db, a.userId, unknownType, { now: NOW }))).toMatchObject({ kind: 'invalid', index: 0 });
    const tooMany = Array.from({ length: STUDY_ACTIONS_MAX + 1 }, (_, i) => ({ type: 'goal.create' as const, subjectId: a.subjectId, goalDate: '2026-10-23', description: `M${i}` }));
    expect(failure(() => applyStudyActions(db, a.userId, tooMany, { now: NOW }))).toMatchObject({ kind: 'invalid', index: -1 });
    expect(goalCount(db)).toBe(0);
  });

  it('topic.create põe o tópico no fim da lista da disciplina e diz que mudou topics', () => {
    const { db, a, b } = world();
    const r = applyStudyActions(
      db,
      a.userId,
      [
        { type: 'topic.create', subjectId: a.subjectId, title: '  Índices ', dueDate: '2026-10-30' },
        { type: 'topic.create', subjectId: a.subjectId, title: 'Transações', notes: '' },
      ],
      { now: NOW },
    );
    expect(r.changed).toEqual(['topics']);
    expect(r.results.map((x) => x.outcome)).toEqual(['created', 'created']);
    const rows = db.prepare('select title, position, notes, due_date, status from topics where subject_id = ? order by position').all(a.subjectId);
    expect(rows).toEqual([
      { title: 'Normalização', position: 0, notes: null, due_date: null, status: 'pendente' },
      { title: 'Índices', position: 1, notes: null, due_date: '2026-10-30', status: 'pendente' },
      { title: 'Transações', position: 2, notes: null, due_date: null, status: 'pendente' },
    ]);
    // disciplina de outro aluno = not_found; prazo inexistente = invalid; nada é gravado
    expect(failure(() => applyStudyActions(db, b.userId, [{ type: 'topic.create', subjectId: a.subjectId, title: 'X' }], { now: NOW }))).toMatchObject({ kind: 'not_found', index: 0 });
    expect(failure(() => applyStudyActions(db, a.userId, [{ type: 'topic.create', subjectId: a.subjectId, title: 'X', dueDate: '2026-02-30' }], { now: NOW }))).toMatchObject({ kind: 'invalid', message: 'Prazo inexistente.' });
    expect(failure(() => applyStudyActions(db, a.userId, [{ type: 'topic.create', subjectId: a.subjectId, title: '   ' }], { now: NOW }))).toMatchObject({ kind: 'invalid' });
    expect(one(db, 'select count(*) n from topics where subject_id = ?', a.subjectId)).toEqual({ n: 3 });
  });

  it('changed usa só nomes da lista única de domínios', () => {
    const { db, a } = world();
    const r = applyStudyActions(
      db,
      a.userId,
      [
        { type: 'goal.create', subjectId: a.subjectId, goalDate: '2026-10-23', description: 'A' },
        { type: 'topic.create', subjectId: a.subjectId, title: 'Novo' },
        { type: 'topic.update', topicId: a.topicId, status: 'estudando' },
      ],
      { now: NOW },
    );
    expect(r.changed).toEqual(['goals', 'topics']);
    for (const d of r.changed) expect(DOMAINS).toContain(d);
  });

  it('lote é atômico: se a 3ª ação falha, as duas primeiras não ficam gravadas', () => {
    const { db, a, b } = world();
    const e = failure(() =>
      applyStudyActions(
        db,
        a.userId,
        [
          { type: 'goal.create', subjectId: a.subjectId, goalDate: '2026-10-23', description: 'A' },
          { type: 'topic.update', topicId: a.topicId, status: 'concluido' },
          { type: 'goal.create', subjectId: b.subjectId, goalDate: '2026-10-23', description: 'B' },
        ],
        { now: NOW },
      ),
    );
    expect(e).toMatchObject({ kind: 'not_found', index: 2 });
    expect(goalCount(db)).toBe(0);
    expect(one(db, 'select status, done_at from topics where id = ?', a.topicId)).toEqual({ status: 'pendente', done_at: null });
  });

  it('ifExists: skip não duplica (nem dentro do mesmo lote) e não conta como mudança', () => {
    const { db, a } = world();
    const g = { type: 'goal.create' as const, subjectId: a.subjectId, goalDate: '2026-10-26', description: 'Revisar', targetMinutes: 25, ifExists: 'skip' as const };
    const first = applyStudyActions(db, a.userId, [g, g], { now: NOW });
    expect(first.results.map((r) => r.outcome)).toEqual(['created', 'skipped']);
    expect(first.results[1]!.id).toBe(first.results[0]!.id);
    const again = applyStudyActions(db, a.userId, [g], { now: NOW });
    expect(again).toEqual({ results: [{ type: 'goal.create', id: first.results[0]!.id, outcome: 'skipped' }], changed: [] });
    // sem ifExists (padrão create) a rota de metas continua permitindo metas repetidas
    applyStudyActions(db, a.userId, [{ ...g, ifExists: undefined }], { now: NOW });
    expect(goalCount(db)).toBe(2);
  });

  it('done_at coerente em metas e tópicos (preenche, mantém, limpa)', () => {
    const { db, a } = world();
    const goalId = applyStudyActions(db, a.userId, [{ type: 'goal.create', subjectId: a.subjectId, goalDate: '2026-10-23', description: 'A' }], { now: NOW }).results[0]!.id;
    const both = (done: boolean, status: 'concluido' | 'estudando', now: string) =>
      applyStudyActions(db, a.userId, [{ type: 'goal.update', goalId, done }, { type: 'topic.update', topicId: a.topicId, status }], { now });
    const state = () => ({
      goal: one(db, 'select done, done_at from daily_goals where id = ?', goalId),
      topic: one(db, 'select status, done_at from topics where id = ?', a.topicId),
    });

    expect(both(true, 'concluido', NOW).changed).toEqual(['goals', 'topics']);
    expect(state()).toEqual({ goal: { done: 1, done_at: NOW }, topic: { status: 'concluido', done_at: NOW } });
    both(true, 'concluido', LATER); // concluir de novo mantém a data original
    expect(state()).toEqual({ goal: { done: 1, done_at: NOW }, topic: { status: 'concluido', done_at: NOW } });
    both(false, 'estudando', LATER); // reabrir limpa
    expect(state()).toEqual({ goal: { done: 0, done_at: null }, topic: { status: 'estudando', done_at: null } });
  });

  it('pode rodar dentro de outra transação (seed): erro de fora desfaz tudo', () => {
    const { db, a } = world();
    expect(() =>
      db.transaction(() => {
        applyStudyActions(db, a.userId, [{ type: 'goal.create', subjectId: a.subjectId, goalDate: '2026-10-23', description: 'A' }], { now: NOW });
        throw new Error('falha do seed');
      })(),
    ).toThrow('falha do seed');
    expect(goalCount(db)).toBe(0);
  });
});

describe('ações de estudo no seed de demonstração', () => {
  it('tópicos e metas do seed passam pelo módulo: posição = ordem, done_at no passado, metas feitas com done_at', async () => {
    const db = openDb(':memory:');
    const now = new Date('2026-10-23T15:00:00.000Z');
    await seedDemo(db, { now, admin: { email: 'admin@edumind.local', password: 'admin12345', name: 'Administrador' } });
    const topics = db
      .prepare(`select t.position, t.title, t.status, t.done_at from topics t join subjects s on s.id = t.subject_id where s.name = 'Inteligência Artificial' order by t.position`)
      .all() as { position: number; title: string; status: string; done_at: string | null }[];
    expect(topics.map((t) => t.position)).toEqual(topics.map((_, i) => i));
    expect(topics[0]).toMatchObject({ title: 'O que é IA', status: 'concluido' });
    expect(topics[0]!.done_at).toBe(new Date(now.getTime() - 10 * 86_400_000).toISOString());
    expect(topics[5]).toMatchObject({ title: 'Aprendizado supervisionado', status: 'estudando', done_at: null });
    expect(topics[6]).toMatchObject({ status: 'pendente', done_at: null });
    const goals = db.prepare('select done, done_at from daily_goals where description = ?').get('Estudar requisitos do Projeto G2');
    expect(goals).toEqual({ done: 1, done_at: now.toISOString() });
  });
});

describe('ações de estudo pela HTTP (erro de domínio → status)', () => {
  it('POST de tópico e disciplina alheia pelo requireSubject: mesmo código e formato de antes', async () => {
    const t = makeApp();
    const a = await signup(t.app);
    const b = await signup(t.app);
    const subject = (await a.agent.post('/api/subjects').send({ name: 'Física', color: '#2563EB' })).body;
    const created = await a.agent.post(`/api/subjects/${subject.id}/topics`).send({ title: 'Cinemática', dueDate: '2026-10-30' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ title: 'Cinemática', position: 0, dueDate: '2026-10-30', status: 'pendente' });
    const second = await a.agent.post(`/api/subjects/${subject.id}/topics`).send({ title: 'Dinâmica' });
    expect(second.body.position).toBe(1);

    const foreignPost = await b.agent.post(`/api/subjects/${subject.id}/topics`).send({ title: 'Roubo' });
    expect(foreignPost.status).toBe(404);
    expect(foreignPost.body).toEqual({ error: { code: 'not_found', message: 'Disciplina não encontrada.' } });
    // requireSubject (lança erro de domínio) em rotas que não usam o módulo
    const foreignGet = await b.agent.get(`/api/subjects/${subject.id}/topics`);
    expect(foreignGet.status).toBe(404);
    expect(foreignGet.body.error.code).toBe('not_found');
    expect((await b.agent.get('/api/subjects/9999')).status).toBe(404);
    expect((await a.agent.post(`/api/subjects/${subject.id}/topics`).send({ title: 'X', dueDate: '2026-02-30' })).status).toBe(422);
    expect((await a.agent.post(`/api/subjects/${subject.id}/topics`).send({ title: '' })).body.error.code).toBe('validation_error');
  });

  it('"Levar para as metas" não duplica e responde created/skipped como antes', async () => {
    const t = makeApp();
    const a = await signup(t.app);
    const subject = (await a.agent.post('/api/subjects').send({ name: 'Física', color: '#2563EB' })).body;
    await a.agent.post(`/api/subjects/${subject.id}/topics`).send({ title: 'Cinemática', dueDate: '2026-10-26' });
    const today = '2026-10-23';
    const first = await a.agent.post('/api/study-plan/apply').send({ today, date: '2026-10-25' });
    expect(first.status).toBe(200);
    const again = await a.agent.post('/api/study-plan/apply').send({ today, date: '2026-10-25' });
    expect(again.body).toEqual({ created: 0, skipped: first.body.created });
    expect((await a.agent.post('/api/study-plan/apply').send({ today, date: '2026-12-25' })).status).toBe(422);
  });


  it('data inexistente = 422 validation_error; disciplina alheia = 404 not_found', async () => {
    const t = makeApp();
    const a = await signup(t.app);
    const b = await signup(t.app);
    const subject = (await a.agent.post('/api/subjects').send({ name: 'Física', color: '#2563EB' })).body;
    const topic = (await a.agent.post(`/api/subjects/${subject.id}/topics`).send({ title: 'Cinemática' })).body;

    const bad = await a.agent.post('/api/goals').send({ subjectId: subject.id, goalDate: '2026-02-30', description: 'Ler' });
    expect(bad.status).toBe(422);
    expect(bad.body.error).toEqual({ code: 'validation_error', message: 'Data inexistente.' });
    expect((await a.agent.patch(`/api/topics/${topic.id}`).send({ dueDate: '2026-02-30' })).status).toBe(422);

    const foreign = await b.agent.post('/api/goals').send({ subjectId: subject.id, goalDate: '2026-10-23', description: 'Roubo' });
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('not_found');
  });
});

describe('recorte do Tutor IA (schema da ferramenta)', () => {
  it('aceita só criar meta, marcar/mover meta, status/prazo de tópico e entregue fora do LEX; recusa campo a mais', () => {
    expect(tutorActionSchema.safeParse({ type: 'goal.create', subjectId: 1, goalDate: '2026-10-23', description: 'Revisar' }).success).toBe(true);
    expect(tutorActionSchema.safeParse({ type: 'goal.update', goalId: 1, done: true }).success).toBe(true);
    expect(tutorActionSchema.safeParse({ type: 'topic.update', topicId: 1, status: 'estudando', dueDate: '2026-10-30' }).success).toBe(true);
    // fora do recorte: renomear meta, mudar anotações do tópico, ifExists, apagar
    expect(tutorActionSchema.safeParse({ type: 'goal.update', goalId: 1, description: 'outra' }).success).toBe(false);
    expect(tutorActionSchema.safeParse({ type: 'topic.update', topicId: 1, notes: 'x' }).success).toBe(false);
    expect(tutorActionSchema.safeParse({ type: 'goal.create', subjectId: 1, goalDate: '2026-10-23', description: 'R', ifExists: 'skip' }).success).toBe(false);
    expect(tutorActionSchema.safeParse({ type: 'subject.delete', subjectId: 1 }).success).toBe(false);
    expect(tutorActionSchema.safeParse({ type: 'topic.create', subjectId: 1, title: 'Novo' }).success).toBe(false);
    // "entreguei fora do LEX": só marcar, e nada além do id
    expect(tutorActionSchema.safeParse({ type: 'assignment.deliver', assignmentId: 1, delivered: true }).success).toBe(true);
    expect(tutorActionSchema.safeParse({ type: 'assignment.deliver', assignmentId: 1, delivered: false }).success).toBe(false);
    expect(tutorActionSchema.safeParse({ type: 'assignment.deliver', assignmentId: 1, delivered: true, grade: 10 }).success).toBe(false);
  });

  it('vira JSON Schema de ferramenta sem escrever o schema à mão', () => {
    const schema = z.toJSONSchema(tutorProposalInputSchema, { io: 'input' }) as unknown as { type: string; properties: { actions: { items: { oneOf?: unknown[]; anyOf?: unknown[] } } } };
    expect(schema.type).toBe('object');
    const variants = schema.properties.actions.items.oneOf ?? schema.properties.actions.items.anyOf;
    expect(variants).toHaveLength(4); // goal.create, goal.update, topic.update, assignment.deliver (topic.create fica de fora)
  });
});

describe('ação assignment.deliver ("entreguei fora do LEX")', () => {
  const withAssignment = () => {
    const w = world();
    const mk = (u: { userId: number; subjectId: number }, ext: string) =>
      insert(w.db, `insert into assignments (user_id, subject_id, external_id, title, due_date, status, updated_at) values (?, ?, ?, 'Projeto', '2026-10-30', 'pendente', ?)`, u.userId, u.subjectId, ext, NOW);
    return { ...w, mineId: mk(w.a, 'e1'), theirsId: mk(w.b, 'e2') };
  };
  const mark = (db: Db, id: number) => one<{ d: string | null }>(db, 'select delivered_outside_at d from assignments where id = ?', id)!.d;

  it('marca e desfaz a anotação, mantém o instante original e avisa o domínio "assignments"', () => {
    const { db, a, mineId } = withAssignment();
    const r = applyStudyActions(db, a.userId, [{ type: 'assignment.deliver', assignmentId: mineId, delivered: true }], { now: NOW });
    expect(r).toEqual({ results: [{ type: 'assignment.deliver', id: mineId, outcome: 'updated' }], changed: ['assignments'] });
    expect(mark(db, mineId)).toBe(NOW);
    const again = applyStudyActions(db, a.userId, [{ type: 'assignment.deliver', assignmentId: mineId, delivered: true }], { now: LATER });
    expect(again).toEqual({ results: [{ type: 'assignment.deliver', id: mineId, outcome: 'skipped' }], changed: [] });
    expect(mark(db, mineId)).toBe(NOW);
    applyStudyActions(db, a.userId, [{ type: 'assignment.deliver', assignmentId: mineId, delivered: false }], { now: LATER });
    expect(mark(db, mineId)).toBeNull();
  });

  it('trabalho de outro aluno = not_found; já entregue no LEX ou fora do LEX = invalid; nada é gravado', () => {
    const { db, a, b, mineId, theirsId } = withAssignment();
    expect(failure(() => applyStudyActions(db, a.userId, [{ type: 'assignment.deliver', assignmentId: theirsId, delivered: true }], { now: NOW }))).toMatchObject({ kind: 'not_found', index: 0 });
    expect(mark(db, theirsId)).toBeNull();
    db.prepare("update assignments set status = 'corrigido' where id = ?").run(mineId);
    expect(failure(() => applyStudyActions(db, a.userId, [{ type: 'assignment.deliver', assignmentId: mineId, delivered: true }], { now: NOW }))).toMatchObject({ kind: 'invalid', message: 'Esse trabalho já consta como entregue no LEX.' });
    db.prepare("update assignments set status = 'pendente', left_lex_at = ? where id = ?").run(NOW, mineId);
    expect(failure(() => applyStudyActions(db, a.userId, [{ type: 'assignment.deliver', assignmentId: mineId, delivered: true }], { now: NOW }))).toMatchObject({ kind: 'invalid', message: expect.stringMatching(/saiu do LEX/) });
    expect(b.userId).not.toBe(a.userId);
  });
});
