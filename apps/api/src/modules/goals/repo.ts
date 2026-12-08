import { insert, type Db } from '../../db/db';

export interface NewGoal {
  subjectId: number;
  goalDate: string;
  description: string;
  targetMinutes: number | null;
}

/**
 * Grava uma meta do dia. Quem chama já validou a entrada e confirmou que a disciplina é do usuário
 * (rota de Metas e "Levar para as metas" do Plano de estudos).
 */
export function insertGoal(db: Db, userId: number, g: NewGoal): number {
  return insert(
    db,
    `insert into daily_goals (user_id, subject_id, goal_date, description, target_minutes)
     values (?, ?, ?, ?, ?)`,
    userId, g.subjectId, g.goalDate, g.description, g.targetMinutes,
  );
}
