import type { PlanAdjustment, TutorAction } from '@edumind/contracts';
import { one, type Db } from '../../db/db';
import { dayMonth, weekdayName } from '../../lib/dates';
import { adjustmentLabel } from '../plan/adjustments';
import type { StudentSituation } from '../situation';

/**
 * O texto do cartão de confirmação: o que o servidor VAI aplicar, em português, montado com os nomes que estão nos dados
 * do aluno. A frase da IA (`summary`) é só o que ela diz; estas linhas são o que está gravado na proposta.
 */

const dayLabel = (date: string) => `${weekdayName(date).split('-')[0]} ${dayMonth(date)}`;
const quote = (s: string) => `"${s.replace(/\s+/g, ' ').trim().slice(0, 80)}"`;

const STATUS_LABEL = { pendente: 'a estudar', estudando: 'estudando', concluido: 'concluído' } as const;

export function describeActions(db: Db, userId: number, s: StudentSituation, actions: readonly TutorAction[]): string[] {
  const subjectName = (id: number) => s.subjects.find((x) => x.id === id)?.name ?? 'disciplina';
  const topicTitle = (id: number) => s.subjects.flatMap((x) => x.topics).find((t) => t.id === id)?.title ?? 'tópico';
  const goalOf = (id: number) =>
    one<{ description: string }>(db, 'select description from daily_goals where id = ? and user_id = ?', id, userId)?.description ?? 'meta';

  return actions.flatMap((a): string[] => {
    switch (a.type) {
      case 'goal.create':
        return [`Criar a meta ${quote(a.description)} (${subjectName(a.subjectId)}) para ${dayLabel(a.goalDate)}${a.targetMinutes ? `, ${a.targetMinutes} min` : ''}.`];
      case 'goal.update': {
        const name = quote(goalOf(a.goalId));
        const out: string[] = [];
        if (a.done !== undefined) out.push(a.done ? `Marcar a meta ${name} como feita.` : `Reabrir a meta ${name}.`);
        if (a.goalDate) out.push(`Mudar a meta ${name} para ${dayLabel(a.goalDate)}.`);
        return out;
      }
      case 'topic.update': {
        const name = quote(topicTitle(a.topicId));
        const out: string[] = [];
        if (a.status) out.push(`Marcar o tópico ${name} como ${STATUS_LABEL[a.status]}.`);
        if (a.dueDate !== undefined) out.push(a.dueDate ? `Prazo do tópico ${name}: ${dayLabel(a.dueDate)}.` : `Tirar o prazo do tópico ${name}.`);
        return out;
      }
      case 'assignment.deliver': {
        const t = s.assignments.find((x) => x.id === a.assignmentId);
        return [`Marcar ${quote(t?.title ?? 'trabalho')} (${subjectName(t?.subjectId ?? -1)}) como entregue fora do LEX.`];
      }
    }
  });
}

export const describeAdjustment = (s: StudentSituation, a: PlanAdjustment): string[] => [`Ajuste do plano: ${adjustmentLabel(s, a)}.`];
