import { assignmentState, isInLex, isToDo, type Assignment, type Lesson } from '@edumind/contracts';
import { CalendarClock, MapPin } from 'lucide-react';
import { ASSIGNMENT_STATE_LABEL } from '../lib/assignmentStatus';
import { assignmentDue, diffDays, formatDayMonth, todayLocal, weekdayShort } from '../lib/dates';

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

export function AssignmentRow({ assignment: a }: { assignment: Assignment }) {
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
          {a.grade !== null && <span className="badge badge-info">Nota {a.grade.toLocaleString('pt-BR')}</span>}
        </div>
      </div>
      <span className={`badge ${gone ? '' : overdue ? 'badge-danger' : isToDo(a) ? 'badge-warning' : 'badge-success'}`}>
        {overdue ? 'Em atraso' : ASSIGNMENT_STATE_LABEL[assignmentState(a, today)]}
      </span>
    </li>
  );
}
