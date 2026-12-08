/**
 * Prazos dos trabalhos: regras puras usadas pelo front (lembretes, painel) e pela API (Tutor, plano de estudos).
 *
 * Sem relógio e sem fuso: `today` é sempre parâmetro. O front passa a data local do aluno; a API, a que o front
 * mandou (ou a do fuso do app). A conta de dias usa UTC só como aritmética de calendário, então dá o mesmo
 * resultado no navegador e no servidor, em qualquer fuso.
 */

/** Um trabalho atrasado há até 7 dias ainda pede ação (lembrete, tarefa no plano, Tutor); depois disso sai das listas de prazos. */
export const DEADLINE_OVERDUE_DAYS = 7;
/** "Em breve" = vence em até 3 dias. */
export const DEADLINE_SOON_DAYS = 3;

/**
 * - `stale`: venceu há mais de 7 dias (não entra em lembretes, plano nem "prazos próximos");
 * - `overdue`: venceu há 1 a 7 dias;
 * - `today` / `tomorrow`;
 * - `soon`: em 2 a 3 dias;
 * - `later`: em 4 dias ou mais.
 */
export type DeadlineUrgency = 'stale' | 'overdue' | 'today' | 'tomorrow' | 'soon' | 'later';

export interface Deadline {
  /** Dias de calendário de `today` até o prazo (negativo = já venceu). */
  daysLeft: number;
  urgency: DeadlineUrgency;
  /** "hoje", "amanhã", "em 3 dias", "venceu ontem", "venceu há 2 dias". */
  label: string;
}

const dayNumber = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000;
};

/** Dias de `today` até `dueDate` (datas AAAA-MM-DD); negativo se o prazo já passou. */
export function daysUntil(dueDate: string, today: string): number {
  return Math.round(dayNumber(dueDate) - dayNumber(today));
}

export function deadlineUrgency(daysLeft: number): DeadlineUrgency {
  if (daysLeft < -DEADLINE_OVERDUE_DAYS) return 'stale';
  if (daysLeft < 0) return 'overdue';
  if (daysLeft === 0) return 'today';
  if (daysLeft === 1) return 'tomorrow';
  if (daysLeft <= DEADLINE_SOON_DAYS) return 'soon';
  return 'later';
}

/** Prazo relativo em português, sem verbo para o futuro ("amanhã") e com verbo para o passado ("venceu ontem"). */
export function dueLabel(daysLeft: number): string {
  if (daysLeft === 0) return 'hoje';
  if (daysLeft === 1) return 'amanhã';
  if (daysLeft > 1) return `em ${daysLeft} dias`;
  return daysLeft === -1 ? 'venceu ontem' : `venceu há ${-daysLeft} dias`;
}

export function describeDeadline(dueDate: string, today: string): Deadline {
  const daysLeft = daysUntil(dueDate, today);
  return { daysLeft, urgency: deadlineUrgency(daysLeft), label: dueLabel(daysLeft) };
}

/**
 * Trabalhos que ainda pedem ação hoje: pendentes, futuros ou atrasados há até 7 dias, do prazo mais próximo ao mais
 * distante (empate: a ordem de entrada). É a lista que o Tutor, o plano e o painel ("Prazos próximos") enxergam.
 */
export function openDeadlines<T extends { status: string; dueDate: string }>(items: readonly T[], today: string): T[] {
  return items
    .filter((a) => a.status === 'pendente' && deadlineUrgency(daysUntil(a.dueDate, today)) !== 'stale')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
