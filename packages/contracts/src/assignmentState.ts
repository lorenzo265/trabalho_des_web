import { daysUntil, deadlineUrgency } from './deadlines';
import type { AssignmentStatus } from './lessons';

/**
 * A situação de um trabalho, definida num lugar só: o front (lembretes, painel, notas) e a API (plano, Tutor,
 * projeção de notas) perguntam a estas funções. Puras: sem relógio, `today` é sempre parâmetro.
 *
 * O LEX guarda `status` (`pendente`, `entregue`, `corrigido`) e a `grade`. O app soma duas anotações do aluno:
 *  - `deliveredOutsideAt`: o aluno entregou por fora do LEX (e-mail, papel); o LEX continua "pendente";
 *  - `leftLexAt`: o trabalho sumiu do LEX na última leitura.
 */

export type AssignmentFacts = {
  status: AssignmentStatus;
  grade: number | null;
  /** AAAA-MM-DD. */
  dueDate: string;
  /** Instante (ISO) em que o aluno marcou como entregue fora do LEX; `null` se não marcou. */
  deliveredOutsideAt: string | null;
  /** Instante (ISO) em que o trabalho deixou de aparecer no LEX; `null` enquanto aparece. */
  leftLexAt: string | null;
};

/** Quantos dias um trabalho que saiu do LEX fica visível antes de ser esquecido. */
export const LEFT_LEX_RETENTION_DAYS = 30;

/** O trabalho ainda aparece no LEX. */
export const isInLex = (a: Pick<AssignmentFacts, 'leftLexAt'>): boolean => a.leftLexAt === null;

/**
 * Saiu do LEX há menos de `LEFT_LEX_RETENTION_DAYS` dias (pela data UTC da marca): é o que a tela ainda mostra, riscado.
 * Passado esse prazo o app esquece o trabalho (a retenção apaga o que não tem nota nem anotação).
 */
export const isRecentlyLeftLex = (a: Pick<AssignmentFacts, 'leftLexAt'>, today: string): boolean =>
  a.leftLexAt !== null && daysUntil(a.leftLexAt.slice(0, 10), today) > -LEFT_LEX_RETENTION_DAYS;

/** O aluno já entregou: o LEX recebeu (`entregue`, `corrigido`) ou o aluno avisou que entregou por fora. */
export const isDelivered = (a: Pick<AssignmentFacts, 'status' | 'deliveredOutsideAt'>): boolean =>
  a.status !== 'pendente' || a.deliveredOutsideAt !== null;

/** A fazer: está no LEX e o aluno ainda não entregou. */
export const isToDo = (a: Pick<AssignmentFacts, 'status' | 'deliveredOutsideAt' | 'leftLexAt'>): boolean =>
  isInLex(a) && !isDelivered(a);

/**
 * Antigo (`stale`): a fazer e vencido há mais de 7 dias (`DEADLINE_OVERDUE_DAYS`). O LEX mantém como "pendente" para
 * sempre o que o aluno não entregou; passado esse prazo o app deixa de cobrar.
 */
export const isStale = (a: Pick<AssignmentFacts, 'status' | 'deliveredOutsideAt' | 'leftLexAt' | 'dueDate'>, today: string): boolean =>
  isToDo(a) && deadlineUrgency(daysUntil(a.dueDate, today)) === 'stale';

/** A fazer e ainda cobrado em `today`: vence de hoje em diante ou venceu há até 7 dias. */
export const isActionable = (a: Pick<AssignmentFacts, 'status' | 'deliveredOutsideAt' | 'leftLexAt' | 'dueDate'>, today: string): boolean =>
  isToDo(a) && !isStale(a, today);

/**
 * Trabalhos que ainda pedem ação hoje, do prazo mais próximo ao mais distante (empate: a ordem de entrada). É a lista
 * que o Tutor, o plano e o painel ("Prazos próximos") enxergam.
 */
export function openDeadlines<T extends Pick<AssignmentFacts, 'status' | 'deliveredOutsideAt' | 'leftLexAt' | 'dueDate'>>(
  items: readonly T[],
  today: string,
): T[] {
  return items.filter((a) => isActionable(a, today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/**
 * "Restante" da projeção de notas: está no LEX, sem nota e não é antigo. O antigo conta zero na média final e o que
 * saiu do LEX não conta.
 */
export const countsAsRemaining = (a: AssignmentFacts, today: string): boolean => isInLex(a) && a.grade === null && !isStale(a, today);

export type AssignmentState = 'saiu_do_lex' | 'corrigido' | 'aguardando_nota' | 'entregue_fora' | 'antigo' | 'a_fazer';

/** Um nome só para a situação do trabalho, na ordem: saiu do LEX, com nota, entregue ao LEX, entregue fora, antigo, a fazer. */
export function assignmentState(a: AssignmentFacts, today: string): AssignmentState {
  if (!isInLex(a)) return 'saiu_do_lex';
  if (a.grade !== null) return 'corrigido';
  if (a.status !== 'pendente') return 'aguardando_nota';
  if (a.deliveredOutsideAt !== null) return 'entregue_fora';
  return isStale(a, today) ? 'antigo' : 'a_fazer';
}
