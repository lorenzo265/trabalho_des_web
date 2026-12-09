import { openDeadlines } from '@edumind/contracts';
import { dateInZone } from '../../lib/dates';
import type { SituationAssignment, SituationTopic, StudentSituation } from './load';

/**
 * As definições da Situação do aluno, num lugar só. Puras: recebem os tipos de `load.ts` e uma data.
 *
 * Trabalhos: as regras (`isToDo`, `isActionable`, `isStale`, `countsAsRemaining`, `assignmentState`) vivem em
 * `packages/contracts/src/assignmentState.ts`, as mesmas do front; aqui só são reexportadas para a API. Em resumo:
 *  - trabalho A FAZER (`isToDo`): no LEX e ainda não entregue (status `pendente` e sem entrega por fora);
 *  - trabalho SEM NOTA (`grade === null`): a fazer ou aguardando nota. Quais deles são "restantes" na Projeção de
 *    notas (`grades/calc.ts`) é `countsAsRemaining`, não uma tarefa do aluno;
 *  - tópico EM ABERTO (`isOpenTopic`): pendente ou estudando.
 *
 * Quais prazos ainda contam (janela de 7 dias de atraso) é regra de `packages/contracts/src/deadlines.ts`.
 */

export const isOpenTopic = (t: Pick<SituationTopic, 'status'>): boolean => t.status !== 'concluido';

export { isActionable, isStale, isToDo } from '@edumind/contracts';

/** Trabalhos acionáveis da situação, do prazo mais próximo ao mais distante (os vencidos primeiro). */
export const actionableAssignments = (s: StudentSituation): SituationAssignment[] => openDeadlines(s.assignments, s.today);

/**
 * "Hoje" do aluno: a data local que o cliente mandou (o navegador sabe o fuso) ou, sem ela, a data no fuso do app
 * (America/Sao_Paulo). Nunca a data UTC do servidor: às 22h30 de domingo em São Paulo já é segunda em UTC.
 */
export function studentToday(clientDate: string | undefined, now: Date): string {
  return clientDate ?? dateInZone(now);
}
