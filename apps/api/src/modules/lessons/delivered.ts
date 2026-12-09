import { isDelivered, isInLex } from '@edumind/contracts';
import { one, run, type Db } from '../../db/db';
import { DomainError } from '../../lib/errors';

/**
 * "Entreguei fora do LEX": a anotação do aluno num trabalho (e-mail, papel). O LEX continua dono da situação; a
 * anotação só tira o trabalho de "a fazer". É o único escritor de `assignments.delivered_outside_at`: a rota
 * `PATCH /assignments/:id` e a ação `assignment.deliver` (Plano de estudos, propostas do Tutor) passam por aqui.
 *
 * Marcar recusa trabalho que o LEX já mostra como entregue ou corrigido e trabalho que saiu do LEX (não há mais o que
 * entregar). Marcar de novo mantém o instante original. Desfazer é sempre permitido.
 * Devolve `true` quando algo foi gravado.
 */
export function setDeliveredOutside(db: Db, userId: number, assignmentId: number, delivered: boolean, now: string): boolean {
  const a = one<{ status: 'pendente' | 'entregue' | 'corrigido'; delivered_outside_at: string | null; left_lex_at: string | null }>(
    db,
    'select status, delivered_outside_at, left_lex_at from assignments where id = ? and user_id = ?',
    assignmentId, userId,
  );
  if (!a) throw new DomainError('not_found', 'Trabalho não encontrado.');
  if (!delivered) {
    if (a.delivered_outside_at === null) return false;
    run(db, 'update assignments set delivered_outside_at = null where id = ?', assignmentId);
    return true;
  }
  if (a.delivered_outside_at !== null) return false;
  if (!isInLex({ leftLexAt: a.left_lex_at })) throw new DomainError('invalid', 'Esse trabalho saiu do LEX: não há mais o que entregar.');
  if (isDelivered({ status: a.status, deliveredOutsideAt: null })) throw new DomainError('invalid', 'Esse trabalho já consta como entregue no LEX.');
  run(db, 'update assignments set delivered_outside_at = ? where id = ?', now, assignmentId);
  return true;
}
