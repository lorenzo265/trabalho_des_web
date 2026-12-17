import {
  currentStageOf,
  daysUntil,
  describeDeadline,
  isToDo,
  openDeadlines,
  TRACK_STAGE_COUNT,
  TRACK_STAGES,
  type Assignment,
  type PlanAdjustmentItem,
  type TrackSummary,
} from '@edumind/contracts';
import { formatDayMonth, weekdayShort } from './dates';

/**
 * Lógica pura da tela Hoje: quais entregas, em que ordem e o que dizer sobre o dia. Sem relógio (`today` é parâmetro) e sem IA:
 * as datas nunca passam por um modelo, e a frase do dia sai destas regras (não gasta a cota diária de IA, ADR 0003).
 */

export type DeliveryGroupKey = 'atrasadas' | 'hoje' | 'semana' | 'depois';

export interface DeliveryGroup {
  key: DeliveryGroupKey;
  title: string;
  items: Assignment[];
}

const GROUP_TITLE: Record<DeliveryGroupKey, string> = { atrasadas: 'Atrasadas', hoje: 'Hoje', semana: 'Nesta semana', depois: 'Depois' };

/** Prova não é entrega: vai para "Não deixe passar" (`upcomingExams`) e não para a lista de entregas nem para a contagem do dia. */
export const isDelivery = (a: Assignment): boolean => a.kind !== 'prova';

/** Entregas abertas (mesma regra do Tutor e do plano), do prazo mais próximo ao mais distante, em grupos que não saem vazios. */
export function groupDeliveries(assignments: readonly Assignment[], today: string): DeliveryGroup[] {
  const bucket = (a: Assignment): DeliveryGroupKey => {
    const left = daysUntil(a.dueDate, today);
    return left < 0 ? 'atrasadas' : left === 0 ? 'hoje' : left <= 7 ? 'semana' : 'depois';
  };
  const groups = new Map<DeliveryGroupKey, Assignment[]>();
  for (const a of openDeadlines(assignments, today).filter(isDelivery)) groups.set(bucket(a), [...(groups.get(bucket(a)) ?? []), a]);
  return (['atrasadas', 'hoje', 'semana', 'depois'] as const)
    .filter((k) => groups.has(k))
    .map((key) => ({ key, title: GROUP_TITLE[key], items: groups.get(key)! }));
}

export interface Exam {
  /** Chave estável na lista: `aluno-<id do ajuste>` ou `lex-<id do trabalho>`. */
  key: string;
  subjectId: number;
  title: string;
  date: string;
  /** `aluno`: a prova que o aluno informou (Ajuste do plano). `lex`: atividade do LEX que o nome indica como prova. */
  source: 'aluno' | 'lex';
  /** A atividade do LEX, para abrir a tela dela; `null` na prova que o aluno informou. */
  assignmentId: number | null;
  subjectName: string | null;
}

/**
 * Provas de hoje em diante, da mais próxima à mais distante: as que o aluno informou (Ajuste do plano do tipo prova) e as
 * atividades do LEX que são provas e ainda estão a fazer. A prova informada vale mais: se o LEX traz uma da mesma matéria no
 * mesmo dia, fica só a do aluno.
 */
export function upcomingExams(adjustments: readonly PlanAdjustmentItem[], assignments: readonly Assignment[], today: string): Exam[] {
  const informed: Exam[] = adjustments.flatMap((a) =>
    a.adjustment.kind === 'prova'
      ? [{ key: `aluno-${a.id}`, subjectId: a.adjustment.subjectId, title: a.adjustment.title, date: a.adjustment.date, source: 'aluno' as const, assignmentId: null, subjectName: null }]
      : [],
  );
  const fromLex: Exam[] = assignments
    .filter((a) => a.kind === 'prova' && isToDo(a) && !informed.some((e) => e.subjectId === a.subjectId && e.date === a.dueDate))
    .map((a) => ({ key: `lex-${a.id}`, subjectId: a.subjectId, title: a.title, date: a.dueDate, source: 'lex' as const, assignmentId: a.id, subjectName: a.subjectName }));
  return [...informed, ...fromLex]
    .filter((e) => daysUntil(e.date, today) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "sexta, 13/11 (em 7 dias)" */
export const examWhen = (date: string, today: string): string => `${weekdayShort(date)}, ${formatDayMonth(date)} (${describeDeadline(date, today).label})`;

/**
 * A frase do topo do Hoje. Só conta o que está aberto: atrasadas, de hoje e dos próximos 7 dias, mais a próxima prova.
 * Sem nada aberto e sem prova, diz isso e não inventa tarefa.
 */
export function daySummary(assignments: readonly Assignment[], exams: readonly Exam[], today: string): string {
  const open = openDeadlines(assignments, today).filter(isDelivery);
  const left = (a: Assignment) => daysUntil(a.dueDate, today);
  const overdue = open.filter((a) => left(a) < 0).length;
  const due0 = open.filter((a) => left(a) === 0).length;
  const week = open.filter((a) => left(a) > 0 && left(a) <= 7).length;
  const parts = [
    overdue > 0 ? `${plural(overdue, 'entrega atrasada', 'entregas atrasadas')}` : null,
    due0 > 0 ? `${plural(due0, 'entrega vence hoje', 'entregas vencem hoje')}` : null,
    week > 0 ? `${plural(week, 'entrega', 'entregas')} nos próximos 7 dias` : null,
  ].filter((p): p is string => p !== null);
  const exam = exams[0];
  const examText = exam ? `Próxima prova: ${exam.title}, ${examWhen(exam.date, today)}.` : null;
  if (parts.length === 0) return ['Nenhuma entrega aberta nos próximos 7 dias.', examText].filter(Boolean).join(' ');
  return [`${parts.join(' · ')}.`, examText].filter(Boolean).join(' ');
}

export interface TrackChip {
  label: string;
  /** `none` = ainda não começou; `going` = em andamento; `done` = as sete resolvidas. */
  tone: 'none' | 'going' | 'done';
  /** Texto do botão que abre a trilha. */
  action: 'Começar' | 'Continuar' | 'Rever';
}

/** O que a trilha diz ao lado do prazo: a etapa em que o aluno está. */
export function trackChip(summary: TrackSummary | undefined): TrackChip {
  if (!summary || summary.done + summary.skipped === 0) return { label: 'Trilha não começada', tone: 'none', action: 'Começar' };
  if (summary.currentStage === null) return { label: 'Trilha concluída', tone: 'done', action: 'Rever' };
  const stage = TRACK_STAGES[summary.currentStage - 1]!;
  return { label: `Etapa ${summary.currentStage} de ${TRACK_STAGE_COUNT}: ${stage.title}`, tone: 'going', action: 'Continuar' };
}

/** Etapa em andamento de uma lista completa de etapas (a página da trilha). */
export { currentStageOf };
