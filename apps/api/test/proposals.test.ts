import { proposalConfirmResponseSchema, proposalListSchema, proposalSchema, PROPOSAL_TTL_HOURS } from '@edumind/contracts';
import { describe, expect, it } from 'vitest';
import { DAY, HOUR } from '../src/clock';
import { insert, one, openDb, run, type Db } from '../src/db/db';
import { DomainError } from '../src/lib/errors';
import { insertUser } from '../src/modules/auth/users';
import { confirmProposal, createProposal, getProposal, listProposals, proposalRefs, rejectProposal } from '../src/modules/proposals';
import { loadStudentSituation } from '../src/modules/situation';
import { device, makeApp, signup, T0 } from './helpers';

/**
 * Propostas da IA testadas pelo módulo, SEM HTTP (banco em memória), e depois pelas rotas.
 * 23/10/2026 é uma sexta-feira.
 */

const NOW = '2026-10-23T15:00:00.000Z';
const TODAY = '2026-10-23';
const clock = (now = NOW, today = TODAY) => ({ now, today });
const later = (ms: number) => new Date(new Date(NOW).getTime() + ms).toISOString();

function world() {
  const db = openDb(':memory:');
  const student = (n: number) => {
    const u = insertUser(db, { name: `Aluno ${n}`, email: `a${n}@t.com`, passwordHash: 'x', createdAt: NOW });
    const subjectId = insert(db, `insert into subjects (user_id, name, color, source, created_at) values (?, 'Banco de Dados', '#2563EB', 'manual', ?)`, u.id, NOW);
    const topicId = insert(db, 'insert into topics (subject_id, title, position) values (?, ?, 0)', subjectId, 'Normalização');
    const goalId = insert(db, 'insert into daily_goals (user_id, subject_id, goal_date, description) values (?, ?, ?, ?)', u.id, subjectId, TODAY, 'Ler o capítulo 3');
    const threadId = insert(db, 'insert into chat_threads (user_id, subject_id, title, created_at, updated_at) values (?, ?, null, ?, ?)', u.id, subjectId, NOW, NOW);
    const assignmentId = insert(
      db,
      `insert into assignments (user_id, subject_id, external_id, title, due_date, status, updated_at) values (?, ?, ?, 'Projeto G2', '2026-10-30', 'pendente', ?)`,
      u.id, subjectId, `e${n}`, NOW,
    );
    return { userId: u.id, subjectId, topicId, goalId, threadId, assignmentId };
  };
  return { db, a: student(1), b: student(2) };
}
type World = ReturnType<typeof world>;
type Student = World['a'];

const statusOf = (db: Db, id: number) => one<{ status: string; error: string | null; decided_at: string | null }>(db, 'select status, error, decided_at from proposals where id = ?', id)!;
const topicStatus = (db: Db, id: number) => one<{ status: string }>(db, 'select status from topics where id = ?', id)!.status;
const goalCount = (db: Db) => one<{ n: number }>(db, 'select count(*) n from daily_goals')!.n;

const doneTopic = (s: Student, summary = 'Marcar Normalização como concluído.') => ({
  kind: 'study_actions' as const,
  input: { summary, actions: [{ type: 'topic.update', topicId: s.topicId, status: 'concluido' }] },
});
const exam = (s: Student, over: Record<string, unknown> = {}) => ({
  kind: 'plan_adjustment' as const,
  input: { summary: 'Prova de BD na sexta.', adjustment: { kind: 'prova', subjectId: s.subjectId, date: '2026-10-30', title: 'Prova 1', ...over } },
});

const create = (w: World, s: Student, p: { kind: 'study_actions' | 'plan_adjustment'; input: unknown }, c = clock()) =>
  createProposal(w.db, { userId: s.userId, threadId: s.threadId, ...p }, c);

function failure(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error('esperava uma falha');
}
const invalid = (fn: () => unknown, message?: RegExp) => {
  const e = failure(fn);
  expect(e).toBeInstanceOf(DomainError);
  expect(e).toMatchObject({ kind: 'invalid' });
  if (message) expect((e as Error).message).toMatch(message);
};

describe('propostas: criar', () => {
  it('grava como pendente por 24 h, com a conversa, e descreve o que vai mudar (linhas do servidor)', () => {
    const w = world();
    const p = create(w, w.a, doneTopic(w.a));
    expect(proposalSchema.safeParse(p).success).toBe(true);
    expect(p).toMatchObject({
      threadId: w.a.threadId,
      kind: 'study_actions',
      summary: 'Marcar Normalização como concluído.',
      status: 'pending',
      createdAt: NOW,
      expiresAt: later(PROPOSAL_TTL_HOURS * HOUR),
      decidedAt: null,
      error: null,
      changed: [],
    });
    expect(p.details).toEqual(['Marcar o tópico "Normalização" como concluído.']);
    expect(topicStatus(w.db, w.a.topicId)).toBe('pendente'); // propor não aplica
  });

  it('meta nova: descreve disciplina e dia; várias ações numa proposta só', () => {
    const w = world();
    const p = create(w, w.a, {
      kind: 'study_actions',
      input: {
        summary: 'Uma meta e um adiamento.',
        actions: [
          { type: 'goal.create', subjectId: w.a.subjectId, goalDate: '2026-10-24', description: 'Revisar joins', targetMinutes: 30 },
          { type: 'goal.update', goalId: w.a.goalId, goalDate: '2026-10-25' },
        ],
      },
    });
    expect(p.details).toEqual([
      'Criar a meta "Revisar joins" (Banco de Dados) para sábado 24/10, 30 min.',
      'Mudar a meta "Ler o capítulo 3" para domingo 25/10.',
    ]);
  });

  it('recusa formato inválido: ação fora da lista, campo a mais, lista vazia, resumo vazio, mais de 10 ações', () => {
    const w = world();
    const tryIt = (input: unknown) => invalid(() => create(w, w.a, { kind: 'study_actions', input }));
    tryIt({ summary: 'x', actions: [{ type: 'topic.delete', topicId: w.a.topicId }] });
    tryIt({ summary: 'x', actions: [{ type: 'topic.update', topicId: w.a.topicId, title: 'Reescrito pela IA' }] }); // não reescreve o texto do aluno
    tryIt({ summary: 'x', actions: [{ type: 'goal.create', subjectId: w.a.subjectId, goalDate: TODAY, description: 'a', ifExists: 'skip' }] });
    tryIt({ summary: 'x', actions: [] });
    tryIt({ summary: '   ', actions: [{ type: 'topic.update', topicId: w.a.topicId, status: 'concluido' }] });
    tryIt({ summary: 'x', actions: Array.from({ length: 11 }, () => ({ type: 'topic.update', topicId: w.a.topicId, status: 'concluido' })) });
    tryIt(undefined);
    tryIt('texto solto');
    expect(one(w.db, 'select count(*) n from proposals')).toEqual({ n: 0 });
  });

  it('metas só de hoje até hoje + 6, e a data tem que existir', () => {
    const w = world();
    const goal = (goalDate: string) => ({
      kind: 'study_actions' as const,
      input: { summary: 'Meta.', actions: [{ type: 'goal.create', subjectId: w.a.subjectId, goalDate, description: 'Estudar' }] },
    });
    expect(create(w, w.a, goal('2026-10-23')).status).toBe('pending');
    expect(create(w, w.a, goal('2026-10-29')).status).toBe('pending'); // hoje + 6
    invalid(() => create(w, w.a, goal('2026-10-30')), /hoje até daqui a 6 dias/); // hoje + 7
    invalid(() => create(w, w.a, goal('2026-10-22')), /hoje até daqui a 6 dias/); // ontem
    invalid(() => create(w, w.a, goal('2026-02-30')), /não existe/);
    // Mover uma meta existente segue a mesma janela.
    invalid(() =>
      create(w, w.a, { kind: 'study_actions', input: { summary: 'Mover.', actions: [{ type: 'goal.update', goalId: w.a.goalId, goalDate: '2026-11-15' }] } }),
    );
  });

  it('ids de outro aluno ou que não existem são recusados (disciplina, meta, tópico, trabalho)', () => {
    const w = world();
    const study = (action: Record<string, unknown>) => ({ kind: 'study_actions' as const, input: { summary: 'x', actions: [action] } });
    invalid(() => create(w, w.a, study({ type: 'goal.create', subjectId: w.b.subjectId, goalDate: TODAY, description: 'Roubo' })), /disciplina/);
    invalid(() => create(w, w.a, study({ type: 'goal.update', goalId: w.b.goalId, done: true })), /meta/);
    invalid(() => create(w, w.a, study({ type: 'topic.update', topicId: w.b.topicId, status: 'concluido' })), /tópico/);
    invalid(() => create(w, w.a, study({ type: 'topic.update', topicId: 99999, status: 'concluido' })), /tópico/);
    invalid(() => create(w, w.a, study({ type: 'topic.update', topicId: w.a.topicId })), /não muda nada/);
    invalid(() => create(w, w.a, exam(w.a, { subjectId: w.b.subjectId })), /disciplina/);
    invalid(() => create(w, w.a, study({ type: 'assignment.deliver', assignmentId: w.b.assignmentId, delivered: true })), /trabalho/);
    invalid(() => create(w, w.a, study({ type: 'assignment.deliver', assignmentId: 99999, delivered: true })), /trabalho/);
  });

  it('"entreguei fora do LEX": o cartão diz o que vai acontecer; só trabalho a fazer, só marcar (nunca desfazer pelo Tutor)', () => {
    const w = world();
    const deliver = (s: Student, over: Record<string, unknown> = {}) => ({
      kind: 'study_actions' as const,
      input: { summary: 'Entregou por e-mail.', actions: [{ type: 'assignment.deliver', assignmentId: s.assignmentId, delivered: true, ...over }] },
    });
    const p = create(w, w.a, deliver(w.a));
    expect(p.details).toEqual(['Marcar "Projeto G2" (Banco de Dados) como entregue fora do LEX.']);
    invalid(() => create(w, w.a, deliver(w.a, { delivered: false })), /./); // desfazer não é do Tutor
    invalid(() => create(w, w.a, deliver(w.a, { grade: 10 })), /./); // campo a mais
    run(w.db, "update assignments set status = 'entregue' where id = ?", w.a.assignmentId);
    invalid(() => create(w, w.a, deliver(w.a)), /já consta como entregue/);
    run(w.db, "update assignments set status = 'pendente', left_lex_at = ? where id = ?", NOW, w.a.assignmentId);
    invalid(() => create(w, w.a, deliver(w.a)), /saiu do LEX/);
  });

  it('a conversa tem que ser do aluno', () => {
    const w = world();
    const e = failure(() => createProposal(w.db, { userId: w.a.userId, threadId: w.b.threadId, ...doneTopic(w.a) }, clock()));
    expect(e).toMatchObject({ kind: 'not_found' });
  });

  it('ajuste do plano: valida com as regras do plano (data, janela de 60 dias) e não repete um ajuste que já vale', () => {
    const w = world();
    expect(create(w, w.a, exam(w.a)).details).toEqual(['Ajuste do plano: Prova: Prova 1 (Banco de Dados), sexta 30/10.']);
    expect(create(w, w.a, exam(w.a, { date: '2026-10-29', title: 'Prova de Banco de Dados' })).details).toEqual(['Ajuste do plano: Prova de Banco de Dados, quinta 29/10.']);
    invalid(() => create(w, w.a, exam(w.a, { date: '2026-10-20' })), /já passou/);
    invalid(() => create(w, w.a, exam(w.a, { date: '2027-03-01' })), /60 dias/);
    invalid(() => create(w, w.a, { kind: 'plan_adjustment', input: { summary: 'x', adjustment: { kind: 'tempo', weeklyMinutes: 60, from: '2026-10-23', until: '2026-12-31' } } }), /até 14 dias/);
    invalid(() => create(w, w.a, { kind: 'plan_adjustment', input: { summary: 'x', adjustment: { kind: 'nota', value: 10 } } }));
    // Já valendo (confirmado antes): a segunda proposta igual é recusada.
    const first = create(w, w.a, exam(w.a));
    confirmProposal(w.db, w.a.userId, first.id, clock());
    invalid(() => create(w, w.a, exam(w.a)), /já está valendo/);
  });
});

describe('propostas: confirmar', () => {
  it('ações de estudo: aplica pelo caminho único, diz o que mudou e grava o resultado', () => {
    const w = world();
    const p = create(w, w.a, doneTopic(w.a));
    const out = confirmProposal(w.db, w.a.userId, p.id, clock(later(60_000)));
    expect(out.changed).toEqual(['topics']);
    expect(out.proposal).toMatchObject({ id: p.id, status: 'applied', decidedAt: later(60_000), changed: ['topics'], error: null });
    expect(proposalConfirmResponseSchema.safeParse(out).success).toBe(true);
    expect(topicStatus(w.db, w.a.topicId)).toBe('concluido');
    expect(one(w.db, 'select done_at from topics where id = ?', w.a.topicId)).toEqual({ done_at: later(60_000) });
    expect(JSON.parse(one<{ result: string }>(w.db, 'select result from proposals where id = ?', p.id)!.result)).toMatchObject({
      changed: ['topics'],
      results: [{ type: 'topic.update', id: w.a.topicId, outcome: 'updated' }],
    });
  });

  it('metas e tópicos juntos: changed lista cada domínio uma vez', () => {
    const w = world();
    const p = create(w, w.a, {
      kind: 'study_actions',
      input: {
        summary: 'Três mudanças.',
        actions: [
          { type: 'goal.create', subjectId: w.a.subjectId, goalDate: '2026-10-24', description: 'Revisar joins' },
          { type: 'goal.update', goalId: w.a.goalId, done: true },
          { type: 'topic.update', topicId: w.a.topicId, status: 'estudando' },
        ],
      },
    });
    expect(confirmProposal(w.db, w.a.userId, p.id, clock()).changed.sort()).toEqual(['goals', 'topics']);
    expect(goalCount(w.db)).toBe(3); // 1 do aluno A + 1 nova + 1 do aluno B
    expect(one(w.db, 'select done from daily_goals where id = ?', w.a.goalId)).toEqual({ done: 1 });
  });

  it('ajuste do plano: grava com origem "tutor" e responde plan_adjustments', () => {
    const w = world();
    const p = create(w, w.a, exam(w.a));
    const out = confirmProposal(w.db, w.a.userId, p.id, clock());
    expect(out.changed).toEqual(['plan_adjustments']);
    expect(one(w.db, 'select source, ends_on, payload from plan_adjustments where user_id = ?', w.a.userId)).toEqual({
      source: 'tutor',
      ends_on: '2026-10-30',
      payload: JSON.stringify({ kind: 'prova', subjectId: w.a.subjectId, date: '2026-10-30', title: 'Prova 1' }),
    });
  });

  it('clique duplo: a segunda confirmação é 409 e nada é aplicado duas vezes', () => {
    const w = world();
    const p = create(w, w.a, {
      kind: 'study_actions',
      input: { summary: 'Meta.', actions: [{ type: 'goal.create', subjectId: w.a.subjectId, goalDate: '2026-10-24', description: 'Revisar joins' }] },
    });
    confirmProposal(w.db, w.a.userId, p.id, clock());
    expect(failure(() => confirmProposal(w.db, w.a.userId, p.id, clock()))).toMatchObject({ status: 409 });
    expect(goalCount(w.db)).toBe(3);
    expect(statusOf(w.db, p.id).status).toBe('applied');
  });

  it('vencida (24 h): 410, a proposta fica "expired" e nada é aplicado', () => {
    const w = world();
    const p = create(w, w.a, doneTopic(w.a));
    const justBefore = clock(later(24 * HOUR - 1000));
    expect(getProposal(w.db, w.a.userId, p.id, justBefore).status).toBe('pending');
    const e = failure(() => confirmProposal(w.db, w.a.userId, p.id, clock(later(DAY + 1000))));
    expect(e).toMatchObject({ status: 410, code: 'proposal_expired' });
    expect(statusOf(w.db, p.id).status).toBe('expired');
    expect(topicStatus(w.db, w.a.topicId)).toBe('pendente');
    expect(failure(() => confirmProposal(w.db, w.a.userId, p.id, clock(later(DAY + 2000))))).toMatchObject({ status: 410 });
    expect(failure(() => rejectProposal(w.db, w.a.userId, p.id, clock(later(DAY + 2000))))).toMatchObject({ status: 410 });
  });

  it('a lista já mostra as vencidas como expired, sem precisar confirmar', () => {
    const w = world();
    const p = create(w, w.a, doneTopic(w.a));
    const items = listProposals(w.db, w.a.userId, w.a.threadId, clock(later(2 * DAY)));
    expect(items.map((i) => [i.id, i.status])).toEqual([[p.id, 'expired']]);
    expect(proposalListSchema.safeParse({ items }).success).toBe(true);
  });

  it('confere tudo de novo: se o tópico sumiu depois da proposta, vira "failed" (422) e o lote inteiro é desfeito', () => {
    const w = world();
    const p = create(w, w.a, {
      kind: 'study_actions',
      input: {
        summary: 'Meta e tópico.',
        actions: [
          { type: 'goal.create', subjectId: w.a.subjectId, goalDate: '2026-10-24', description: 'Revisar joins' },
          { type: 'topic.update', topicId: w.a.topicId, status: 'concluido' },
        ],
      },
    });
    run(w.db, 'delete from topics where id = ?', w.a.topicId);
    const e = failure(() => confirmProposal(w.db, w.a.userId, p.id, clock()));
    expect(e).toMatchObject({ status: 422, code: 'proposal_failed', message: expect.stringMatching(/tópico/) });
    expect(statusOf(w.db, p.id)).toMatchObject({ status: 'failed', error: expect.stringMatching(/tópico/) });
    expect(goalCount(w.db)).toBe(2); // a meta nova da primeira ação não ficou
    // Não dá para tentar de novo uma proposta que falhou.
    expect(failure(() => confirmProposal(w.db, w.a.userId, p.id, clock()))).toMatchObject({ status: 409 });
    expect(getProposal(w.db, w.a.userId, p.id, clock())).toMatchObject({ status: 'failed', changed: [], error: expect.stringMatching(/tópico/) });
  });

  it('a janela de datas é conferida de novo ao confirmar (meta para hoje confirmada no dia seguinte)', () => {
    const w = world();
    const p = create(w, w.a, {
      kind: 'study_actions',
      input: { summary: 'Meta.', actions: [{ type: 'goal.create', subjectId: w.a.subjectId, goalDate: '2026-10-23', description: 'Hoje' }] },
    });
    const e = failure(() => confirmProposal(w.db, w.a.userId, p.id, clock(later(10 * HOUR), '2026-10-24')));
    expect(e).toMatchObject({ status: 422 });
    expect(statusOf(w.db, p.id).status).toBe('failed');
  });

  it('confirmar "entreguei fora do LEX" grava a anotação no trabalho; o LEX continua dono do status', () => {
    const w = world();
    const p = create(w, w.a, { kind: 'study_actions', input: { summary: 'Entregou.', actions: [{ type: 'assignment.deliver', assignmentId: w.a.assignmentId, delivered: true }] } });
    const out = confirmProposal(w.db, w.a.userId, p.id, clock());
    expect(out.changed).toEqual(['assignments']);
    expect(one(w.db, 'select status, delivered_outside_at d from assignments where id = ?', w.a.assignmentId)).toEqual({ status: 'pendente', d: NOW });
    expect(one(w.db, 'select delivered_outside_at d from assignments where id = ?', w.b.assignmentId)).toEqual({ d: null });
  });

  it('trabalho que o LEX passou a mostrar como entregue entre a proposta e a confirmação: failed (422) e nada gravado', () => {
    const w = world();
    const p = create(w, w.a, { kind: 'study_actions', input: { summary: 'Entregou.', actions: [{ type: 'assignment.deliver', assignmentId: w.a.assignmentId, delivered: true }] } });
    run(w.db, "update assignments set status = 'entregue' where id = ?", w.a.assignmentId);
    expect(failure(() => confirmProposal(w.db, w.a.userId, p.id, clock()))).toMatchObject({ status: 422, message: expect.stringMatching(/entregue/) });
    expect(statusOf(w.db, p.id).status).toBe('failed');
    expect(one(w.db, 'select delivered_outside_at d from assignments where id = ?', w.a.assignmentId)).toEqual({ d: null });
  });

  it('ajuste que deixou de valer entre a proposta e a confirmação: failed (422)', () => {
    const w = world();
    const p = create(w, w.a, exam(w.a));
    run(w.db, 'delete from subjects where id = ?', w.a.subjectId); // a disciplina sumiu
    expect(failure(() => confirmProposal(w.db, w.a.userId, p.id, clock()))).toMatchObject({ status: 422 });
    expect(statusOf(w.db, p.id).status).toBe('failed');
    expect(one(w.db, 'select count(*) n from plan_adjustments')).toEqual({ n: 0 });
  });
});

describe('propostas: recusar e dono', () => {
  it('recusar não aplica nada, e depois não dá para confirmar (409) nem recusar de novo (409)', () => {
    const w = world();
    const p = create(w, w.a, doneTopic(w.a));
    expect(rejectProposal(w.db, w.a.userId, p.id, clock(later(1000)))).toMatchObject({ status: 'rejected', decidedAt: later(1000), changed: [] });
    expect(topicStatus(w.db, w.a.topicId)).toBe('pendente');
    expect(failure(() => confirmProposal(w.db, w.a.userId, p.id, clock()))).toMatchObject({ status: 409 });
    expect(failure(() => rejectProposal(w.db, w.a.userId, p.id, clock()))).toMatchObject({ status: 409 });
  });

  it('proposta de outro aluno: not found para ler, confirmar e recusar; a lista da conversa dele não aparece', () => {
    const w = world();
    const p = create(w, w.a, doneTopic(w.a));
    for (const fn of [
      () => confirmProposal(w.db, w.b.userId, p.id, clock()),
      () => rejectProposal(w.db, w.b.userId, p.id, clock()),
      () => getProposal(w.db, w.b.userId, p.id, clock()),
    ]) {
      expect(failure(fn)).toMatchObject({ status: 404 });
    }
    expect(listProposals(w.db, w.b.userId, w.a.threadId, clock())).toEqual([]);
    expect(statusOf(w.db, p.id).status).toBe('pending');
    expect(topicStatus(w.db, w.a.topicId)).toBe('pendente');
  });

  it('apagar a conversa mantém a proposta (sem conversa); apagar o aluno apaga as propostas', () => {
    const w = world();
    const p = create(w, w.a, doneTopic(w.a));
    run(w.db, 'delete from chat_threads where id = ?', w.a.threadId);
    expect(getProposal(w.db, w.a.userId, p.id, clock())).toMatchObject({ threadId: null, status: 'pending' });
    run(w.db, 'delete from users where id = ?', w.a.userId);
    expect(one(w.db, 'select count(*) n from proposals')).toEqual({ n: 0 });
  });
});

describe('referências para o Tutor propor (só ids do próprio aluno)', () => {
  it('lista disciplinas, tópicos em aberto, metas dos próximos 7 dias e trabalhos a fazer; nada do outro aluno', () => {
    const w = world();
    insert(w.db, 'insert into daily_goals (user_id, subject_id, goal_date, description) values (?, ?, ?, ?)', w.a.userId, w.a.subjectId, '2026-11-20', 'Longe demais');
    const refs = proposalRefs(w.db, w.a.userId, loadStudentSituation(w.db, w.a.userId, TODAY), null);
    expect(refs).toEqual({
      today: TODAY,
      subjects: [{ id: w.a.subjectId, name: 'Banco de Dados' }],
      topics: [{ id: w.a.topicId, subjectId: w.a.subjectId, title: 'Normalização', status: 'pendente', dueDate: null }],
      goals: [{ id: w.a.goalId, subjectId: w.a.subjectId, date: TODAY, description: 'Ler o capítulo 3' }],
      assignments: [{ id: w.a.assignmentId, subjectId: w.a.subjectId, title: 'Projeto G2', dueDate: '2026-10-30' }],
    });
    // Conversa de outra disciplina: tópicos e trabalhos só da disciplina em foco.
    expect(proposalRefs(w.db, w.a.userId, loadStudentSituation(w.db, w.a.userId, TODAY), 99999).topics).toEqual([]);
  });
});

describe('rotas de propostas', () => {
  async function app() {
    const t = makeApp();
    const a = await signup(t.app);
    const b = await signup(t.app);
    const seed = (userId: number) => {
      const subjectId = insert(t.db, `insert into subjects (user_id, name, color, source, created_at) values (?, 'Redes', '#2563EB', 'manual', ?)`, userId, T0);
      const topicId = insert(t.db, 'insert into topics (subject_id, title, position) values (?, ?, 0)', subjectId, 'Camada de enlace');
      const threadId = insert(t.db, 'insert into chat_threads (user_id, subject_id, title, created_at, updated_at) values (?, ?, null, ?, ?)', userId, subjectId, T0, T0);
      return { userId, subjectId, topicId, threadId };
    };
    return { t, a: { ...a, ...seed(a.user.id) }, b: { ...b, ...seed(b.user.id) } };
  }
  const propose = (t: ReturnType<typeof makeApp>, s: { userId: number; topicId: number; threadId: number }) =>
    createProposal(
      t.db,
      { userId: s.userId, threadId: s.threadId, kind: 'study_actions', input: { summary: 'Concluir o tópico.', actions: [{ type: 'topic.update', topicId: s.topicId, status: 'concluido' }] } },
      { now: T0, today: '2026-10-23' },
    );

  it('lista as propostas da conversa; confirma ({ proposal, changed }); clique duplo = 409', async () => {
    const { t, a } = await app();
    const p = propose(t, a);
    const list = await a.agent.get(`/api/chats/${a.threadId}/proposals?today=2026-10-23`);
    expect(list.status).toBe(200);
    expect(proposalListSchema.parse(list.body).items).toMatchObject([{ id: p.id, status: 'pending', details: ['Marcar o tópico "Camada de enlace" como concluído.'] }]);

    const ok = await a.agent.post(`/api/proposals/${p.id}/confirm`).send({ today: '2026-10-23' });
    expect(ok.status).toBe(200);
    expect(proposalConfirmResponseSchema.parse(ok.body)).toMatchObject({ changed: ['topics'], proposal: { id: p.id, status: 'applied', changed: ['topics'] } });
    expect(topicStatusOf(t.db, a.topicId)).toBe('concluido');

    const again = await a.agent.post(`/api/proposals/${p.id}/confirm`).send({});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('conflict');
  });

  it('confirmar sem corpo funciona (a data vem do relógio do servidor)', async () => {
    const { t, a } = await app();
    const p = propose(t, a);
    expect((await a.agent.post(`/api/proposals/${p.id}/confirm`)).status).toBe(200);
  });

  it('recusar: 200 com a proposta; depois confirmar é 409', async () => {
    const { t, a } = await app();
    const p = propose(t, a);
    const res = await a.agent.post(`/api/proposals/${p.id}/reject`).send({});
    expect(res.status).toBe(200);
    expect(res.body.proposal).toMatchObject({ id: p.id, status: 'rejected' });
    expect((await a.agent.post(`/api/proposals/${p.id}/confirm`).send({})).status).toBe(409);
    expect(topicStatusOf(t.db, a.topicId)).toBe('pendente');
  });

  it('vencida: 410; falha ao aplicar: 422 (a proposta vira failed e a lista mostra o motivo)', async () => {
    const { t, a } = await app();
    const old = propose(t, a);
    t.clock.advance(25 * HOUR);
    const gone = await a.agent.post(`/api/proposals/${old.id}/confirm`).send({});
    expect(gone.status).toBe(410);
    expect(gone.body.error.code).toBe('proposal_expired');

    const p = propose(t, a);
    run(t.db, 'update proposals set expires_at = ? where id = ?', new Date(t.clock.now().getTime() + HOUR).toISOString(), p.id);
    run(t.db, 'delete from topics where id = ?', a.topicId);
    const bad = await a.agent.post(`/api/proposals/${p.id}/confirm`).send({});
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('proposal_failed');
    const list = (await a.agent.get(`/api/chats/${a.threadId}/proposals`)).body.items;
    expect(list.map((i: { status: string }) => i.status)).toEqual(['expired', 'failed']);
  });

  it('dono: proposta e conversa de outro aluno são 404; sem login é 401; id estranho é 404', async () => {
    const { t, a, b } = await app();
    const p = propose(t, a);
    expect((await b.agent.get(`/api/chats/${a.threadId}/proposals`)).status).toBe(404);
    expect((await b.agent.post(`/api/proposals/${p.id}/confirm`).send({})).status).toBe(404);
    expect((await b.agent.post(`/api/proposals/${p.id}/reject`).send({})).status).toBe(404);
    expect((await a.agent.post('/api/proposals/abc/confirm').send({})).status).toBe(404);
    expect((await a.agent.post('/api/proposals/99999/confirm').send({})).status).toBe(404);
    expect(topicStatusOf(t.db, a.topicId)).toBe('pendente');
    const anon = await device(t.app).get(`/api/chats/${a.threadId}/proposals`);
    expect(anon.status).toBe(401);
  });

  it('data inválida no corpo = 422', async () => {
    const { t, a } = await app();
    const p = propose(t, a);
    expect((await a.agent.post(`/api/proposals/${p.id}/confirm`).send({ today: '2026-02-30' })).status).toBe(422);
    expect((await a.agent.post(`/api/proposals/${p.id}/confirm`).send({ today: 'ontem' })).status).toBe(422);
  });
});

function topicStatusOf(db: Db, id: number): string | undefined {
  return one<{ status: string }>(db, 'select status from topics where id = ?', id)?.status;
}
