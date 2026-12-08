import type { GradeProjection } from '@edumind/contracts';
import { all, one, type Db } from '../../db/db';
import { addDays, dateInZone } from '../../lib/dates';
import { computeProjection, type GradeInput } from '../grades/calc';

/**
 * Situação do aluno: tudo o que o plano precisa saber, lido de uma vez (disciplinas com a projeção de nota,
 * tópicos, trabalhos, aulas próximas, tempo estudado recente e pastas de materiais). Só leitura; o motor do plano
 * (`engine.ts`) é puro e recebe este objeto, então os testes do motor não precisam de banco.
 */

export interface SituationTopic {
  id: number;
  title: string;
  status: 'pendente' | 'estudando' | 'concluido';
  dueDate: string | null;
  /** Data local em que foi concluído (base das revisões espaçadas). */
  doneDate: string | null;
}

export interface SituationAssignment {
  id: number;
  subjectId: number;
  title: string;
  dueDate: string;
  status: 'pendente' | 'entregue' | 'corrigido';
  grade: number | null;
  /** Peso do trabalho na média da disciplina, em % (0–100). */
  share: number;
  /**
   * `true` quando o aluno ainda não informou nenhum peso na disciplina. O `share` continua valendo para as contas
   * (todos iguais), mas o plano não diz ao aluno quanto o trabalho vale na média.
   */
  defaultWeight?: boolean;
}

export interface SituationLesson {
  subjectId: number;
  date: string;
  topic: string | null;
}

export interface SituationSubject {
  id: number;
  name: string;
  color: string;
  projection: GradeProjection;
  /** Na ordem do plano de ensino (posição). */
  topics: SituationTopic[];
  /** Pastas de primeiro nível dos materiais enviados (ex.: "Listas de exercícios"). */
  materialFolders: string[];
  /** Minutos estudados nos últimos 14 dias (cronômetro). */
  recentMinutes: number;
}

export interface StudentSituation {
  today: string;
  weeklyGoalMinutes: number;
  subjects: SituationSubject[];
  /** Todos os trabalhos (pendentes e entregues), por prazo. */
  assignments: SituationAssignment[];
  /** Aulas de `today − 3` a `today + 14`. */
  lessons: SituationLesson[];
}

const RECENT_DAYS = 14;
const MAX_FOLDERS = 4;

export function loadStudentSituation(db: Db, userId: number, today: string): StudentSituation {
  const user = one<{ weekly_goal_minutes: number }>(db, 'select weekly_goal_minutes from users where id = ?', userId);
  const subjects = all<{ id: number; name: string; color: string; target_average: number }>(
    db,
    'select id, name, color, target_average from subjects where user_id = ? order by name collate nocase, id',
    userId,
  );
  const topics = all<{ id: number; subject_id: number; title: string; status: SituationTopic['status']; due_date: string | null; done_at: string | null }>(
    db,
    `select t.id, t.subject_id, t.title, t.status, t.due_date, t.done_at
     from topics t join subjects s on s.id = t.subject_id
     where s.user_id = ? order by t.subject_id, t.position, t.id`,
    userId,
  );
  const assignments = all<{ id: number; subject_id: number; title: string; due_date: string; status: SituationAssignment['status']; grade: number | null; weight: number; weight_informed: number }>(
    db,
    'select id, subject_id, title, due_date, status, grade, weight, weight_informed from assignments where user_id = ? order by due_date, id',
    userId,
  );
  const lessons = all<{ subject_id: number; date: string; topic: string | null }>(
    db,
    'select subject_id, date, topic from lessons where user_id = ? and date between ? and ? order by date, start_time, id',
    userId, addDays(today, -3), addDays(today, 14),
  );
  const minutes = all<{ subject_id: number; minutes: number }>(
    db,
    'select subject_id, sum(minutes) as minutes from study_sessions where user_id = ? and day > ? and day <= ? group by subject_id',
    userId, addDays(today, -RECENT_DAYS), today,
  );
  const folders = all<{ subject_id: number; folder: string }>(
    db,
    `select subject_id, json_extract(folders, '$[0]') as folder, count(*) as n
     from materials where user_id = ? and status = 'ok' and json_extract(folders, '$[0]') is not null
     group by subject_id, folder order by subject_id, n desc, folder`,
    userId,
  );

  const gradeInputs = new Map<number, GradeInput[]>();
  for (const a of assignments) {
    const list = gradeInputs.get(a.subject_id) ?? [];
    list.push({ id: a.id, title: a.title, dueDate: a.due_date, status: a.status, grade: a.grade, weight: a.weight });
    gradeInputs.set(a.subject_id, list);
  }
  const projections = new Map(
    subjects.map((s) => [s.id, computeProjection(s.id, s.target_average, gradeInputs.get(s.id) ?? [])] as const),
  );
  const shareOf = new Map<number, number>();
  for (const p of projections.values()) for (const i of p.items) shareOf.set(i.id, i.share);
  const minutesOf = new Map(minutes.map((m) => [m.subject_id, m.minutes]));
  const weighted = new Set(assignments.filter((a) => a.weight_informed === 1).map((a) => a.subject_id));

  return {
    today,
    weeklyGoalMinutes: user?.weekly_goal_minutes ?? 600,
    subjects: subjects.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      projection: projections.get(s.id)!,
      topics: topics
        .filter((t) => t.subject_id === s.id)
        .map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          dueDate: t.due_date,
          doneDate: t.status === 'concluido' && t.done_at ? dateInZone(new Date(t.done_at)) : null,
        })),
      materialFolders: folders.filter((f) => f.subject_id === s.id).slice(0, MAX_FOLDERS).map((f) => f.folder),
      recentMinutes: minutesOf.get(s.id) ?? 0,
    })),
    assignments: assignments.map((a) => ({
      id: a.id,
      subjectId: a.subject_id,
      title: a.title,
      dueDate: a.due_date,
      status: a.status,
      grade: a.grade,
      share: shareOf.get(a.id) ?? 0,
      defaultWeight: !weighted.has(a.subject_id),
    })),
    lessons: lessons.map((l) => ({ subjectId: l.subject_id, date: l.date, topic: l.topic })),
  };
}
