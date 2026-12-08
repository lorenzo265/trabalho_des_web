import { Router } from 'express';
import {
  applyPlanDayInputSchema,
  PLAN_HORIZON_DAYS,
  studyAnswersSchema,
  type ApplyPlanDayResult,
  type StudyProfileResponse,
} from '@edumind/contracts';
import type { Ctx } from '../../context';
import { all, one } from '../../db/db';
import { HttpError } from '../../lib/errors';
import { addDays, dateInZone } from '../../lib/dates';
import { assertRealDate, parseBody, qsDate } from '../../lib/http';
import { requireAuth } from '../../middleware/auth';
import { insertGoal } from '../goals/repo';
import { loadStudyProfile, planFor, saveStudyProfile } from './repo';

/** Diagnóstico de estudo (perfil) e Plano de estudos dos próximos 7 dias. */
export function planRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db } = ctx;
  r.use(['/study-profile', '/study-plan'], requireAuth);

  const profileResponse = (userId: number): StudyProfileResponse => {
    const stored = loadStudyProfile(db, userId);
    return stored
      ? { answers: stored.answers, profile: stored.profile, updatedAt: stored.updatedAt }
      : { answers: null, profile: null, updatedAt: null };
  };

  r.get('/study-profile', (req, res) => {
    res.json(profileResponse(req.auth!.user.id));
  });

  r.put('/study-profile', (req, res) => {
    const userId = req.auth!.user.id;
    const answers = parseBody(studyAnswersSchema, req.body);
    // Só as disciplinas do próprio aluno contam como "difíceis".
    const own = new Set(all<{ id: number }>(db, 'select id from subjects where user_id = ?', userId).map((s) => s.id));
    answers.hardSubjects = [...new Set(answers.hardSubjects.filter((id) => own.has(id)))];
    saveStudyProfile(db, userId, answers, ctx.now());
    res.json(profileResponse(userId));
  });

  r.get('/study-plan', (req, res) => {
    const today = qsDate(req, 'today') ?? dateInZone(ctx.clock());
    assertRealDate(today);
    res.json(planFor(db, req.auth!.user.id, today));
  });

  // Leva as tarefas de um dia do plano para as Metas do dia (sem duplicar as que já estão lá).
  r.post('/study-plan/apply', (req, res) => {
    const userId = req.auth!.user.id;
    const input = parseBody(applyPlanDayInputSchema, req.body);
    assertRealDate(input.today);
    assertRealDate(input.date);
    if (input.date < input.today || input.date > addDays(input.today, PLAN_HORIZON_DAYS - 1)) {
      throw new HttpError(422, 'validation_error', 'Escolha um dia dentro do plano (hoje até daqui a 6 dias).');
    }
    const day = planFor(db, userId, input.today).days.find((d) => d.date === input.date);
    const result: ApplyPlanDayResult = { created: 0, skipped: 0 };
    db.transaction(() => {
      for (const item of day?.items ?? []) {
        const exists = one<{ id: number }>(
          db,
          'select id from daily_goals where user_id = ? and subject_id = ? and goal_date = ? and description = ?',
          userId, item.subjectId, item.date, item.title,
        );
        if (exists) {
          result.skipped += 1;
          continue;
        }
        insertGoal(db, userId, { subjectId: item.subjectId, goalDate: item.date, description: item.title, targetMinutes: item.minutes });
        result.created += 1;
      }
    })();
    res.json(result);
  });

  return r;
}
