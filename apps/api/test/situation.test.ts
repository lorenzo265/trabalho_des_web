import { describe, expect, it } from 'vitest';
import { DEADLINE_OVERDUE_DAYS, type StudyAnswersInput } from '@edumind/contracts';
import { computeProjection } from '../src/modules/grades/calc';
import { renderStudyContext, studyDataFrom } from '../src/modules/chat/study-context';
import type { LlmClient, TutorRequest } from '../src/modules/chat/llm';
import { renderTutorPrompt, toPlainChat } from '../src/modules/chat/prompt';
import {
  actionableAssignments,
  isActionable,
  isToDo,
  loadStudentSituation,
  studentToday,
  type SituationSubject,
  type StudentSituation,
} from '../src/modules/situation';
import { makeApp, signup, sseParser, type TestApp } from './helpers';

const TODAY = '2026-11-06'; // sexta-feira

// ---------------------------------------------------------------------------
// Leitura (banco em memória)
// ---------------------------------------------------------------------------

async function student(t: TestApp) {
  const { agent, user } = await signup(t.app);
  const subject = (await agent.post('/api/subjects').send({ name: 'Banco de Dados', color: '#2563EB' })).body;
  const lesson = t.db.prepare(
    `insert into lessons (user_id, subject_id, external_id, date, start_time, end_time, topic, room, updated_at)
     values (?, ?, ?, ?, '19:00', '20:30', ?, 'Lab 2', 'x')`,
  );
  for (const [ext, date] of [['l0', '2026-11-02'], ['l1', '2026-11-03'], ['l2', '2026-11-09'], ['l3', '2026-11-20'], ['l4', '2026-11-21']]) {
    lesson.run(user.id, subject.id, ext, date, `Aula ${date}`);
  }
  const assignment = t.db.prepare(
    `insert into assignments (user_id, subject_id, external_id, title, due_date, status, grade, weight, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, 'x')`,
  );
  assignment.run(user.id, subject.id, 'a1', 'Prova 1', '2026-10-01', 'corrigido', 5, 1);
  assignment.run(user.id, subject.id, 'a2', 'Lista entregue', '2026-11-01', 'entregue', null, 1);
  assignment.run(user.id, subject.id, 'a3', 'Projeto', '2026-11-12', 'pendente', null, 2);
  return { agent, user, subject };
}

describe('loadStudentSituation', () => {
  it('lê só o próprio aluno, com a projeção, as aulas da janela e o horário de cada aula', async () => {
    const t = makeApp();
    const a = await student(t);
    const b = await student(t);
    t.db.prepare("insert into topics (subject_id, title, position) values (?, 'SEGREDO DO OUTRO', 0)").run(b.subject.id);

    const s = loadStudentSituation(t.db, a.user.id, TODAY);
    expect(JSON.stringify(s)).not.toContain('SEGREDO');
    expect(s.subjects.map((x) => x.id)).toEqual([a.subject.id]);
    // Janela das aulas: de hoje − 3 a hoje + 14.
    expect(s.lessons.map((l) => l.date)).toEqual(['2026-11-03', '2026-11-09', '2026-11-20']);
    expect(s.lessons[1]).toEqual({ subjectId: a.subject.id, date: '2026-11-09', start: '19:00', end: '20:30', topic: 'Aula 2026-11-09', room: 'Lab 2' });
    // "Sem nota" (entregue esperando correção) entra na projeção como restante...
    expect(s.subjects[0]!.projection).toMatchObject({ gradedCount: 1, remainingCount: 2 });
    // ...mas não é trabalho a fazer.
    expect(s.assignments.filter(isToDo).map((x) => x.title)).toEqual(['Projeto']);
  });

  it('a data de conclusão de um tópico é a de São Paulo, não a de UTC', async () => {
    const t = makeApp();
    const { agent, user, subject } = await student(t);
    const topic = (await agent.post(`/api/subjects/${subject.id}/topics`).send({ title: 'Normalização' })).body;
    // Concluído às 22:30 de 05/11 em São Paulo (já 06/11 em UTC).
    t.db.prepare("update topics set status = 'concluido', done_at = '2026-11-06T01:30:00.000Z' where id = ?").run(topic.id);
    const s = loadStudentSituation(t.db, user.id, TODAY);
    expect(s.subjects[0]!.topics[0]).toMatchObject({ status: 'concluido', doneDate: '2026-11-05' });
  });

  it('custa sempre 7 consultas, qualquer que seja o volume de dados', async () => {
    const t = makeApp();
    const { user, subject } = await student(t);
    const count = () => {
      let n = 0;
      const prepare = t.db.prepare.bind(t.db);
      t.db.prepare = ((sql: string) => (n++, prepare(sql))) as typeof t.db.prepare;
      loadStudentSituation(t.db, user.id, TODAY);
      t.db.prepare = prepare;
      return n;
    };
    expect(count()).toBe(7);
    for (let i = 0; i < 200; i++) {
      t.db.prepare('insert into topics (subject_id, title, position) values (?, ?, ?)').run(subject.id, `T${i}`, i + 1);
      t.db.prepare("insert into assignments (user_id, subject_id, external_id, title, due_date, status, updated_at) values (?, ?, ?, 'x', '2026-11-20', 'pendente', 'x')").run(user.id, subject.id, `x${i}`);
      t.db.prepare("insert into study_sessions (user_id, subject_id, started_at, day, minutes) values (?, ?, 'x', '2026-11-05', 30)").run(user.id, subject.id);
    }
    expect(count()).toBe(7);
  });
});

// ---------------------------------------------------------------------------
// Regras (puras)
// ---------------------------------------------------------------------------

describe('regras da Situação do aluno', () => {
  it('acionável = a fazer e vencido há no máximo 7 dias (o mesmo limite dos lembretes do front)', () => {
    expect(DEADLINE_OVERDUE_DAYS).toBe(7); // uma só janela, a de packages/contracts
    const a = (dueDate: string, status: 'pendente' | 'entregue' = 'pendente') => ({ dueDate, status, deliveredOutsideAt: null, leftLexAt: null });
    expect(isActionable(a('2026-10-30'), TODAY)).toBe(true); // venceu há 7 dias
    expect(isActionable(a('2026-10-29'), TODAY)).toBe(false); // venceu há 8 dias: esquecido no LEX
    expect(isActionable(a('2026-12-20'), TODAY)).toBe(true);
    expect(isActionable(a('2026-11-07', 'entregue'), TODAY)).toBe(false);
  });

  it('"hoje": a data do cliente vence; sem ela, a data de São Paulo (nunca a de UTC)', () => {
    const sundayNightSp = new Date('2026-11-09T01:30:00.000Z');
    expect(studentToday('2026-11-09', sundayNightSp)).toBe('2026-11-09');
    expect(studentToday(undefined, sundayNightSp)).toBe('2026-11-08');
  });
});

// ---------------------------------------------------------------------------
// Recorte do Tutor (puro: situação escrita à mão, sem banco)
// ---------------------------------------------------------------------------

const subject = (id: number, name: string, topics: SituationSubject['topics'], grades: Parameters<typeof computeProjection>[2] = []): SituationSubject => ({
  id,
  name,
  color: '#2563EB',
  projection: computeProjection(id, 7, grades, TODAY),
  topics,
  materialFolders: [],
  recentMinutes: 0,
});
const topic = (id: number, title: string, status: 'pendente' | 'estudando' | 'concluido' = 'pendente', dueDate: string | null = null) => ({
  id,
  title,
  status,
  dueDate,
  doneDate: null,
});

function situation(): StudentSituation {
  return {
    today: TODAY,
    weeklyGoalMinutes: 600,
    subjects: [
      subject(1, 'Banco de Dados', [topic(11, 'BD 1', 'concluido'), topic(12, 'BD 2'), topic(13, 'BD 3')], [
        { id: 101, title: 'Prova 1', dueDate: '2026-10-01', status: 'corrigido', grade: 5, deliveredOutsideAt: null, leftLexAt: null, weight: 1 },
        { id: 102, title: 'Projeto', dueDate: '2026-11-12', status: 'pendente', grade: null, deliveredOutsideAt: null, leftLexAt: null, weight: 1 },
      ]),
      subject(2, 'Redes', [topic(21, 'Redes 1'), topic(22, 'Redes 2', 'estudando', '2026-11-10')]),
    ],
    assignments: [
      { id: 100, subjectId: 2, title: 'Lista esquecida', dueDate: '2026-09-01', status: 'pendente', grade: null, deliveredOutsideAt: null, leftLexAt: null, share: 0 },
      { id: 101, subjectId: 1, title: 'Prova 1', dueDate: '2026-10-01', status: 'corrigido', grade: 5, deliveredOutsideAt: null, leftLexAt: null, share: 50 },
      { id: 102, subjectId: 1, title: 'Projeto', dueDate: '2026-11-12', status: 'pendente', grade: null, deliveredOutsideAt: null, leftLexAt: null, share: 50 },
    ],
    lessons: [],
  };
}

describe('studyDataFrom (o que o Tutor vê)', () => {
  it('visão geral: prazo primeiro, depois a ordem do plano alternando disciplinas; sem trabalhos esquecidos', () => {
    const d = studyDataFrom(situation(), null);
    expect(d.topics.map((x) => [x.subject, x.title])).toEqual([
      ['Redes', 'Redes 2'],
      ['Redes', 'Redes 1'],
      ['Banco de Dados', 'BD 2'],
      ['Banco de Dados', 'BD 3'],
    ]);
    expect(d.openTopicsBySubject).toEqual([{ name: 'Banco de Dados', open: 2 }, { name: 'Redes', open: 2 }]);
    expect(d.assignments.map((a) => a.title)).toEqual(actionableAssignments(situation()).map((a) => a.title));
    expect(d.assignments.map((a) => a.title)).toEqual(['Projeto']);
    expect(d.staleAssignments).toBe(1); // a lista esquecida só é contada
    expect(d.grades).toBeUndefined();
  });

  it('uma disciplina: o Tutor passa a ver a Projeção de notas, sem consulta nova', () => {
    const d = studyDataFrom(situation(), 1);
    expect(d.subject).toEqual({ name: 'Banco de Dados', topicTotal: 3, topicDone: 1 });
    expect(d.grades).toMatchObject({ status: 'possible', average: 5, needed: 9 });
    expect(renderStudyContext(d)).toContain('Notas: média atual 5 (1 trabalho(s) com nota); para fechar com 7, precisa de média 9 nos 1 trabalho(s) sem nota (a fazer ou aguardando nota).');
  });

  it('disciplina fora da situação (de outro aluno) não devolve nada', () => {
    expect(studyDataFrom(situation(), 999)).toEqual({ today: TODAY, subject: null, topics: [], lessons: [], assignments: [], staleAssignments: 0, openTopicsBySubject: [] });
  });
});

// ---------------------------------------------------------------------------
// Turno do chat: uma leitura por turno
// ---------------------------------------------------------------------------

class Recorder implements LlmClient {
  readonly mode = 'demo' as const;
  requests: TutorRequest[] = [];
  async *stream(req: TutorRequest) {
    this.requests.push(req);
    yield 'ok';
  }
}

const answers: StudyAnswersInput = {
  weeklyHours: 8, days: [1, 2, 3, 4, 5], period: 'noite', focus: 'medio', strategies: ['reler'], examPrep: 'vespera',
  assignmentStart: 'perto_do_prazo', selfCheck: 'familiar', hardSubjects: [], anxiety: 'nervoso', distraction: 'celular',
  practice: 'questoes', goal: 'passar',
};

describe('turno do Tutor com diagnóstico', () => {
  it('lê os trabalhos do banco uma vez só (contexto e plano de hoje usam a mesma Situação)', async () => {
    const llm = new Recorder();
    const t = makeApp({ llm });
    const { agent, subject } = await student(t);
    expect((await agent.put('/api/study-profile').send(answers)).status).toBe(200);
    const thread = (await agent.post('/api/chats').send({ subjectId: subject.id })).body;

    const sqls: string[] = [];
    const prepare = t.db.prepare.bind(t.db);
    t.db.prepare = ((sql: string) => (sqls.push(sql), prepare(sql))) as typeof t.db.prepare;
    await agent.post(`/api/chats/${thread.id}/messages`).send({ content: 'oi', today: TODAY }).buffer(true).parse(sseParser);
    t.db.prepare = prepare;

    expect(sqls.filter((q) => /from assignments/.test(q))).toHaveLength(1);
    const system = toPlainChat(renderTutorPrompt(llm.requests.at(-1)!)).system;
    expect(system).toContain('Plano de hoje:');
    expect(system).toContain('Notas: média atual 5');
  });
});
