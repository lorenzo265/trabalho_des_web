/**
 * Situação do aluno: interface do módulo (o seam). Quem lê importa daqui, não de `load.ts` nem de `rules.ts`.
 *  - `loadStudentSituation`: a única leitura no banco (7 consultas fixas);
 *  - regras puras: o que é "a fazer", "em aberto", "acionável" e "hoje".
 */
export {
  loadStudentSituation,
  type SituationAssignment,
  type SituationLesson,
  type SituationSubject,
  type SituationTopic,
  type StudentSituation,
} from './load';
export { actionableAssignments, isActionable, isOpenTopic, isStale, isToDo, studentToday } from './rules';
