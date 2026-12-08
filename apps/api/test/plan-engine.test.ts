import { describe, expect, it } from 'vitest';
import { studyAnswersSchema, studyPlanSchema, type StudyAnswersInput, type StudyProfile } from '@edumind/contracts';
import { computeProjection } from '../src/modules/grades/calc';
import { assignmentBuffer, buildPlan, subjectPriorities } from '../src/modules/plan/engine';
import { defaultProfile, deriveProfile } from '../src/modules/plan/profile';
import type { SituationSubject, SituationTopic, StudentSituation } from '../src/modules/plan/snapshot';

// 2026-10-23 é sexta-feira.
const TODAY = '2026-10-23';

const answers = (over: Partial<StudyAnswersInput> = {}) =>
  studyAnswersSchema.parse({
    weeklyHours: 10,
    days: [1, 2, 3, 4, 5],
    period: 'noite',
    focus: 'medio',
    strategies: ['exercicios'],
    examPrep: 'continuo',
    assignmentStart: 'logo',
    selfCheck: 'sem_consultar',
    hardSubjects: [],
    anxiety: 'tranquilo',
    distraction: 'nada',
    practice: 'questoes',
    goal: 'aprender',
    ...over,
  });

const topic = (id: number, status: SituationTopic['status'], extra: Partial<SituationTopic> = {}): SituationTopic => ({
  id,
  title: `Tópico ${id}`,
  status,
  dueDate: null,
  doneDate: null,
  ...extra,
});

function subject(id: number, name: string, topics: SituationTopic[], grades: Parameters<typeof computeProjection>[2] = []): SituationSubject {
  return { id, name, color: '#2563EB', projection: computeProjection(id, 7, grades), topics, materialFolders: [], recentMinutes: 60 };
}

/** Cálculo: trabalho de 40% da média para daqui a 10 dias, 3 tópicos abertos e 2 concluídos ontem. História: em dia. */
function situation(over: Partial<StudentSituation> = {}): StudentSituation {
  const calcGrades = [
    { id: 11, title: 'Prova 1', dueDate: '2026-10-01', status: 'corrigido' as const, grade: 5, weight: 3 },
    { id: 12, title: 'Projeto final', dueDate: '2026-11-02', status: 'pendente' as const, grade: null, weight: 2 },
  ];
  const calc = subject(
    1,
    'Cálculo',
    [topic(101, 'concluido', { doneDate: '2026-10-22' }), topic(102, 'concluido', { doneDate: '2026-10-22' }), topic(103, 'estudando'), topic(104, 'pendente'), topic(105, 'pendente')],
    calcGrades,
  );
  const hist = subject(2, 'História', [topic(201, 'concluido', { doneDate: '2026-09-01' })]);
  return {
    today: TODAY,
    weeklyGoalMinutes: 600,
    subjects: [calc, hist],
    assignments: [
      { id: 11, subjectId: 1, title: 'Prova 1', dueDate: '2026-10-01', status: 'corrigido', grade: 5, share: 60 },
      { id: 12, subjectId: 1, title: 'Projeto final', dueDate: '2026-11-02', status: 'pendente', grade: null, share: 40 },
    ],
    lessons: [],
    ...over,
  };
}

const profile = (over: Partial<StudyAnswersInput> = {}): StudyProfile => deriveProfile(answers(over));
const items = (plan: ReturnType<typeof buildPlan>) => plan.days.flatMap((d) => d.items);

describe('deriveProfile', () => {
  it('traduz o foco em blocos e pausas, as horas em minutos e a procrastinação em folga', () => {
    const p = profile({ focus: 'longo', weeklyHours: 8, assignmentStart: 'perto_do_prazo' });
    expect(p).toMatchObject({ blockMinutes: 45, breakMinutes: 10, weeklyMinutes: 480, bufferDays: 1, practice: 'questoes' });
    expect(p.headline).toContain('Blocos de 45 min');
    expect(profile({ focus: 'curto' })).toMatchObject({ blockMinutes: 20, breakMinutes: 5, bufferDays: 0 });
  });

  it('aponta os hábitos de pouca evidência, no máximo 4, cada um com a técnica que o trata', () => {
    const p = profile({
      examPrep: 'vespera',
      strategies: ['reler', 'grifar'],
      selfCheck: 'familiar',
      assignmentStart: 'perto_do_prazo',
      anxiety: 'muito_ansioso',
      distraction: 'celular',
    });
    expect(p.insights.map((i) => i.id)).toEqual(['concentrado', 'passivo', 'familiaridade', 'ultima_hora']);
    expect(p.insights.map((i) => i.technique)).toEqual(['espacamento', 'recuperacao', 'recuperacao', 'planejamento_reverso']);
  });

  it('quem já usa técnicas ativas e se testa não recebe alertas', () => {
    expect(profile().insights).toEqual([]);
    // reler junto com exercícios não é "só passivo"
    expect(profile({ strategies: ['reler', 'exercicios'] }).insights).toEqual([]);
  });

  it('a distração vira um ponto de atenção com os números do bloco', () => {
    const p = profile({ distraction: 'celular', focus: 'curto' });
    expect(p.insights).toHaveLength(1);
    expect(p.insights[0]).toMatchObject({ id: 'celular', technique: 'blocos_com_pausa' });
    expect(p.insights[0]!.text).toContain('20 minutos');
  });
});

describe('subjectPriorities', () => {
  it('risco na nota, prazo e tópicos abertos pesam mais; disciplina em dia fica com pouco', () => {
    const pr = subjectPriorities(situation(), profile());
    expect(pr.map((p) => p.name)).toEqual(['Cálculo', 'História']);
    expect(pr[0]!.share).toBeGreaterThan(70);
    expect(pr[0]!.reasons.join(' | ')).toMatch(/Precisa de 10.*7/);
    expect(pr[0]!.reasons.join(' | ')).toMatch(/Projeto final.*em 10 dias.*40%/);
    expect(pr[1]).toMatchObject({ score: 0.5, reasons: ['Em dia: só revisões e prática leve'] });
    expect(pr.reduce((n, p) => n + p.share, 0)).toBeCloseTo(100, 0);
  });

  it('disciplina marcada como difícil sobe', () => {
    const base = subjectPriorities(situation(), profile());
    const hard = subjectPriorities(situation(), profile({ hardSubjects: [2] }));
    expect(hard.find((p) => p.subjectId === 2)!.score).toBeGreaterThan(base.find((p) => p.subjectId === 2)!.score);
    expect(hard.find((p) => p.subjectId === 2)!.reasons).toContain('Você marcou como difícil');
  });
});

describe('assignmentBuffer', () => {
  it('folga cresce com o prazo e soma a do perfil só quando há tempo', () => {
    expect([0, 2, 3, 6, 7, 20].map((d) => assignmentBuffer(d, 0))).toEqual([0, 0, 1, 1, 2, 2]);
    expect([0, 3, 4, 7].map((d) => assignmentBuffer(d, 1))).toEqual([0, 1, 2, 3]);
  });
});

describe('buildPlan', () => {
  it('cumpre o contrato e é determinístico', () => {
    const a = buildPlan(situation(), profile(), true);
    expect(studyPlanSchema.parse(a)).toEqual(a);
    expect(buildPlan(situation(), profile(), true)).toEqual(a);
    expect(a.days.map((d) => d.date)).toEqual(['2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29']);
    expect(a).toMatchObject({ today: TODAY, personalized: true, weeklyMinutes: 600, blockMinutes: 25, breakMinutes: 5 });
  });

  it('não marca nada nos dias que o aluno não estuda e enche os outros até a capacidade', () => {
    const plan = buildPlan(situation(), profile(), true);
    const weekend = plan.days.filter((d) => ['2026-10-24', '2026-10-25'].includes(d.date));
    expect(weekend.every((d) => !d.available && d.items.length === 0)).toBe(true);
    // 600 min / 5 dias / blocos de 25 = 5 blocos (125 min) por dia
    for (const d of plan.days.filter((x) => x.available)) {
      expect(d.minutes).toBeGreaterThanOrEqual(100);
      expect(d.minutes).toBeLessThanOrEqual(125 + 25);
    }
  });

  it('divide o trabalho em etapas com prazo interno antes da entrega', () => {
    const plan = buildPlan(situation(), profile(), true);
    const stages = items(plan).filter((i) => i.assignmentId === 12);
    // prazo 02/11, folga de 2 dias → prazo interno 31/10; dias úteis de 23/10 a 30/10, etapas espalhadas
    expect(stages.map((i) => i.date)).toEqual(['2026-10-23', '2026-10-27', '2026-10-28']);
    expect(stages.map((i) => i.title.split(' — ')[0])).toEqual(['Entender o pedido', 'Pesquisar e esboçar', 'Produzir a primeira versão']);
    expect(stages.map((i) => i.technique)).toEqual(['planejamento_reverso', 'autoexplicacao', 'blocos_com_pausa']);
    // trabalho que vale 40% ganha mais blocos
    expect(stages.map((i) => i.minutes)).toEqual([25, 50, 75]);
    expect(stages[0]!.reason).toContain('prazo interno 31/10');
    for (const s of stages) expect(s.tutorPrompt).toMatch(/sem (fazer|escrever)|com as minhas palavras/);
  });

  it('espalha as etapas de vários trabalhos para caber no tempo de cada dia', () => {
    const s = situation();
    s.assignments.push(
      { id: 21, subjectId: 2, title: 'Resenha', dueDate: '2026-11-02', status: 'pendente', grade: null, share: 40 },
      { id: 22, subjectId: 2, title: 'Seminário', dueDate: '2026-11-02', status: 'pendente', grade: null, share: 40 },
    );
    const plan = buildPlan(s, profile(), true);
    expect(plan.capacityMinutes).toBe(125);
    // 3 trabalhos de 40% (200 min cada) em 6 dias úteis: a distribuição é gulosa, então admite no máximo 1 bloco além do dia
    for (const d of plan.days) {
      const work = d.items.filter((i) => i.kind === 'trabalho').reduce((n, i) => n + i.minutes, 0);
      expect(work).toBeLessThanOrEqual(125 + 25);
    }
    // cada trabalho mantém as etapas em ordem, uma por dia
    for (const id of [12, 21, 22]) {
      const dates = items(plan).filter((i) => i.assignmentId === id).map((i) => i.date);
      expect([...dates].sort()).toEqual(dates);
      expect(new Set(dates).size).toBe(dates.length);
    }
  });

  it('quem deixa para a última hora ganha mais folga', () => {
    const plan = buildPlan(situation(), profile({ assignmentStart: 'perto_do_prazo' }), true);
    expect(items(plan).find((i) => i.assignmentId === 12)!.reason).toContain('prazo interno 30/10');
  });

  it('agenda revisões espaçadas dos tópicos concluídos, pulando os dias sem estudo', () => {
    const plan = buildPlan(situation(), profile(), true);
    const reviews = items(plan).filter((i) => i.kind === 'revisao' && i.topicId === 101);
    // concluído em 22/10: +1 = 23/10; +3 = 25/10 (domingo) → segunda 26/10; +7 = 29/10
    expect(reviews.map((i) => i.date)).toEqual(['2026-10-23', '2026-10-26', '2026-10-29']);
    expect(reviews.every((i) => i.technique === 'espacamento' && i.minutes === 13)).toBe(true);
  });

  it('no máximo 3 revisões por dia: as demais vão para o próximo dia disponível', () => {
    const done = [1, 2, 3, 4, 5].map((n) => topic(300 + n, 'concluido', { doneDate: '2026-10-22' }));
    const plan = buildPlan(situation({ subjects: [subject(3, 'Física', done)], assignments: [] }), profile(), true);
    const byDay = (date: string) => plan.days.find((d) => d.date === date)!.items.filter((i) => i.kind === 'revisao').length;
    expect(byDay('2026-10-23')).toBe(3);
    expect(byDay('2026-10-26')).toBeGreaterThanOrEqual(2);
  });

  it('revisa cada aula no dia seguinte (ou no próximo dia de estudo)', () => {
    const plan = buildPlan(
      situation({
        lessons: [
          { subjectId: 2, date: '2026-10-22', topic: 'Revolução Francesa' },
          { subjectId: 2, date: '2026-10-23', topic: null },
        ],
      }),
      profile(),
      true,
    );
    const lessonReviews = items(plan).filter((i) => i.id.startsWith('revisao-l'));
    expect(lessonReviews.map((i) => [i.date, i.title])).toEqual([
      ['2026-10-23', 'Revisar a aula: Revolução Francesa'],
      ['2026-10-26', 'Revisar a aula de História (23/10)'],
    ]);
  });

  it('estuda o tópico com prazo na véspera', () => {
    const s = situation();
    s.subjects[0]!.topics.push(topic(106, 'pendente', { title: 'Integrais', dueDate: '2026-10-27' }));
    const it106 = items(buildPlan(s, profile(), true)).filter((i) => i.topicId === 106);
    expect(it106[0]).toMatchObject({ date: '2026-10-26', kind: 'estudo', title: 'Preparar o tópico: Integrais' });
  });

  it('trabalho atrasado há poucos dias vira tarefa de hoje; o muito antigo, não', () => {
    const s = situation();
    s.assignments.push(
      { id: 13, subjectId: 1, title: 'Lista 3', dueDate: '2026-10-20', status: 'pendente', grade: null, share: 0 },
      { id: 14, subjectId: 1, title: 'Lista 1', dueDate: '2026-09-01', status: 'pendente', grade: null, share: 0 },
    );
    const all = items(buildPlan(s, profile(), true));
    expect(all.filter((i) => i.assignmentId === 13)).toMatchObject([{ date: TODAY, title: 'Resolver o trabalho atrasado — Lista 3' }]);
    expect(all.some((i) => i.assignmentId === 14)).toBe(false);
  });

  it('o tempo livre segue a prioridade, alterna estudo e prática e usa a forma de praticar do aluno', () => {
    const plan = buildPlan(situation(), profile({ practice: 'flashcards' }), true);
    const free = items(plan).filter((i) => i.kind === 'estudo' || i.kind === 'pratica');
    const calc = free.filter((i) => i.subjectId === 1).reduce((n, i) => n + i.minutes, 0);
    const hist = free.filter((i) => i.subjectId === 2).reduce((n, i) => n + i.minutes, 0);
    expect(calc).toBeGreaterThan(hist);
    expect(hist).toBeGreaterThan(0);
    // tópicos abertos na ordem: o que está "estudando" primeiro
    expect(free.filter((i) => i.kind === 'estudo').map((i) => i.topicId).slice(0, 3)).toEqual([103, 104, 105]);
    expect(free.some((i) => i.technique === 'intercalacao' && i.subjectId === 1)).toBe(true);
    expect(free.find((i) => i.kind === 'pratica')!.detail).toMatch(/cartões/);
  });

  it('sem diagnóstico usa o perfil padrão; sem disciplinas, o plano fica vazio', () => {
    const plan = buildPlan(situation(), defaultProfile(600), false);
    expect(plan.personalized).toBe(false);
    expect(plan.days.find((d) => d.date === '2026-10-24')!.available).toBe(true); // sábado entra no padrão
    const empty = buildPlan(situation({ subjects: [], assignments: [] }), profile(), true);
    expect(empty.priorities).toEqual([]);
    expect(items(empty)).toEqual([]);
  });

  it('limita títulos a 200 caracteres', () => {
    const s = situation();
    s.subjects[0]!.topics[2]!.title = 'x'.repeat(400);
    for (const i of items(buildPlan(s, profile(), true))) expect(i.title.length).toBeLessThanOrEqual(200);
  });
});
