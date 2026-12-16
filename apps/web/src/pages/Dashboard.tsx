import { ASSIGNMENT_KIND_LABEL, describeDeadline, openDeadlines, type Assignment, type Goal, type Subject, type TrackSummary } from '@edumind/contracts';
import { BookOpen, CalendarClock, ClipboardList, GraduationCap, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useUser } from '../app/auth';
import { ChangesNotice } from '../components/ChangesCard';
import { GoalFormModal } from '../components/GoalFormModal';
import { RemindersCard } from '../components/RemindersCard';
import { SubjectDot } from '../components/items';
import { Page } from '../components/layout/Page';
import { Empty, ProgressBar, SkeletonList } from '../components/ui/bits';
import { useToast } from '../components/ui/Toast';
import { onColor } from '../lib/color';
import { capitalize, formatDateLong, formatDayMonth, formatMinutes, relativeTime, todayLocal } from '../lib/dates';
import { HELP } from '../lib/help';
import { useOptimisticValue } from '../lib/optimistic';
import { KIND_LABEL } from '../lib/plan';
import { useAssignments, useGoalMutations, useGoals, usePlanAdjustments, useStudyPlan, useSubjects, useSyncStatus, useTracks } from '../lib/queries';
import { subjectProgress } from '../lib/subject';
import { daySummary, examWhen, groupDeliveries, isDelivery, trackChip, upcomingExams, type Exam } from '../lib/today';

/** Uma entrega: o que, de que matéria, quando vence e em que etapa da trilha está. */
function DeliveryRow({ a, summary, today }: { a: Assignment; summary: TrackSummary | undefined; today: string }) {
  const chip = trackChip(summary);
  const due = describeDeadline(a.dueDate, today);
  const late = due.daysLeft < 0;
  return (
    <li className="delivery">
      <span className="item-bar" style={{ background: a.subjectColor }} aria-hidden />
      <div className="delivery-body">
        <div className="truncate" style={{ fontWeight: 700 }}>{a.title}</div>
        <div className="small muted truncate">{a.subjectName}</div>
        <div className="row-wrap small" style={{ marginTop: 4 }}>
          <span className="row" style={{ gap: 4, color: late ? 'var(--danger)' : undefined }}>
            <CalendarClock size={13} aria-hidden /> {formatDayMonth(a.dueDate)} · {due.label}
          </span>
          {a.kind && <span className="badge">{ASSIGNMENT_KIND_LABEL[a.kind]}</span>}
          <span className={`badge ${chip.tone === 'done' ? 'badge-success' : chip.tone === 'going' ? 'badge-info' : ''}`}>{chip.label}</span>
        </div>
      </div>
      <Link to={`/trabalhos/${a.id}`} className={`btn btn-sm ${chip.tone === 'none' || chip.tone === 'going' ? 'btn-primary' : 'btn-outline'}`} aria-label={`${chip.action} a trilha de ${a.title}`}>
        {chip.action}
      </Link>
    </li>
  );
}

function Deliveries({ assignments, tracks, today }: { assignments: Assignment[]; tracks: TrackSummary[]; today: string }) {
  const groups = useMemo(() => groupDeliveries(assignments, today), [assignments, today]);
  if (groups.length === 0) {
    return (
      <p className="muted" style={{ padding: '8px 0' }}>
        Nenhuma entrega aberta. Quando o LEX trouxer um trabalho novo, ele aparece aqui.
      </p>
    );
  }
  return (
    <div className="stack">
      {groups.map((g) => (
        <div key={g.key}>
          <h3 className={`group-title ${g.key === 'atrasadas' ? 'danger' : ''}`}>{g.title}</h3>
          <ul className="deliveries">
            {g.items.map((a) => (
              <DeliveryRow key={a.id} a={a} summary={tracks.find((t) => t.assignmentId === a.id)} today={today} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** "Não deixe passar": as provas que o LEX traz (pelo nome da atividade) e as que o aluno informou. */
function ExamStrip({ exams, today }: { exams: Exam[]; today: string }) {
  return (
    <section className="card" aria-labelledby="h-exams">
      <div className="card-title">
        <h2 id="h-exams">Não deixe passar</h2>
        <Link to="/plano" className="small">
          Informar prova
        </Link>
      </div>
      {exams.length === 0 ? (
        <p className="muted small">Nenhuma prova à vista. Se o LEX não trouxe uma prova sua, informe a data aqui para o app lembrar.</p>
      ) : (
        <ul className="stack-sm">
          {exams.slice(0, 3).map((e) => (
            <li key={e.key} className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <GraduationCap size={18} aria-hidden style={{ flex: 'none', marginTop: 2 }} />
              <div>
                <div style={{ fontWeight: 600 }}>
                  {e.assignmentId !== null ? <Link to={`/trabalhos/${e.assignmentId}`}>{e.title}</Link> : e.title}
                </div>
                <div className="small muted">
                  {e.subjectName ? `${e.subjectName} · ` : ''}
                  {capitalize(examWhen(e.date, today))}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const tileDue = (a: Assignment, today: string): string => {
  const d = describeDeadline(a.dueDate, today);
  return d.daysLeft < 0 ? `Entrega atrasada (${d.label})` : `Próxima entrega ${d.label}`;
};

function SubjectTile({ s, next, today }: { s: Subject; next: Assignment | undefined; today: string }) {
  return (
    <Link to={`/disciplinas/${s.id}`} className="tile" style={{ background: s.color, color: onColor(s.color) }}>
      <div className="tile-name">{s.name}</div>
      <div className="tile-pct">{next ? tileDue(next, today) : 'Sem entregas abertas'}</div>
      {s.topicCount > 0 && <ProgressBar value={subjectProgress(s)} onColor label={`Progresso em ${s.name}`} />}
    </Link>
  );
}

/** A porta do Tutor: a pergunta vai para a conversa. Sem pergunta o botão não faz nada; o que o app sabe fica a cargo do Tutor. */
function TutorEntry({ next }: { next: Assignment | undefined }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const go = (e: FormEvent) => {
    e.preventDefault();
    const text = q.trim();
    if (text) navigate(`/tutor?q=${encodeURIComponent(text.slice(0, 2000))}`);
  };
  return (
    <section className="card" aria-labelledby="h-tutor">
      <div className="card-title">
        <h2 id="h-tutor">Tutor</h2>
      </div>
      <form className="row" style={{ gap: 8 }} onSubmit={go}>
        <label htmlFor="tutor-q" className="sr-only">
          Pergunte ao Tutor
        </label>
        <input id="tutor-q" className="input" placeholder="Pergunte sobre a matéria…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-primary btn-icon" type="submit" aria-label="Enviar ao Tutor" disabled={!q.trim()}>
          <Send size={18} />
        </button>
      </form>
      {next && (
        <p className="small" style={{ marginTop: 8 }}>
          <Link to={`/trabalhos/${next.id}`}>Abrir a trilha de “{next.title}”</Link> para o Tutor ajudar com o enunciado.
        </p>
      )}
    </section>
  );
}

function GoalRow({ goal: g }: { goal: Goal }) {
  const { update, remove } = useGoalMutations();
  const toast = useToast();
  const [done, setDone, clearDone] = useOptimisticValue(g.done);
  return (
    <li className={`checkrow ${done ? 'done' : ''}`}>
      <input
        type="checkbox"
        className="checkbox"
        checked={done}
        aria-label={`Concluir meta: ${g.description}`}
        onChange={(e) => {
          setDone(e.target.checked);
          update.mutate({ id: g.id, patch: { done: e.target.checked } }, { onError: (err) => toast.error(err), onSettled: clearDone });
        }}
      />
      <div className="checkrow-text">
        <div>{g.description}</div>
        <div className="row small muted" style={{ gap: 6 }}>
          <SubjectDot color={g.subjectColor} /> {g.subjectName}
          {g.targetMinutes ? ` · ${g.targetMinutes} min` : ''}
          {g.topicTitle ? ` · Tópico: ${g.topicTitle}` : ''}
          {g.assignmentTitle ? ` · Trabalho: ${g.assignmentTitle}` : ''}
        </div>
      </div>
      <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Excluir meta: ${g.description}`} onClick={() => remove.mutate(g.id, { onError: (err) => toast.error(err) })}>
        <Trash2 size={16} />
      </button>
    </li>
  );
}

/** As primeiras tarefas do plano de hoje, para quem montou um plano (o plano completo fica em /plano). Sem plano, não aparece. */
function TodayPlanCard({ today }: { today: string }) {
  const plan = useStudyPlan(today);
  if (plan.isError || (plan.data && plan.data.priorities.length === 0)) return null;
  const day = plan.data?.days.find((d) => d.date === today) ?? plan.data?.days[0];
  const items = day?.items ?? [];
  return (
    <section className="card" aria-labelledby="h-plan-today">
      <div className="card-title">
        <h2 id="h-plan-today">Plano de hoje</h2>
        {day && items.length > 0 && <span className="muted small">{formatMinutes(day.minutes)}</span>}
        <Link to="/plano" className="small">
          Ver plano
        </Link>
      </div>
      {!plan.data ? (
        <SkeletonList n={2} h={44} />
      ) : (
        <>
          {items.length === 0 ? (
            <p className="muted" style={{ padding: '4px 0' }}>
              {day?.available === false ? 'Hoje é dia livre no seu plano.' : 'Nada marcado para hoje no plano.'}
            </p>
          ) : (
            <ul className="stack-sm">
              {items.slice(0, 3).map((i) => (
                <li key={i.id} className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                  <SubjectDot color={i.subjectColor} />
                  <div className="truncate" style={{ flex: 1, minWidth: 0 }}>
                    <div className="truncate">{i.title}</div>
                    <div className="small muted">
                      {KIND_LABEL[i.kind]} · {i.subjectName} · {formatMinutes(i.minutes)}
                    </div>
                  </div>
                </li>
              ))}
              {items.length > 3 && <li className="small muted">e mais {items.length - 3} no plano</li>}
            </ul>
          )}
          {!plan.data.personalized && (
            <Link to="/plano/diagnostico" className="btn btn-outline btn-sm" style={{ marginTop: 12 }}>
              <ClipboardList size={16} /> Personalizar com o diagnóstico
            </Link>
          )}
        </>
      )}
    </section>
  );
}

/** "Dados do LEX: lidos há 2 h · Atualizar": o aluno vê de quando é o que está na tela. */
function LexFreshness() {
  const sync = useSyncStatus();
  const last = sync.data?.last;
  const when = last?.fetchedAt ?? last?.finishedAt ?? null;
  return (
    <p className="small muted row" style={{ gap: 6, flexWrap: 'wrap' }}>
      <RefreshCw size={14} aria-hidden />
      {when ? `Dados do LEX lidos ${relativeTime(when)}.` : 'Os dados do LEX ainda não foram lidos.'}
      <Link to="/trabalhos">Atualizar</Link>
    </p>
  );
}

export function DashboardPage() {
  const user = useUser();
  const today = todayLocal();
  const subjects = useSubjects();
  const assignments = useAssignments();
  const tracks = useTracks();
  const adjustments = usePlanAdjustments(today);
  const goals = useGoals(today);
  const [goalOpen, setGoalOpen] = useState(false);

  const all = assignments.data ?? [];
  const exams = useMemo(() => upcomingExams(adjustments.data?.items ?? [], all, today), [adjustments.data, all, today]);
  const open = useMemo(() => openDeadlines(all, today).filter(isDelivery), [all, today]);
  const nextBySubject = (s: Subject) => open.find((a) => a.subjectId === s.id);
  const todayGoals = goals.data ?? [];

  return (
    <Page title={`Olá, ${user.name.split(' ')[0]}!`} help={HELP.dashboard}>
      <p className="muted" style={{ marginTop: -8 }}>
        {capitalize(formatDateLong(today))}
      </p>
      {assignments.data && (
        <p className="day-summary" role="status">
          {daySummary(all, exams, today)}
        </p>
      )}

      <ChangesNotice />
      <RemindersCard assignments={all} userId={user.id} today={today} />

      <div className="grid-2">
        <div className="stack">
          <section className="card" aria-labelledby="h-deliveries">
            <div className="card-title">
              <h2 id="h-deliveries">Entregas</h2>
              <Link to="/trabalhos" className="small">
                Ver todas
              </Link>
            </div>
            {assignments.isLoading ? <SkeletonList n={3} h={72} /> : <Deliveries assignments={all} tracks={tracks.data ?? []} today={today} />}
          </section>

          <TodayPlanCard today={today} />

          {todayGoals.length === 0 && (subjects.data ?? []).length > 0 && (
            <div>
              <button className="btn btn-ghost btn-sm" onClick={() => setGoalOpen(true)}>
                <Plus size={16} /> Meta para hoje
              </button>
            </div>
          )}
          {todayGoals.length > 0 && (
            <section aria-labelledby="h-goals" className="card">
              <div className="card-title">
                <h2 id="h-goals">Metas de hoje</h2>
                <span className="muted small">
                  {todayGoals.filter((g) => g.done).length} de {todayGoals.length}
                </span>
                <button className="btn btn-primary btn-sm" onClick={() => setGoalOpen(true)} disabled={(subjects.data ?? []).length === 0}>
                  <Plus size={16} /> Nova meta
                </button>
              </div>
              <ul>
                {todayGoals.map((g) => (
                  <GoalRow key={g.id} goal={g} />
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="stack">
          <ExamStrip exams={exams} today={today} />
          <TutorEntry next={open[0]} />

          <section aria-labelledby="h-subjects">
            <div className="section-head">
              <h2 id="h-subjects" className="section-title">
                Matérias
              </h2>
              <Link to="/disciplinas" className="small">
                Ver todas
              </Link>
            </div>
            {subjects.isLoading ? (
              <SkeletonList n={1} h={96} />
            ) : (subjects.data ?? []).length === 0 ? (
              <div className="card">
                <Empty icon={<BookOpen size={26} />} title="Nenhuma matéria ainda" action={<Link className="btn btn-primary btn-sm" to="/disciplinas">Adicionar matéria</Link>}>
                  Cadastre suas matérias ou traga-as do LEX.
                </Empty>
              </div>
            ) : (
              <div className="hscroll">
                {subjects.data!.map((s) => (
                  <SubjectTile key={s.id} s={s} next={nextBySubject(s)} today={today} />
                ))}
              </div>
            )}
          </section>

          <LexFreshness />
        </div>
      </div>

      {goalOpen && <GoalFormModal subjects={subjects.data ?? []} date={today} onClose={() => setGoalOpen(false)} />}
    </Page>
  );
}

