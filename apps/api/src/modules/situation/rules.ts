import { deadlineUrgency, daysUntil, openDeadlines } from '@edumind/contracts';
import { dateInZone } from '../../lib/dates';
import type { SituationAssignment, SituationTopic, StudentSituation } from './load';

/**
 * As definições da Situação do aluno, num lugar só. Puras: recebem os tipos de `load.ts` e uma data.
 *
 * O app usava "pendente" para coisas diferentes; aqui cada uma tem nome próprio:
 *  - trabalho A FAZER (`isToDo`): o LEX ainda não recebeu a entrega (status `pendente`, que continua assim nos dados);
 *  - trabalho SEM NOTA (`grade === null`): a fazer ou aguardando nota (entregue, esperando correção). É o "restante"
 *    da Projeção de notas (`grades/calc.ts`), não uma tarefa do aluno;
 *  - tópico EM ABERTO (`isOpenTopic`): pendente ou estudando.
 *
 * Quais prazos ainda contam é regra de `packages/contracts/src/deadlines.ts` (a mesma dos lembretes e do painel):
 * este módulo só a aplica, não repete a janela de dias.
 */

export const isOpenTopic = (t: Pick<SituationTopic, 'status'>): boolean => t.status !== 'concluido';

export const isToDo = (a: Pick<SituationAssignment, 'status'>): boolean => a.status === 'pendente';

/**
 * A fazer e ainda acionável em `today`: vence de hoje em diante ou venceu há até 7 dias (`DEADLINE_OVERDUE_DAYS`).
 * Mais antigo que isso o LEX mantém como "pendente" para sempre (o aluno não entregou e não vai entregar).
 */
export function isActionable(a: Pick<SituationAssignment, 'status' | 'dueDate'>, today: string): boolean {
  return isToDo(a) && deadlineUrgency(daysUntil(a.dueDate, today)) !== 'stale';
}

/** Trabalhos acionáveis da situação, do prazo mais próximo ao mais distante (os vencidos primeiro). */
export const actionableAssignments = (s: StudentSituation): SituationAssignment[] => openDeadlines(s.assignments, s.today);

/**
 * "Hoje" do aluno: a data local que o cliente mandou (o navegador sabe o fuso) ou, sem ela, a data no fuso do app
 * (America/Sao_Paulo). Nunca a data UTC do servidor: às 22h30 de domingo em São Paulo já é segunda em UTC.
 */
export function studentToday(clientDate: string | undefined, now: Date): string {
  return clientDate ?? dateInZone(now);
}
