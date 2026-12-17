import { ASSIGNMENT_KIND_LABEL, assignmentState, isInLex, isToDo, type Assignment, type Lesson } from '@edumind/contracts';
import { CalendarClock, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ASSIGNMENT_STATE_LABEL } from '../lib/assignmentStatus';
import { assignmentDue, diffDays, formatDayMonth, todayLocal, weekdayShort } from '../lib/dates';
import { useSetDeliveredOutside, useTracks } from '../lib/queries';
import { trackChip, type TrackChip } from '../lib/today';
import { useToast } from './ui/Toast';

export function SubjectDot({ color }: { color: string }) {
  return <span className="dot" style={{ background: color }} aria-hidden />;
}

export function LessonRow({ lesson, showDate = true }: { lesson: Lesson; showDate?: boolean }) {
  const today = todayLocal();
  const past = diffDays(today, lesson.date) < 0;
  return (
    <li className="item" style={{ opacity: past ? 0.7 : 1 }}>
      <span className="item-bar" style={{ background: lesson.subjectColor }} aria-hidden />
      <div className="item-time">
        <strong>{lesson.start}</strong>
        <span className="muted small">{lesson.end}</span>
      </div>
      <div className="item-body">
        <div className="truncate" style={{ fontWeight: 700 }}>
          {lesson.subjectName}
        </div>
        {lesson.topic && <div className="truncate muted small">{lesson.topic}</div>}
        <div className="row-wrap muted small" style={{ marginTop: 2 }}>
          {lesson.room && (
            <span className="row" style={{ gap: 4 }}>
              <MapPin size={13} aria-hidden /> {lesson.room}
            </span>
          )}
        </div>
      </div>
      {showDate && (
        <div className="item-date small muted">
          <div>{weekdayShort(lesson.date)}</div>
          <div>{formatDayMonth(lesson.date)}</div>
        </div>
      )}
    </li>
  );
}

export function AssignmentRow({
  assignment: a,
  onDeliveredOutside,
  pending = false,
  trail,
}: {
  assignment: Assignment;
  /** A trilha do trabalho (etapa em que o aluno está e o link para abri-la); só nos trabalhos a fazer. */
  trail?: { chip: TrackChip; href: string };
  /** Quando passado, mostra "Entreguei fora do LEX" (trabalho a fazer) ou "Desfazer" (já anotado). */
  onDeliveredOutside?: (delivered: boolean) => void;
  pending?: boolean;
}) {
  const today = todayLocal();
  const { text: dueText, overdue } = assignmentDue(a, today);
  const gone = !isInLex(a); // saiu do LEX: riscado e sem cobrança
  return (
    <li className="item" style={gone ? { opacity: 0.7 } : undefined}>
      <span className="item-bar" style={{ background: a.subjectColor }} aria-hidden />
      <div className="item-body">
        <div style={{ fontWeight: 700, textDecoration: gone ? 'line-through' : undefined }}>{a.title}</div>
        <div className="muted small truncate">{a.subjectName}</div>
        <div className="row-wrap small" style={{ marginTop: 4 }}>
          <span className={`row ${overdue ? '' : 'muted'}`} style={{ gap: 4, color: overdue ? 'var(--danger)' : undefined }}>
            <CalendarClock size={13} aria-hidden /> {formatDayMonth(a.dueDate)} · {dueText}
          </span>
          {a.kind && <span className="badge">{ASSIGNMENT_KIND_LABEL[a.kind]}</span>}
          {a.grade !== null && <span className="badge badge-info">Nota {a.grade.toLocaleString('pt-BR')}</span>}
        </div>
        {trail && (
          <div className="row-wrap small" style={{ marginTop: 6 }}>
            <span className={`badge ${trail.chip.tone === 'done' ? 'badge-success' : trail.chip.tone === 'going' ? 'badge-info' : ''}`}>{trail.chip.label}</span>
            <Link to={trail.href} aria-label={`${trail.chip.action} a trilha de ${a.title}`}>
              {trail.chip.action}
            </Link>
          </div>
        )}
        {onDeliveredOutside && (isToDo(a) || (isInLex(a) && a.deliveredOutsideAt !== null && a.status === 'pendente')) && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginTop: 4, paddingInline: 0 }}
            disabled={pending}
            onClick={() => onDeliveredOutside(a.deliveredOutsideAt === null)}
          >
            {a.deliveredOutsideAt === null ? 'Entreguei fora do LEX' : 'Desfazer "entreguei fora do LEX"'}
          </button>
        )}
      </div>
      <span className={`badge ${gone ? '' : overdue ? 'badge-danger' : isToDo(a) ? 'badge-warning' : 'badge-success'}`}>
        {overdue ? 'Em atraso' : ASSIGNMENT_STATE_LABEL[assignmentState(a, today)]}
      </span>
    </li>
  );
}

/** `AssignmentRow` ligado ao servidor: o botão "Entreguei fora do LEX" grava a anotação e avisa se falhar. */
export function AssignmentItem({ assignment }: { assignment: Assignment }) {
  const set = useSetDeliveredOutside();
  const tracks = useTracks();
  const toast = useToast();
  const chip = trackChip(tracks.data?.find((t) => t.assignmentId === assignment.id));
  return (
    <AssignmentRow
      assignment={assignment}
      trail={isToDo(assignment) ? { chip, href: `/trabalhos/${assignment.id}` } : undefined}
      pending={set.isPending}
      onDeliveredOutside={(delivered) =>
        set.mutate(
          { id: assignment.id, delivered },
          {
            onSuccess: () => toast.show(delivered ? 'Anotado. O plano não cobra mais esse trabalho.' : 'Anotação desfeita.'),
            onError: (err) => toast.error(err),
          },
        )
      }
    />
  );
}
