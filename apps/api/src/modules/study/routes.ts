import { Router } from 'express';
import {
  studySessionInputSchema,
  studySessionPatchSchema,
  type List,
  type StudySession,
  type StudySessionItem,
  type WeekStats,
} from '@edumind/contracts';
import type { Ctx } from '../../context';
import { all, insert, one, run } from '../../db/db';
import { addDays, daysBetween, mondayOf } from '../../lib/dates';
import { notFound } from '../../lib/errors';
import { assertRealDate, intParam, parseBody, qsDate } from '../../lib/http';
import { requireAuth } from '../../middleware/auth';
import { studentToday } from '../situation';
import { requireSubject } from '../subjects/repo';

interface SessionRow {
  id: number;
  subject_id: number;
  started_at: string;
  day: string;
  minutes: number;
  subject_name: string;
  subject_color: string;
}

const SESSION_SQL = `
  select ss.id, ss.subject_id, ss.started_at, ss.day, ss.minutes, s.name as subject_name, s.color as subject_color
  from study_sessions ss join subjects s on s.id = ss.subject_id`;

const toItem = (r: SessionRow): StudySessionItem => ({
  id: r.id,
  subjectId: r.subject_id,
  startedAt: r.started_at,
  day: r.day,
  minutes: r.minutes,
  subjectName: r.subject_name,
  subjectColor: r.subject_color,
});

/** No máximo isto por consulta: a tela mostra as sessões recentes, não o histórico inteiro. */
const SESSIONS_LIMIT = 200;

export function studyRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db } = ctx;
  r.use(['/study-sessions', '/stats'], requireAuth);

  r.post('/study-sessions', (req, res) => {
    const userId = req.auth!.user.id;
    const input = parseBody(studySessionInputSchema, req.body);
    assertRealDate(input.day, 'Dia');
    requireSubject(db, userId, input.subjectId);
    const id = insert(
      db,
      'insert into study_sessions (user_id, subject_id, started_at, day, minutes) values (?, ?, ?, ?, ?)',
      userId, input.subjectId, input.startedAt, input.day, input.minutes,
    );
    const body: StudySession = {
      id,
      subjectId: input.subjectId,
      startedAt: input.startedAt,
      day: input.day,
      minutes: input.minutes,
    };
    res.status(201).json(body);
  });

  // Lista do aluno, da mais recente para a mais antiga. `from` e `to` (inclusive) são opcionais.
  r.get('/study-sessions', (req, res) => {
    const from = qsDate(req, 'from');
    const to = qsDate(req, 'to');
    const rows = all<SessionRow>(
      db,
      `${SESSION_SQL} where ss.user_id = ? and (? is null or ss.day >= ?) and (? is null or ss.day <= ?)
       order by ss.day desc, ss.started_at desc, ss.id desc limit ${SESSIONS_LIMIT}`,
      req.auth!.user.id, from ?? null, from ?? null, to ?? null, to ?? null,
    );
    const body: List<StudySessionItem> = { items: rows.map(toItem) };
    res.json(body);
  });

  // Corrigir minutos, dia ou disciplina. Sessão de outro aluno = 404, como se não existisse.
  r.patch('/study-sessions/:id', (req, res) => {
    const userId = req.auth!.user.id;
    const id = intParam(req);
    const patch = parseBody(studySessionPatchSchema, req.body);
    const current = one<SessionRow>(db, `${SESSION_SQL} where ss.id = ? and ss.user_id = ?`, id, userId);
    if (!current) throw notFound('Sessão');
    if (patch.day !== undefined) assertRealDate(patch.day, 'Dia');
    if (patch.subjectId !== undefined) requireSubject(db, userId, patch.subjectId);
    run(
      db,
      'update study_sessions set subject_id = ?, day = ?, minutes = ? where id = ? and user_id = ?',
      patch.subjectId ?? current.subject_id, patch.day ?? current.day, patch.minutes ?? current.minutes, id, userId,
    );
    res.json(toItem(one<SessionRow>(db, `${SESSION_SQL} where ss.id = ?`, id)!));
  });

  r.delete('/study-sessions/:id', (req, res) => {
    const { changes } = run(db, 'delete from study_sessions where id = ? and user_id = ?', intParam(req), req.auth!.user.id);
    if (!changes) throw notFound('Sessão');
    res.status(204).end();
  });

  // Semana de segunda a domingo. `today` = data local do aluno (padrão: o mesmo "hoje" do Plano e do Tutor, no fuso do app).
  r.get('/stats/week', (req, res) => {
    const { user } = req.auth!;
    const today = studentToday(qsDate(req, 'today'), ctx.clock());
    const weekStart = mondayOf(qsDate(req, 'weekStart') ?? today);
    const weekEnd = addDays(weekStart, 6);

    const perDay = new Map(
      all<{ day: string; m: number }>(
        db,
        `select day, sum(minutes) m from study_sessions
         where user_id = ? and day between ? and ? group by day`,
        user.id, weekStart, weekEnd,
      ).map((x) => [x.day, x.m]),
    );
    const byDay = daysBetween(weekStart, weekEnd).map((date) => ({ date, minutes: perDay.get(date) ?? 0 }));

    const bySubject = all<{ id: number; name: string; color: string; m: number }>(
      db,
      `select s.id, s.name, s.color, sum(ss.minutes) m
       from study_sessions ss join subjects s on s.id = ss.subject_id
       where ss.user_id = ? and ss.day between ? and ?
       group by s.id order by m desc, s.name`,
      user.id, weekStart, weekEnd,
    ).map((x) => ({ subjectId: x.id, name: x.name, color: x.color, minutes: x.m }));

    const goals = one<{ total: number; done: number }>(
      db,
      `select count(*) total, coalesce(sum(done), 0) done from daily_goals where user_id = ? and goal_date = ?`,
      user.id, today,
    )!;
    // Disciplina concluída = ≥ 1 tópico e todos concluídos.
    const subjects = one<{ total: number; completed: number }>(
      db,
      `select count(*) total, coalesce(sum(case when tc > 0 and tc = dc then 1 else 0 end), 0) completed
       from (select
               (select count(*) from topics t where t.subject_id = s.id) tc,
               (select count(*) from topics t where t.subject_id = s.id and t.status = 'concluido') dc
             from subjects s where s.user_id = ?)`,
      user.id,
    )!;

    const body: WeekStats = {
      weekStart,
      totalMinutes: byDay.reduce((a, d) => a + d.minutes, 0),
      weeklyGoalMinutes: user.weekly_goal_minutes,
      byDay,
      bySubject,
      goalsToday: goals.total,
      goalsTodayDone: goals.done,
      subjectsTotal: subjects.total,
      subjectsCompleted: subjects.completed,
    };
    res.json(body);
  });

  return r;
}
