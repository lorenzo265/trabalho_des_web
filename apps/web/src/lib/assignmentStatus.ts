import type { AssignmentStatus } from '@edumind/contracts';

/**
 * Como o app chama a situação de um trabalho na tela. O valor guardado continua sendo o do LEX (`pendente`,
 * `entregue`, `corrigido`); para o aluno, "pendente" é "a fazer" e "entregue" é "aguardando nota".
 */
export const ASSIGNMENT_STATUS_LABEL: Record<AssignmentStatus, string> = {
  pendente: 'A fazer',
  entregue: 'Aguardando nota',
  corrigido: 'Corrigido',
};
