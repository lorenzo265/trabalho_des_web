import { LIMITS, studyAnswersSchema, type StudyAnswers, type StudyPlan, type StudyProfile } from '@edumind/contracts';
import { one, run, type Db } from '../../db/db';
import type { StudyPlanContext } from '../chat/study-context';
import { activeAdjustments } from './adjustments';
import { buildPlan } from './engine';
import { defaultProfile, deriveProfile } from './profile';
import { loadStudentSituation, type StudentSituation } from '../situation';

export interface StoredProfile {
  answers: StudyAnswers;
  profile: StudyProfile;
  updatedAt: string;
}

/** Diagnóstico salvo do aluno, ou `null` (nunca fez, ou o JSON gravado não vale mais com o esquema atual). */
export function loadStudyProfile(db: Db, userId: number): StoredProfile | null {
  const row = one<{ answers: string; updated_at: string }>(db, 'select answers, updated_at from study_profiles where user_id = ?', userId);
  if (!row) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(row.answers);
  } catch {
    return null;
  }
  const parsed = studyAnswersSchema.safeParse(raw);
  if (!parsed.success) return null;
  return { answers: parsed.data, profile: deriveProfile(parsed.data), updatedAt: row.updated_at };
}

export function saveStudyProfile(db: Db, userId: number, answers: StudyAnswers, now: string): void {
  db.transaction(() => {
    run(
      db,
      `insert into study_profiles (user_id, answers, created_at, updated_at) values (?, ?, ?, ?)
       on conflict (user_id) do update set answers = excluded.answers, updated_at = excluded.updated_at`,
      userId, JSON.stringify(answers), now, now,
    );
    // A meta semanal do app passa a ser o tempo que o aluno disse ter no diagnóstico.
    const minutes = Math.max(LIMITS.weeklyGoalMinutesMin, Math.min(LIMITS.weeklyGoalMinutesMax, answers.weeklyHours * 60));
    run(db, 'update users set weekly_goal_minutes = ? where id = ?', minutes, userId);
  })();
}

/** Plano dos próximos 7 dias: lê a Situação do aluno, o diagnóstico e os ajustes que valem, e chama o motor (puro). */
export function planFor(db: Db, userId: number, today: string): StudyPlan {
  const stored = loadStudyProfile(db, userId);
  const situation = loadStudentSituation(db, userId, today);
  const profile = stored?.profile ?? defaultProfile(situation.weeklyGoalMinutes);
  const adjustments = activeAdjustments(db, userId, situation).map((i) => i.adjustment);
  return buildPlan(situation, profile, stored !== null, { adjustments });
}

/**
 * O que o Tutor IA recebe do plano: o modelo de estudo e as tarefas de hoje (só da disciplina da conversa, quando
 * há uma). `null` enquanto o aluno não fizer o diagnóstico: o tutor segue como antes.
 * Recebe a Situação já carregada: o turno do chat lê o banco uma vez só para o contexto e para o plano.
 */
export function studyPlanContext(db: Db, userId: number, subjectId: number | null, situation: StudentSituation): StudyPlanContext | null {
  const stored = loadStudyProfile(db, userId);
  if (!stored) return null;
  const adjustments = activeAdjustments(db, userId, situation).map((i) => i.adjustment);
  const plan = buildPlan(situation, stored.profile, true, { adjustments });
  const items = (plan.days[0]?.items ?? []).filter((i) => subjectId === null || i.subjectId === subjectId);
  return {
    headline: stored.profile.headline,
    insights: stored.profile.insights.map((i) => i.title),
    today: items.slice(0, 6).map((i) => ({ subject: i.subjectName, title: i.title, minutes: i.minutes })),
  };
}
