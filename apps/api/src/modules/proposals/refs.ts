import { all, type Db } from '../../db/db';
import { addDays } from '../../lib/dates';
import { PROPOSAL_GOAL_DAYS_AHEAD } from '@edumind/contracts';
import type { ProposalRefs } from '../chat/llm';
import { actionableAssignments, isOpenTopic, type StudentSituation } from '../situation';

/**
 * Os ids que o Tutor precisa para propor uma mudança, só do próprio aluno e já recortados (nada de apagar, nada de
 * ids de outro aluno). Com `subjectId` (conversa de uma disciplina) tópicos e trabalhos são só dessa disciplina; as
 * disciplinas e as metas vêm todas, porque o aluno pode pedir um ajuste do plano de outra matéria.
 */

const MAX_TOPICS = 40;
const MAX_GOALS = 20;
const MAX_ASSIGNMENTS = 15;

export function proposalRefs(db: Db, userId: number, s: StudentSituation, subjectId: number | null): ProposalRefs {
  const inScope = (id: number) => subjectId === null || id === subjectId;
  const topics = s.subjects
    .filter((sub) => inScope(sub.id))
    .flatMap((sub) => sub.topics.filter(isOpenTopic).map((t) => ({ id: t.id, subjectId: sub.id, title: t.title, status: t.status as 'pendente' | 'estudando', dueDate: t.dueDate })))
    .slice(0, MAX_TOPICS);
  const goals = all<{ id: number; subject_id: number; goal_date: string; description: string }>(
    db,
    'select id, subject_id, goal_date, description from daily_goals where user_id = ? and done = 0 and goal_date between ? and ? order by goal_date, id limit ?',
    userId, s.today, addDays(s.today, PROPOSAL_GOAL_DAYS_AHEAD), MAX_GOALS,
  );
  return {
    today: s.today,
    subjects: s.subjects.map((x) => ({ id: x.id, name: x.name })),
    topics,
    goals: goals.map((g) => ({ id: g.id, subjectId: g.subject_id, date: g.goal_date, description: g.description })),
    assignments: actionableAssignments(s)
      .filter((a) => inScope(a.subjectId))
      .slice(0, MAX_ASSIGNMENTS)
      .map((a) => ({ id: a.id, subjectId: a.subjectId, title: a.title, dueDate: a.dueDate })),
  };
}
