import { assignmentState, describeDeadline, type AssignmentState, type ProjectionStatus } from '@edumind/contracts';
import type { Db } from '../../db/db';
import { weekdayName } from '../../lib/dates';
import { actionableAssignments, isOpenTopic, isStale, loadStudentSituation, type StudentSituation } from '../situation';

/**
 * Contexto de estudo que o Professor Tutor recebe junto do prompt: um recorte da Situação do aluno (tópicos em
 * aberto, próximas aulas, trabalhos a fazer e a projeção de notas da disciplina em foco). Os títulos podem vir do portal da faculdade (conteúdo de terceiros), então tudo passa por
 * `clean` e vai dentro de um bloco delimitado que o prompt manda tratar como DADO, nunca como instrução.
 */

export interface StudyTopic {
  subject?: string;
  title: string;
  status: 'pendente' | 'estudando';
  dueDate: string | null;
}
export interface StudyLesson {
  subject?: string;
  date: string;
  start: string;
  end: string;
  topic: string | null;
  room: string | null;
}
export interface StudyAssignment {
  subject?: string;
  title: string;
  dueDate: string;
  status: 'pendente' | 'entregue' | 'corrigido';
  /** A situação do trabalho (regra de `packages/contracts`): o texto do Tutor depende dela, não do status cru do LEX. */
  state: AssignmentState;
  grade: number | null;
}

export interface StudyData {
  today: string;
  /** `null` = conversa geral (visão de todas as disciplinas). */
  subject: { name: string; /** Nome no LEX (só quando o aluno deu um apelido diferente). */ officialName?: string | null; topicTotal: number; topicDone: number } | null;
  topics: StudyTopic[];
  lessons: StudyLesson[];
  assignments: StudyAssignment[];
  /** Trabalhos a fazer que venceram há mais de 7 dias (regra de `packages/contracts`): só a contagem, sem os títulos. */
  staleAssignments: number;
  /** Só na visão geral: tópicos em aberto por disciplina. */
  openTopicsBySubject: { name: string; open: number }[];
  /** Projeção de notas da disciplina em foco; ausente na visão geral e sem trabalhos. */
  grades?: StudyGrades;
  /** Diagnóstico e plano de hoje; ausente quando o aluno ainda não fez o diagnóstico. */
  plan?: StudyPlanContext;
}

export interface StudyGrades {
  target: number;
  average: number | null;
  needed: number | null;
  status: Exclude<ProjectionStatus, 'no_data'>;
  gradedCount: number;
  remainingCount: number;
}

export interface StudyPlanContext {
  /** Resumo do modelo de estudo do aluno (blocos, forma de praticar, revisões). */
  headline: string;
  /** Títulos dos pontos de atenção do diagnóstico. */
  insights: string[];
  /** Tarefas do plano para hoje (da disciplina da conversa, quando há uma). */
  today: { subject: string; title: string; minutes: number }[];
}

/** Resumo estruturado (para o tutor de demonstração, que não lê o texto do prompt). */
export interface StudyHint {
  openTopics: number;
  nextDue: { title: string; dueDate: string } | null;
  /** Só quando o aluno fez o diagnóstico: as primeiras tarefas do plano de hoje. */
  planToday?: { title: string; minutes: number }[];
}

export const OPEN_TAG = '<dados_do_aluno>';
export const CLOSE_TAG = '</dados_do_aluno>';

const MAX_TOPICS = 15;
const MAX_LESSONS = 5;
const MAX_PENDING_ASSIGNMENTS = 8;
const MAX_GRADED = 3;

/** Uma linha só, sem as marcas do delimitador, tamanho limitado. */
export function clean(s: string | null | undefined, max = 100): string {
  const flat = (s ?? '').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** "Redes" ou, quando o aluno deu apelido: "Redes (no LEX: Redes de Computadores II)". */
export const withLexName = (s: { name: string; officialName?: string | null }): string =>
  s.officialName ? `${clean(s.name, 60)} (no LEX: ${clean(s.officialName, 80)})` : clean(s.name, 60);

const fmtGrade = (g: number): string => String(Math.round(g * 100) / 100).replace('.', ',');

// ---------------------------------------------------------------------------
// Recorte da Situação do aluno (puro)
// ---------------------------------------------------------------------------

/** Atalho: lê a Situação do aluno e faz o recorte do Tutor. O turno do chat usa `studyDataFrom` com a situação já lida. */
export function loadStudyData(db: Db, userId: number, subjectId: number | null, today: string): StudyData {
  return studyDataFrom(loadStudentSituation(db, userId, today), subjectId);
}

/** Prazo nulo vai para o fim. */
const byDue = (a: string | null, b: string | null): number => (a === null ? 1 : 0) - (b === null ? 1 : 0) || (a ?? '').localeCompare(b ?? '');

/**
 * O que o Tutor vê da Situação do aluno. Com `subjectId` o escopo é SEMPRE essa disciplina: se ela não estiver na
 * situação (é de outro usuário ou não existe), não volta nada (e nada vaza).
 * Quais trabalhos a fazer ainda contam é regra da Situação (`actionableAssignments`, de `packages/contracts`): o
 * "Em atraso" do LEX que venceu há meses não toma o lugar do que vence amanhã; dos antigos fica só a contagem.
 */
export function studyDataFrom(s: StudentSituation, subjectId: number | null): StudyData {
  const focus = subjectId === null ? null : s.subjects.find((x) => x.id === subjectId);
  if (focus === undefined) {
    return { today: s.today, subject: null, topics: [], lessons: [], assignments: [], staleAssignments: 0, openTopicsBySubject: [] };
  }
  const scoped = focus !== null;
  const subjects = focus ? [focus] : s.subjects;
  const nameOf = new Map(subjects.map((x) => [x.id, x.name]));
  const withName = (id: number) => (scoped ? {} : { subject: nameOf.get(id)! });

  // Em aberto, prazo mais próximo primeiro; sem prazo, na ordem do plano de ensino (alternando as disciplinas).
  const topics = subjects
    .flatMap((sub) => sub.topics.map((t, rank) => ({ subjectId: sub.id, t, rank })))
    .filter((x) => isOpenTopic(x.t))
    .sort((x, y) => byDue(x.t.dueDate, y.t.dueDate) || x.rank - y.rank)
    .slice(0, MAX_TOPICS)
    .map(({ subjectId: id, t }) => ({ ...withName(id), title: t.title, status: t.status as StudyTopic['status'], dueDate: t.dueDate }));
  const lessons = s.lessons
    .filter((l) => nameOf.has(l.subjectId) && l.date >= s.today)
    .slice(0, MAX_LESSONS)
    .map((l) => ({ ...withName(l.subjectId), date: l.date, start: l.start, end: l.end, topic: l.topic, room: l.room }));
  const inScope = s.assignments.filter((a) => nameOf.has(a.subjectId));
  const toDo = actionableAssignments({ ...s, assignments: inScope }).slice(0, MAX_PENDING_ASSIGNMENTS);
  const staleAssignments = inScope.filter((a) => isStale(a, s.today)).length;
  // Só na conversa de uma disciplina: os corrigidos mais recentes.
  const withGrade = scoped ? inScope.filter((a) => assignmentState(a, s.today) === 'corrigido').reverse().slice(0, MAX_GRADED) : [];
  const p = focus?.projection;

  return {
    today: s.today,
    subject: focus ? { name: focus.name, ...(focus.officialName && focus.officialName !== focus.name ? { officialName: focus.officialName } : {}), topicTotal: focus.topics.length, topicDone: focus.topics.filter((t) => !isOpenTopic(t)).length } : null,
    topics,
    lessons,
    assignments: [...toDo, ...withGrade].map((a) => ({ ...withName(a.subjectId), title: a.title, dueDate: a.dueDate, status: a.status, state: assignmentState(a, s.today), grade: a.grade })),
    staleAssignments,
    openTopicsBySubject: scoped
      ? []
      : s.subjects
          .map((x) => ({ name: x.name, open: x.topics.filter(isOpenTopic).length }))
          .filter((x) => x.open > 0)
          .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name))
          .slice(0, 8),
    ...(p && p.status !== 'no_data'
      ? { grades: { target: p.target, average: p.average, needed: p.needed, status: p.status, gradedCount: p.gradedCount, remainingCount: p.remainingCount } }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Texto (puro)
// ---------------------------------------------------------------------------

/** Bloco para o prompt de sistema; `null` se não há nada a contar. */
export function renderStudyContext(d: StudyData): string | null {
  const empty = !d.topics.length && !d.lessons.length && !d.assignments.length && !d.staleAssignments && !d.openTopicsBySubject.length && !d.plan && !d.grades;
  if (empty) return null;

  const tag = (s?: string) => (s ? `[${clean(s, 40)}] ` : '');
  const lines: string[] = [`Hoje é ${d.today} (${weekdayName(d.today)}).`];

  if (d.subject) {
    lines.push(`Disciplina em foco: ${withLexName(d.subject)} — ${d.subject.topicDone} de ${d.subject.topicTotal} tópicos concluídos.`);
  } else if (d.openTopicsBySubject.length) {
    lines.push('Tópicos em aberto por disciplina: ' + d.openTopicsBySubject.map((s) => `${clean(s.name, 40)} (${s.open})`).join('; ') + '.');
  }

  if (d.grades) lines.push(gradesLine(d.grades));

  if (d.topics.length) {
    lines.push('Tópicos para estudar (os de prazo mais próximo primeiro):');
    for (const t of d.topics) {
      lines.push(`- ${tag(t.subject)}${clean(t.title)} (${t.status})${t.dueDate ? ` — prazo ${t.dueDate}` : ''}`);
    }
  }
  if (d.lessons.length) {
    lines.push('Próximas aulas:');
    for (const l of d.lessons) {
      lines.push(`- ${tag(l.subject)}${l.date} ${l.start}–${l.end}${l.topic ? ` — ${clean(l.topic)}` : ''}${l.room ? ` (${clean(l.room, 40)})` : ''}`);
    }
  }
  if (d.assignments.length) {
    lines.push('Trabalhos:');
    for (const a of d.assignments) {
      lines.push(
        a.state === 'a_fazer'
          ? `- ${tag(a.subject)}${clean(a.title)} — prazo ${a.dueDate} (${describeDeadline(a.dueDate, d.today).label}), a fazer`
          : `- ${tag(a.subject)}${clean(a.title)} — ${a.status === 'entregue' ? 'aguardando nota' : a.status}${a.grade !== null ? `, nota ${fmtGrade(a.grade)}` : ''}`,
      );
    }
  }
  if (d.staleAssignments > 0) {
    lines.push(
      d.staleAssignments === 1
        ? '1 trabalho antigo ainda consta como a fazer (venceu há mais de 7 dias).'
        : `${d.staleAssignments} trabalhos antigos ainda constam como a fazer (venceram há mais de 7 dias).`,
    );
  }
  if (d.plan) {
    const insights = d.plan.insights.length ? ` Pontos de atenção: ${d.plan.insights.map((i) => clean(i, 80)).join('; ')}.` : '';
    lines.push(`Modelo de estudo do aluno (diagnóstico): ${clean(d.plan.headline, 200)}.${insights}`);
    if (d.plan.today.length) {
      lines.push('Plano de hoje:');
      for (const i of d.plan.today) lines.push(`- ${tag(i.subject)}${clean(i.title, 160)} (${i.minutes} min)`);
    }
  }
  return [OPEN_TAG, ...lines, CLOSE_TAG].join('\n');
}

/** Uma linha com a Projeção de notas (as mesmas contas da tela de notas, `grades/calc.ts`). */
export function gradesLine(g: StudyGrades): string {
  const now = g.average === null ? 'ainda sem nota lançada' : `média atual ${fmtGrade(g.average)} (${g.gradedCount} trabalho(s) com nota)`;
  const target = fmtGrade(g.target);
  const needed = fmtGrade(g.needed ?? 0);
  switch (g.status) {
    case 'achieved':
      return `Notas: ${now}; a meta ${target} já está garantida.`;
    case 'on_track':
    case 'possible':
      return `Notas: ${now}; para fechar com ${target}, precisa de média ${needed} nos ${g.remainingCount} trabalho(s) sem nota (a fazer ou aguardando nota).`;
    case 'impossible':
      return `Notas: ${now}; a meta ${target} não fecha mais (precisaria de ${needed} nos ${g.remainingCount} trabalho(s) sem nota).`;
    case 'final_ok':
    case 'final_fail':
      return `Notas: média final ${fmtGrade(g.average ?? 0)} (meta ${target}).`;
  }
}

/** Resumo curto para o tutor de demonstração. */
export function summarizeStudy(d: StudyData): StudyHint {
  const next = d.assignments.find((a) => a.state === 'a_fazer' && a.dueDate >= d.today);
  return {
    openTopics: d.subject ? d.subject.topicTotal - d.subject.topicDone : d.openTopicsBySubject.reduce((n, s) => n + s.open, 0),
    nextDue: next ? { title: clean(next.title), dueDate: next.dueDate } : null,
    ...(d.plan ? { planToday: d.plan.today.slice(0, 3).map((i) => ({ title: clean(i.title), minutes: i.minutes })) } : {}),
  };
}
