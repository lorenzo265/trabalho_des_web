import type { GradeProjection } from '@edumind/contracts';
import { all, one, type Db } from '../../db/db';
import { addDays, dateInZone } from '../../lib/dates';
import { computeProjection, type GradeInput } from '../grades/calc';

/**
 * Situação do aluno: o que o aluno tem para estudar numa data, lido de uma vez (disciplinas com a projeção de nota,
 * tópicos, trabalhos, aulas próximas, tempo estudado recente e pastas de materiais). Só leitura e só do próprio aluno.
 * Quem lê (motor do Plano, contexto do Tutor) recebe este objeto e não conhece tabelas nem joins; as definições
 * ("a fazer", "em aberto", "hoje") ficam em `rules.ts`, puras, sobre estes tipos.
 *
 * Custo: 7 consultas, sempre as mesmas, qualquer que seja o leitor.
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
  /** Entrega por fora do LEX (instante ISO) e saída do LEX (instante ISO); `null` enquanto não houver. */
  deliveredOutsideAt: string | null;
  leftLexAt: string | null;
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
  start: string;
  end: string;
  topic: string | null;
  room: string | null;
}

export interface SituationSubject {
  id: number;
  /** Nome exibido (o apelido do aluno, se houver). */
  name: string;
  /** Nome no LEX; `null` em disciplina criada pelo aluno. */
  officialName?: string | null;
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
  /** Todos os trabalhos (a fazer, aguardando nota e corrigidos), por prazo. */
  assignments: SituationAssignment[];
  /** Aulas de `today − 3` a `today + 14`, por data e horário. */
  lessons: SituationLesson[];
}

const RECENT_DAYS = 14;
export const LESSONS_BACK_DAYS = 3;
export const LESSONS_AHEAD_DAYS = 14;
const MAX_FOLDERS = 4;

export function loadStudentSituation(db: Db, userId: number, today: string): StudentSituation {
  const user = one<{ weekly_goal_minutes: number }>(db, 'select weekly_goal_minutes from users where id = ?', userId);
  const subjects = all<{ id: number; name: string; official_name: string | null; color: string; target_average: number }>(
    db,
    'select id, name, official_name, color, target_average from subjects where user_id = ? and hidden_at is null order by name collate nocase, id',
    userId,
  );
  const topics = all<{ id: number; subject_id: number; title: string; status: SituationTopic['status']; due_date: string | null; done_at: string | null }>(
    db,
    `select t.id, t.subject_id, t.title, t.status, t.due_date, t.done_at
     from topics t join subjects s on s.id = t.subject_id
     where s.user_id = ? and s.hidden_at is null order by t.subject_id, t.position, t.id`,
    userId,
  );
  const assignments = all<{ id: number; subject_id: number; title: string; due_date: string; status: SituationAssignment['status']; grade: number | null; weight: number; weight_informed: number; delivered_outside_at: string | null; left_lex_at: string | null }>(
    db,
    `select a.id, a.subject_id, a.title, a.due_date, a.status, a.grade, a.weight, a.weight_informed, a.delivered_outside_at, a.left_lex_at
     from assignments a join subjects s on s.id = a.subject_id
     where a.user_id = ? and s.hidden_at is null order by a.due_date, a.id`,
    userId,
  );
  const lessons = all<{ subject_id: number; date: string; start_time: string; end_time: string; topic: string | null; room: string | null }>(
    db,
    `select l.subject_id, l.date, l.start_time, l.end_time, l.topic, l.room from lessons l join subjects s on s.id = l.subject_id
     where l.user_id = ? and s.hidden_at is null and l.date between ? and ? order by l.date, l.start_time, l.id`,
    userId, addDays(today, -LESSONS_BACK_DAYS), addDays(today, LESSONS_AHEAD_DAYS),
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
    list.push({
      id: a.id, title: a.title, dueDate: a.due_date, status: a.status, grade: a.grade, weight: a.weight,
      deliveredOutsideAt: a.delivered_outside_at, leftLexAt: a.left_lex_at,
    });
    gradeInputs.set(a.subject_id, list);
  }
  const projections = new Map(
    subjects.map((s) => [s.id, computeProjection(s.id, s.target_average, gradeInputs.get(s.id) ?? [], today)] as const),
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
      officialName: s.official_name,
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
      deliveredOutsideAt: a.delivered_outside_at,
      leftLexAt: a.left_lex_at,
      share: shareOf.get(a.id) ?? 0,
      defaultWeight: !weighted.has(a.subject_id),
    })),
    lessons: lessons.map((l) => ({ subjectId: l.subject_id, date: l.date, start: l.start_time, end: l.end_time, topic: l.topic, room: l.room })),
  };
}
