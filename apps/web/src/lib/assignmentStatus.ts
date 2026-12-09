import type { AssignmentState, AssignmentStatus } from '@edumind/contracts';

/**
 * Como o app chama a situação de um trabalho na tela. O valor guardado continua sendo o do LEX (`pendente`,
 * `entregue`, `corrigido`); para o aluno, "pendente" é "a fazer" e "entregue" é "aguardando nota".
 */
export const ASSIGNMENT_STATUS_LABEL: Record<AssignmentStatus, string> = {
  pendente: 'A fazer',
  entregue: 'Aguardando nota',
  corrigido: 'Corrigido',
};

/** O mesmo, por estado do trabalho (regra de `packages/contracts/src/assignmentState.ts`). */
export const ASSIGNMENT_STATE_LABEL: Record<AssignmentState, string> = {
  saiu_do_lex: 'Saiu do LEX',
  corrigido: 'Corrigido',
  aguardando_nota: 'Aguardando nota',
  entregue_fora: 'Entregue fora do LEX',
  antigo: 'Antigo',
  a_fazer: 'A fazer',
};
