import { describe, expect, it } from 'vitest';
import {
  planAdjustmentSchema,
  studyAnswersSchema,
  studyPlanSchema,
  type PlanAdjustment,
  type StudyAnswersInput,
  type StudyProfile,
} from '@edumind/contracts';
import { computeProjection } from '../src/modules/grades/calc';
import { assignmentBuffer, buildPlan, checkAdjustment, subjectPriorities } from '../src/modules/plan/engine';
import { defaultProfile, deriveProfile } from '../src/modules/plan/profile';
import type { SituationSubject, SituationTopic, StudentSituation } from '../src/modules/situation';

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
  return { id, name, color: '#2563EB', projection: computeProjection(id, 7, grades, TODAY), topics, materialFolders: [], recentMinutes: 60 };
}

/** Cálculo: trabalho de 40% da média para daqui a 10 dias, 3 tópicos abertos e 2 concluídos ontem. História: em dia. */
function situation(over: Partial<StudentSituation> = {}): StudentSituation {
  const calcGrades = [
    { id: 11, title: 'Prova 1', dueDate: '2026-10-01', status: 'corrigido' as const, grade: 5, deliveredOutsideAt: null, leftLexAt: null, weight: 3 },
    { id: 12, title: 'Projeto final', dueDate: '2026-11-02', status: 'pendente' as const, grade: null, deliveredOutsideAt: null, leftLexAt: null, weight: 2 },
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
      { id: 11, subjectId: 1, title: 'Prova 1', dueDate: '2026-10-01', status: 'corrigido', grade: 5, deliveredOutsideAt: null, leftLexAt: null, share: 60 },
      { id: 12, subjectId: 1, title: 'Projeto final', dueDate: '2026-11-02', status: 'pendente', grade: null, deliveredOutsideAt: null, leftLexAt: null, share: 40 },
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
    // 600 min / blocos de 25 = 24 blocos na semana: 5 de segunda a quinta e 4 na sexta
    expect(plan.days.filter((x) => x.available).map((d) => d.capacityMinutes)).toEqual([100, 125, 125, 125, 125]);
    for (const d of plan.days.filter((x) => x.available)) {
      expect(d.minutes).toBeGreaterThan(d.capacityMinutes - 25);
      expect(d.minutes).toBeLessThanOrEqual(d.capacityMinutes + 25);
    }
  });

  it('divide o trabalho em etapas com prazo interno antes da entrega', () => {
    const plan = buildPlan(situation(), profile(), true);
    const stages = items(plan).filter((i) => i.assignmentId === 12);
    // prazo 02/11, folga de 2 dias → prazo interno 31/10; dias úteis de 23/10 a 30/10, etapas espalhadas
    expect(stages.map((i) => i.date)).toEqual(['2026-10-23', '2026-10-27', '2026-10-28']);
    expect(stages.map((i) => i.title.split(' — ')[0])).toEqual(['Entender o pedido', 'Pesquisar e esboçar', 'Produzir a primeira versão']);
    expect(stages.map((i) => i.technique)).toEqual(['planejamento_reverso', 'autoexplicacao', 'blocos_com_pausa']);
    // trabalho que vale 40% ganha etapas maiores; o tamanho é em minutos, não em blocos
    expect(stages.map((i) => i.minutes)).toEqual([30, 60, 90]);
    expect(stages[0]!.reason).toContain('prazo interno 31/10');
    for (const s of stages) expect(s.tutorPrompt).toMatch(/sem (fazer|escrever)|com as minhas palavras/);
  });

  it('espalha as etapas de vários trabalhos para caber no tempo de cada dia', () => {
    const s = situation();
    s.assignments.push(
      { id: 21, subjectId: 2, title: 'Resenha', dueDate: '2026-11-02', status: 'pendente', grade: null, deliveredOutsideAt: null, leftLexAt: null, share: 20 },
      { id: 22, subjectId: 2, title: 'Seminário', dueDate: '2026-11-02', status: 'pendente', grade: null, deliveredOutsideAt: null, leftLexAt: null, share: 20 },
    );
    const plan = buildPlan(s, profile(), true);
    expect(plan.capacityMinutes).toBe(125);
    // 3 trabalhos (240 + 150 + 150 min) em 6 dias úteis de 100 a 125 min: as etapas cabem no tempo de cada dia
    for (const d of plan.days) {
      const work = d.items.filter((i) => i.kind === 'trabalho').reduce((n, i) => n + i.minutes, 0);
      expect(work).toBeLessThanOrEqual(d.capacityMinutes);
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
          { subjectId: 2, date: '2026-10-22', start: '19:00', end: '20:30', topic: 'Revolução Francesa', room: null },
          { subjectId: 2, date: '2026-10-23', start: '19:00', end: '20:30', topic: null, room: null },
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
      { id: 13, subjectId: 1, title: 'Lista 3', dueDate: '2026-10-20', status: 'pendente', grade: null, deliveredOutsideAt: null, leftLexAt: null, share: 0 },
      { id: 14, subjectId: 1, title: 'Lista 1', dueDate: '2026-09-01', status: 'pendente', grade: null, deliveredOutsideAt: null, leftLexAt: null, share: 0 },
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

const weekday = (date: string) => new Date(`${date}T00:00:00.000Z`).getUTCDay();
const freeMinutes = (plan: ReturnType<typeof buildPlan>, subjectId?: number) =>
  items(plan)
    .filter((i) => (i.kind === 'estudo' || i.kind === 'pratica') && !i.id.startsWith('prova-') && (subjectId === undefined || i.subjectId === subjectId))
    .reduce((n, i) => n + i.minutes, 0);

describe('buildPlan · casos de borda', () => {
  it('tópico aberto com prazo vencido continua no plano, antes dos outros', () => {
    const s = situation();
    s.subjects[0]!.topics.push(topic(106, 'estudando', { title: 'Séries', dueDate: '2026-10-20' }));
    const study = items(buildPlan(s, profile(), true)).filter((i) => i.kind === 'estudo' && i.subjectId === 1);
    expect(study[0]).toMatchObject({ topicId: 106 });
    expect(study[0]!.reason).toContain('20/10');
  });

  it('o orçamento semanal é a meta da Situação, não o tempo do diagnóstico', () => {
    const p = profile({ weeklyHours: 20 }); // 1200 min no diagnóstico
    const plan = buildPlan(situation({ assignments: [], weeklyGoalMinutes: 150 }), p, true);
    expect(plan.weeklyMinutes).toBe(150);
    expect(plan.days.reduce((n, d) => n + d.capacityMinutes, 0)).toBeLessThanOrEqual(150);
  });

  it('o tempo livre cabe nas horas por semana informadas, mesmo quando há menos blocos que dias', () => {
    // 3 h por semana, 7 dias, blocos de 50 min: cabem 3 blocos na semana (150 min), não 1 por dia (350 min)
    const p = profile({ weeklyHours: 3, days: [0, 1, 2, 3, 4, 5, 6], focus: 'muito_longo' });
    const plan = buildPlan(situation({ assignments: [], weeklyGoalMinutes: p.weeklyMinutes }), p, true);
    expect(plan.days.reduce((n, d) => n + d.capacityMinutes, 0)).toBe(150);
    expect(freeMinutes(plan)).toBeLessThanOrEqual(180);
    // e com 10 h em 5 dias de 25 min: 24 blocos (600 min), não 5 por dia (625)
    const ten = buildPlan(situation(), profile(), true);
    expect(ten.days.reduce((n, d) => n + d.capacityMinutes, 0)).toBe(600);
  });

  it('a capacidade é do dia da semana: não muda quando o plano anda um dia', () => {
    const p = profile({ weeklyHours: 3, days: [0, 1, 2, 3, 4, 5, 6], focus: 'muito_longo' });
    const cap = (plan: ReturnType<typeof buildPlan>) => Object.fromEntries(plan.days.map((d) => [weekday(d.date), d.capacityMinutes]));
    const a = buildPlan(situation({ assignments: [] }), p, true);
    const b = buildPlan(situation({ today: '2026-10-24', assignments: [] }), p, true);
    expect(cap(b)).toEqual(cap(a));
  });
});

describe('ajustes do plano (a IA ajusta, não inventa)', () => {
  const prova = (over: Partial<Extract<PlanAdjustment, { kind: 'prova' }>> = {}): PlanAdjustment => ({
    kind: 'prova', subjectId: 2, date: '2026-10-29', title: 'Prova 1', ...over,
  });
  const reasons = (plan: ReturnType<typeof buildPlan>, subjectId: number) => plan.priorities.find((p) => p.subjectId === subjectId)!.reasons;

  it('o esquema só aceita os tipos conhecidos: não há ajuste que mude nota, peso ou prazo de trabalho', () => {
    expect(planAdjustmentSchema.safeParse(prova()).success).toBe(true);
    expect(planAdjustmentSchema.safeParse({ kind: 'nota', assignmentId: 12, grade: 10 }).success).toBe(false);
    expect(planAdjustmentSchema.safeParse({ kind: 'prazo', assignmentId: 12, dueDate: '2026-11-10' }).success).toBe(false);
    // "Trabalho pronto" deixou de ser ajuste: virou a anotação "entreguei fora do LEX" no próprio trabalho.
    expect(planAdjustmentSchema.safeParse({ kind: 'trabalho_pronto', assignmentId: 12 }).success).toBe(false);
    expect(planAdjustmentSchema.safeParse({ ...prova(), title: '' }).success).toBe(false);
    expect(planAdjustmentSchema.safeParse({ kind: 'tempo', weeklyMinutes: -10, from: TODAY, until: TODAY }).success).toBe(false);
  });

  it('confere o ajuste contra a Situação do aluno: só ids que existem, datas reais e dentro da janela', () => {
    const s = situation();
    expect(checkAdjustment(s, prova())).toEqual({ ok: true });
    expect(checkAdjustment(s, prova({ subjectId: 999 }))).toMatchObject({ ok: false, reason: expect.stringContaining('disciplina') });
    expect(checkAdjustment(s, prova({ date: '2026-10-22' }))).toMatchObject({ ok: false });
    expect(checkAdjustment(s, prova({ date: '2026-02-31' }))).toMatchObject({ ok: false });
    expect(checkAdjustment(s, prova({ date: '2027-03-01' }))).toMatchObject({ ok: false });
    expect(checkAdjustment(s, { kind: 'tempo', weeklyMinutes: 180, from: TODAY, until: '2026-11-20' })).toMatchObject({ ok: false });
    expect(checkAdjustment(s, { kind: 'foco', subjectId: 2, until: '2026-10-22' })).toMatchObject({ ok: false });
  });

  it('ajuste inválido é ignorado: o plano fica igual ao sem ajustes', () => {
    const base = buildPlan(situation(), profile(), true);
    const withBad = buildPlan(situation(), profile(), true, {
      adjustments: [prova({ subjectId: 999 }), { kind: 'foco', subjectId: 999, until: TODAY }],
    });
    expect(withBad).toEqual(base);
  });

  it('"tenho prova de História na quinta": sessões de recuperação espaçadas antes da prova e mais prioridade', () => {
    const base = buildPlan(situation(), profile(), true);
    const plan = buildPlan(situation(), profile(), true, { adjustments: [prova()] });
    expect(studyPlanSchema.parse(plan)).toEqual(plan);
    const prep = items(plan).filter((i) => i.id.startsWith('prova-'));
    // prova 29/10: 6, 3 e 1 dia antes = 23/10 (sex), 26/10 (seg), 28/10 (qua)
    expect(prep.map((i) => i.date)).toEqual(['2026-10-23', '2026-10-26', '2026-10-28']);
    expect(prep.every((i) => i.subjectId === 2 && i.technique === 'recuperacao' && i.reason.includes('Prova 1 em 29/10 (você informou)'))).toBe(true);
    expect(prep.every((i) => i.date < '2026-10-29')).toBe(true);
    const score = (p: ReturnType<typeof buildPlan>) => p.priorities.find((x) => x.subjectId === 2)!.score;
    expect(score(plan)).toBeGreaterThan(score(base));
    expect(reasons(plan, 2)).toContain('Prova 1 em 29/10 (você informou)');
    // a prova não vira trabalho nem entra na média: nenhuma tarefa de trabalho nova, nenhum "% da média" inventado
    expect(items(plan).filter((i) => i.kind === 'trabalho')).toEqual(items(base).filter((i) => i.kind === 'trabalho'));
    expect(reasons(plan, 2).join(' ')).not.toMatch(/%/);
  });

  it('prova amanhã: o que já passou não é marcado, fica a véspera', () => {
    const plan = buildPlan(situation(), profile(), true, { adjustments: [prova({ date: '2026-10-24' })] });
    expect(items(plan).filter((i) => i.id.startsWith('prova-')).map((i) => i.date)).toEqual(['2026-10-23']);
  });

  it('"essa semana só tenho 3 horas": o tempo livre cabe em 3 h, mas os prazos continuam', () => {
    const base = buildPlan(situation(), profile(), true);
    const plan = buildPlan(situation(), profile(), true, {
      adjustments: [{ kind: 'tempo', weeklyMinutes: 180, from: TODAY, until: '2026-10-29' }],
    });
    expect(plan.days.reduce((n, d) => n + d.capacityMinutes, 0)).toBeLessThanOrEqual(180);
    expect(freeMinutes(plan)).toBeLessThan(freeMinutes(base));
    expect(freeMinutes(plan)).toBeLessThanOrEqual(180);
    expect(items(plan).filter((i) => i.assignmentId === 12).length).toBeGreaterThan(0);
  });

  it('"entreguei o Projeto final fora do LEX": as etapas saem do plano, sem mudar a situação no LEX', () => {
    const s = situation();
    expect(items(buildPlan(s, profile(), true)).some((i) => i.assignmentId === 12)).toBe(true);
    const delivered = situation({
      assignments: s.assignments.map((a) => (a.id === 12 ? { ...a, deliveredOutsideAt: '2026-10-22T10:00:00.000Z' } : a)),
    });
    const plan = buildPlan(delivered, profile(), true);
    expect(items(plan).some((i) => i.assignmentId === 12)).toBe(false);
    expect(reasons(plan, 1).join(' ')).not.toContain('Projeto final');
    expect(delivered.assignments.find((a) => a.id === 12)!.status).toBe('pendente');
  });

  it('trabalho que saiu do LEX também não entra no plano', () => {
    const s = situation();
    const left = situation({ assignments: s.assignments.map((a) => (a.id === 12 ? { ...a, leftLexAt: '2026-10-22T10:00:00.000Z' } : a)) });
    expect(items(buildPlan(left, profile(), true)).some((i) => i.assignmentId === 12)).toBe(false);
  });

  it('"quero focar em História": mais prioridade e mais tempo livre para ela até a data pedida', () => {
    const base = buildPlan(situation(), profile(), true);
    const plan = buildPlan(situation(), profile(), true, { adjustments: [{ kind: 'foco', subjectId: 2, until: '2026-10-29' }] });
    expect(reasons(plan, 2)).toContain('Você pediu foco até 29/10');
    expect(freeMinutes(plan, 2)).toBeGreaterThan(freeMinutes(base, 2));
  });

  it('sobrecarga: três trabalhos para amanhã passam do dia; marcar um como entregue fora do LEX alivia o dia', () => {
    const s = situation({
      assignments: [1, 2, 3].map((n) => ({ id: 30 + n, subjectId: 1, title: `Lista ${n}`, dueDate: '2026-10-24', status: 'pendente' as const, grade: null, deliveredOutsideAt: null, leftLexAt: null, share: 30 })),
    });
    const today = (p: ReturnType<typeof buildPlan>) => p.days[0]!;
    const over = buildPlan(s, profile(), true);
    expect(today(over).minutes).toBeGreaterThan(today(over).capacityMinutes);
    const relieved = buildPlan(
      { ...s, assignments: s.assignments.map((a) => (a.id === 31 ? { ...a, deliveredOutsideAt: '2026-10-22T10:00:00.000Z' } : a)) },
      profile(),
      true,
    );
    expect(today(over).minutes - today(relieved).minutes).toBe(240);
  });

  describe('sobrecarga: etapas em minutos e dentro da capacidade do dia', () => {
    const lists = (n: number, dueDate: string, share: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: 40 + i, subjectId: 1, title: `Lista ${i + 1}`, dueDate, status: 'pendente' as const, grade: null, deliveredOutsideAt: null, leftLexAt: null, share,
      }));
    const work = (p: ReturnType<typeof buildPlan>) => p.days.map((d) => d.items.filter((i) => i.kind === 'trabalho').reduce((n, i) => n + i.minutes, 0));

    it('o tamanho do trabalho não depende do foco: 3 trabalhos para amanhã dão 720 min com foco curto ou longo, nunca 1.200', () => {
      const s = situation({ assignments: lists(3, '2026-10-24', 30) });
      for (const focus of ['curto', 'medio', 'longo'] as const) {
        const plan = buildPlan(s, profile({ focus }), true);
        expect(work(plan)[0]).toBe(720);
      }
    });

    it('quando nada cabe, o dia passa da capacidade e o plano deixa isso visível (a tela avisa)', () => {
      const plan = buildPlan(situation({ assignments: lists(3, '2026-10-24', 30) }), profile(), true);
      const day = plan.days[0]!;
      expect(day.minutes).toBeGreaterThan(day.capacityMinutes);
      expect(plan.days.slice(1).every((d) => d.minutes <= d.capacityMinutes)).toBe(true);
    });

    it('com dias livres antes do prazo, cada dia fica dentro da capacidade, com 4 dias ou menos', () => {
      // Prazo na terça 27/10 (4 dias): prazo interno segunda 26/10, então sexta e segunda recebem as 4 etapas de cada trabalho.
      const plan = buildPlan(situation({ assignments: lists(2, '2026-10-27', 20), weeklyGoalMinutes: 1200 }), profile({ weeklyHours: 20 }), true);
      const w = work(plan);
      plan.days.forEach((d, i) => expect(w[i]!).toBeLessThanOrEqual(d.capacityMinutes));
      expect(w[0]! + w[3]!).toBe(300); // 2 trabalhos de 150 min, todos antes do prazo interno
      expect(w.slice(1, 3)).toEqual([0, 0]); // sábado e domingo ficam livres
      // as etapas de cada trabalho seguem em ordem
      for (const id of [40, 41]) {
        const stages = items(plan).filter((i) => i.assignmentId === id).flatMap((i) => i.title.split(' — ')[0]!.split(' + '));
        expect(stages).toEqual(['Entender o pedido', 'Pesquisar e esboçar', 'Produzir a primeira versão', 'Revisar com os critérios e entregar']);
      }
    });

    it('com mais dias, o trabalho se espalha e nenhum dia passa de 1 trabalho pesado mais as revisões', () => {
      const plan = buildPlan(situation({ assignments: lists(3, '2026-10-30', 20), weeklyGoalMinutes: 900 }), profile({ focus: 'longo', weeklyHours: 15 }), true);
      const w = work(plan);
      plan.days.forEach((d, i) => expect(w[i]!).toBeLessThanOrEqual(d.capacityMinutes));
      expect(Math.max(...w)).toBeLessThan(400);
    });
  });

  it('a ordem dos ajustes não muda o plano', () => {
    const adj: PlanAdjustment[] = [prova(), { kind: 'foco', subjectId: 1, until: '2026-10-27' }, { kind: 'tempo', weeklyMinutes: 180, from: TODAY, until: '2026-10-29' }];
    expect(buildPlan(situation(), profile(), true, { adjustments: [...adj].reverse() })).toEqual(
      buildPlan(situation(), profile(), true, { adjustments: adj }),
    );
  });
});
