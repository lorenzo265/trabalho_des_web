import {
  ADJUSTMENT_MAX_DAYS,
  EXAM_MAX_DAYS_AHEAD,
  TECHNIQUES,
  isToDo,
  type PlanAdjustment,
  type PlanAdjustmentKind,
  type PlanDay,
  type PlanItem,
  type StudyPlan,
  type StudyProfile,
  type TechniqueId,
} from '@edumind/contracts';
import { BookOpen, Bot, ClipboardList, Lightbulb, ListChecks, Plus, RefreshCw, Sparkles, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { SubjectDot } from '../components/items';
import { Page } from '../components/layout/Page';
import { Empty, ErrorState, Field, ProgressBar, SkeletonList, Spinner } from '../components/ui/bits';
import { useToast } from '../components/ui/Toast';
import { addDays, formatDayMonth, formatHours, formatMinutes, todayLocal } from '../lib/dates';
import { HELP } from '../lib/help';
import { KIND_BADGE, KIND_LABEL, planDayLabel, tutorLink } from '../lib/plan';
import {
  useApplyPlanDay,
  useAssignments,
  usePlanAdjustmentMutations,
  usePlanAdjustments,
  useSetDeliveredOutside,
  useStudyPlan,
  useStudyProfile,
  useSubjects,
} from '../lib/queries';

export function PlanItemRow({ item }: { item: PlanItem }) {
  const link = tutorLink(item);
  const technique = TECHNIQUES[item.technique];
  return (
    <li className="plan-item">
      <span className="plan-item-bar" style={{ background: item.subjectColor }} aria-hidden />
      <div className="stack-sm" style={{ minWidth: 0 }}>
        <div className="plan-item-head small">
          <span className={`badge ${KIND_BADGE[item.kind]}`}>{KIND_LABEL[item.kind]}</span>
          <span className="row muted" style={{ gap: 6 }}>
            <SubjectDot color={item.subjectColor} /> {item.subjectName}
          </span>
          <span className="muted">· {formatMinutes(item.minutes)}</span>
        </div>
        <div className="plan-item-title">{item.title}</div>
        <p className="small">{item.detail}</p>
        <p className="plan-reason">
          <strong>Por quê:</strong> {item.reason} <span title={technique.summary}>Técnica: {technique.name}.</span>
        </p>
        {link && (
          <div>
            <Link className="btn btn-outline btn-sm" to={link}>
              <Bot size={16} /> Fazer com o Tutor IA
            </Link>
          </div>
        )}
      </div>
    </li>
  );
}

function DayTabs({ days, today, selected, onSelect }: { days: PlanDay[]; today: string; selected: string; onSelect: (d: string) => void }) {
  return (
    <div className="tabs plan-tabs" role="tablist" aria-label="Dias do plano">
      {days.map((d) => (
        <button
          key={d.date}
          role="tab"
          aria-selected={d.date === selected}
          className="tab plan-tab"
          onClick={() => onSelect(d.date)}
        >
          <span>{planDayLabel(d.date, today)}</span>
          <span className="plan-tab-sub">{d.items.length ? formatMinutes(d.minutes) : d.available ? '—' : 'livre'}</span>
        </button>
      ))}
    </div>
  );
}

function WeekCard({ plan, today }: { plan: StudyPlan; today: string }) {
  const [selected, setSelected] = useState(plan.days[0]!.date);
  const day = plan.days.find((d) => d.date === selected) ?? plan.days[0]!;
  const apply = useApplyPlanDay();
  const toast = useToast();
  const label = planDayLabel(day.date, today);

  const onApply = () =>
    apply.mutate(
      { today: plan.today, date: day.date },
      {
        onSuccess: (r) =>
          toast.show(
            r.created > 0
              ? `${r.created} ${r.created === 1 ? 'tarefa adicionada' : 'tarefas adicionadas'} às metas de ${label.toLowerCase()}.`
              : 'Essas tarefas já estão nas suas metas.',
          ),
        onError: (e) => toast.error(e),
      },
    );

  return (
    <section className="card" aria-labelledby="h-week-plan">
      <div className="card-title" style={{ flexWrap: 'wrap' }}>
        <h2 id="h-week-plan">Sua semana</h2>
        <span className="muted small">
          {formatHours(plan.weeklyMinutes)} por semana · blocos de {plan.blockMinutes} min
        </span>
      </div>
      <DayTabs days={plan.days} today={today} selected={day.date} onSelect={setSelected} />
      <div role="tabpanel" aria-label={label} style={{ marginTop: 12 }}>
        {day.items.length === 0 ? (
          <p className="muted" style={{ padding: '8px 0' }}>
            {day.available ? 'Nada marcado para este dia.' : 'Dia livre no seu diagnóstico. Descanse, isso também ajuda a aprender.'}
          </p>
        ) : (
          <>
            {day.minutes > day.capacityMinutes && (
              <p className="plan-warn small" role="note">
                {day.capacityMinutes > 0
                  ? `Este dia passou do seu tempo de estudo (${formatMinutes(day.minutes)} de ${formatMinutes(day.capacityMinutes)}). `
                  : day.available
                    ? `Suas horas da semana não chegam a este dia, mas há prazos que não cabem antes (${formatMinutes(day.minutes)}). `
                    : `Este é um dia livre no seu diagnóstico, mas há prazos que não cabem antes (${formatMinutes(day.minutes)}). `}
                Há muitos prazos perto: comece pelo que vence primeiro. Se puder estudar mais nesta semana, ou se já terminou algum trabalho, conte em "Ajustar a semana".
              </p>
            )}
            <ul>
              {day.items.map((i) => (
                <PlanItemRow key={i.id} item={i} />
              ))}
            </ul>
            <div className="row" style={{ marginTop: 12, justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <span className="muted small">
                Total: {formatMinutes(day.minutes)} · pausa de {plan.breakMinutes} min entre os blocos
              </span>
              <button className="btn btn-primary btn-sm" onClick={onApply} disabled={apply.isPending}>
                {apply.isPending ? <Spinner size={16} /> : <ListChecks size={16} />} Levar para as metas do dia
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** "Entreguei fora do LEX" não é ajuste do plano: é uma anotação no trabalho. Fica neste formulário porque é onde o aluno conta o que mudou. */
type FormKind = PlanAdjustmentKind | 'entregue_fora';

const ADJUSTMENT_KINDS: { value: FormKind; label: string }[] = [
  { value: 'prova', label: 'Tenho uma prova' },
  { value: 'tempo', label: 'Vou ter menos (ou mais) tempo para estudar' },
  { value: 'entregue_fora', label: 'Entreguei um trabalho fora do LEX' },
  { value: 'foco', label: 'Quero focar numa matéria' },
];

/** "Ajustar a semana": o aluno conta o que mudou e o plano se refaz. Não mexe em notas, pesos nem prazos da faculdade. */
function AdjustmentsCard({ today }: { today: string }) {
  const subjects = useSubjects();
  const assignments = useAssignments();
  const list = usePlanAdjustments(today);
  const { add, remove } = usePlanAdjustmentMutations(today);
  const deliver = useSetDeliveredOutside();
  const toast = useToast();

  const [kind, setKind] = useState<FormKind>('prova');
  const [subjectId, setSubjectId] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [title, setTitle] = useState('Prova');
  const [examDate, setExamDate] = useState('');
  const [hours, setHours] = useState('');
  const [from, setFrom] = useState(today);
  const [until, setUntil] = useState(addDays(today, 6));
  const [error, setError] = useState<string | null>(null);

  const pending = (assignments.data ?? []).filter(isToDo);

  const build = (): PlanAdjustment | string => {
    if (kind === 'entregue_fora') return ''; // não é ajuste: `submit` trata antes
    if (kind === 'prova') {
      if (!subjectId) return 'Escolha a matéria da prova.';
      if (!examDate) return 'Escolha a data da prova.';
      return { kind, subjectId: Number(subjectId), date: examDate, title: title.trim() || 'Prova' };
    }
    if (kind === 'tempo') {
      const h = Number(hours.replace(',', '.'));
      if (!hours.trim() || !Number.isFinite(h) || h < 0) return 'Diga quantas horas você terá por semana (ex.: 3 ou 7,5).';
      if (!from || !until) return 'Escolha o período.';
      return { kind, weeklyMinutes: Math.round(h * 60), from, until };
    }
    if (!subjectId) return 'Escolha a matéria.';
    return until ? { kind, subjectId: Number(subjectId), until } : 'Escolha até quando.';
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (kind === 'entregue_fora') {
      if (!assignmentId) return setError('Escolha o trabalho que você entregou.');
      setError(null);
      deliver.mutate(
        { id: Number(assignmentId), delivered: true },
        {
          onSuccess: () => {
            toast.show('Anotado. O plano não cobra mais esse trabalho.');
            setAssignmentId('');
          },
          onError: (err) => setError(err instanceof Error ? err.message : 'Não consegui anotar. Tente de novo.'),
        },
      );
      return;
    }
    const adjustment = build();
    if (typeof adjustment === 'string') return setError(adjustment);
    setError(null);
    add.mutate(adjustment, {
      onSuccess: () => {
        toast.show('Ajuste adicionado. O plano já foi refeito.');
        setExamDate('');
        setHours('');
        setAssignmentId('');
      },
      onError: (err) => setError(err instanceof Error ? err.message : 'Não consegui adicionar. Tente de novo.'),
    });
  };

  const items = list.data?.items ?? [];
  const subjectSelect = (id: string) => (
    <select id={id} className="select" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
      <option value="">Escolha a matéria</option>
      {(subjects.data ?? []).map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );

  return (
    <section className="card" aria-labelledby="h-adjust">
      <div className="card-title">
        <h2 id="h-adjust">Ajustar a semana</h2>
      </div>
      <p className="muted small">
        Conte o que mudou e o plano se refaz. Isso não muda suas notas nem os prazos da faculdade, e vale só por um tempo.
      </p>
      <form className="form-grid" style={{ marginTop: 12 }} onSubmit={submit} noValidate>
        <Field label="O que mudou?" htmlFor="adj-kind">
          <select
            id="adj-kind"
            className="select"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as FormKind);
              setError(null);
            }}
          >
            {ADJUSTMENT_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </Field>
        {kind === 'prova' && (
          <>
            <Field label="Matéria" htmlFor="adj-subject">
              {subjectSelect('adj-subject')}
            </Field>
            <Field label="Nome da prova" htmlFor="adj-title">
              <input id="adj-title" className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Dia da prova" htmlFor="adj-date" hint={`Até ${EXAM_MAX_DAYS_AHEAD} dias à frente. O plano põe questões e um simulado nos dias antes.`}>
              <input id="adj-date" type="date" className="input" value={examDate} min={today} max={addDays(today, EXAM_MAX_DAYS_AHEAD)} onChange={(e) => setExamDate(e.target.value)} />
            </Field>
          </>
        )}
        {kind === 'tempo' && (
          <>
            <Field label="Horas de estudo por semana" htmlFor="adj-hours" hint="Ex.: 3 ou 7,5. Vale no lugar do seu diagnóstico, só neste período.">
              <input id="adj-hours" className="input" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />
            </Field>
            <Field label="Vale a partir de" htmlFor="adj-from">
              <input id="adj-from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Vale até" htmlFor="adj-until" hint={`No máximo ${ADJUSTMENT_MAX_DAYS} dias. Para mudar de vez, refaça o diagnóstico.`}>
              <input id="adj-until" type="date" className="input" value={until} min={from} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          </>
        )}
        {kind === 'entregue_fora' && (
          <Field label="Qual trabalho?" htmlFor="adj-assignment" hint="Por e-mail, em papel ou por outro canal. O plano para de marcar etapas dele; a situação no LEX não muda e você pode desfazer na tela Trabalhos.">
            <select id="adj-assignment" className="select" value={assignmentId} onChange={(e) => setAssignmentId(e.target.value)}>
              <option value="">Escolha o trabalho</option>
              {pending.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} ({a.subjectName}), até {formatDayMonth(a.dueDate)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {kind === 'foco' && (
          <>
            <Field label="Matéria" htmlFor="adj-subject">
              {subjectSelect('adj-subject')}
            </Field>
            <Field label="Focar até" htmlFor="adj-until" hint={`No máximo ${ADJUSTMENT_MAX_DAYS} dias. Para sempre, marque a matéria como difícil no diagnóstico.`}>
              <input id="adj-until" type="date" className="input" value={until} min={today} max={addDays(today, ADJUSTMENT_MAX_DAYS - 1)} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          </>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div>
          <button className="btn btn-primary btn-sm" type="submit" disabled={add.isPending || deliver.isPending}>
            {add.isPending || deliver.isPending ? <Spinner size={16} /> : <Plus size={16} />}{' '}
            {kind === 'entregue_fora' ? 'Anotar entrega' : 'Adicionar ao plano'}
          </button>
        </div>
      </form>

      <h3 style={{ fontSize: '0.9375rem', marginTop: 16 }} id="h-adjust-list">
        Ajustes valendo
      </h3>
      {items.length === 0 ? (
        <p className="muted small" style={{ marginTop: 6 }}>
          Nenhum ajuste por enquanto. O plano usa só o seu diagnóstico e os seus dados.
        </p>
      ) : (
        <ul className="stack-sm" style={{ marginTop: 8 }} aria-labelledby="h-adjust-list">
          {items.map((i) => (
            <li key={i.id} className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{i.label}</span>
                <span className="muted small"> · vale até {formatDayMonth(i.endsOn)}</span>
              </span>
              <button
                className="btn btn-outline btn-sm"
                type="button"
                aria-label={`Remover ajuste: ${i.label}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(i.id, { onSuccess: () => toast.show('Ajuste removido.'), onError: (err) => toast.error(err) })}
              >
                <X size={16} /> Remover
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ProfileCard({ profile }: { profile: StudyProfile }) {
  return (
    <section className="card" aria-labelledby="h-model">
      <div className="card-title">
        <h2 id="h-model">Seu modelo de estudo</h2>
        <Link to="/plano/diagnostico" className="small">
          Refazer diagnóstico
        </Link>
      </div>
      <p style={{ fontWeight: 600 }}>{profile.headline}</p>
      {profile.insights.length > 0 && (
        <ul className="stack-sm" style={{ marginTop: 12 }} aria-label="Pontos de atenção">
          {profile.insights.map((i) => (
            <li key={i.id} className="insight">
              <div className="row" style={{ gap: 8, fontWeight: 700 }}>
                <Lightbulb size={16} style={{ color: 'var(--orange)', flex: 'none' }} aria-hidden /> {i.title}
              </div>
              <p className="small" style={{ marginTop: 4 }}>
                {i.text}
              </p>
              <p className="muted small" style={{ marginTop: 4 }}>
                Técnica: {TECHNIQUES[i.technique].name}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PrioritiesCard({ plan }: { plan: StudyPlan }) {
  return (
    <section className="card" aria-labelledby="h-priorities">
      <div className="card-title">
        <h2 id="h-priorities">Prioridades da semana</h2>
      </div>
      <ul className="stack">
        {plan.priorities.map((p) => (
          <li key={p.subjectId}>
            <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <span className="row truncate" style={{ gap: 8, fontWeight: 600 }}>
                <SubjectDot color={p.color} /> {p.name}
              </span>
              <span className="small muted nowrap">{Math.round(p.share)}% do tempo livre</span>
            </div>
            <div style={{ margin: '6px 0 4px' }}>
              <ProgressBar value={p.share / 100} color={p.color} label={`Parte do tempo para ${p.name}`} />
            </div>
            {p.reasons.length > 0 && <p className="muted small">{p.reasons.slice(0, 3).join(' · ')}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function TechniquesCard({ plan }: { plan: StudyPlan }) {
  const used = new Set<TechniqueId>(plan.days.flatMap((d) => d.items.map((i) => i.technique)));
  const list = Object.values(TECHNIQUES).filter((t) => used.has(t.id));
  if (!list.length) return null;
  const evidence = { alta: 'Evidência alta', moderada: 'Evidência moderada', inicial: 'Evidência inicial' } as const;
  return (
    <section className="card" aria-labelledby="h-techniques">
      <div className="card-title">
        <h2 id="h-techniques">As técnicas do seu plano</h2>
      </div>
      <div className="stack-sm">
        {list.map((t) => (
          <details key={t.id} className="technique">
            <summary>
              <span style={{ fontWeight: 600 }}>{t.name}</span>
              <span className={`badge ${t.evidence === 'alta' ? 'badge-success' : 'badge-info'}`}>{evidence[t.evidence]}</span>
            </summary>
            <p className="small" style={{ marginTop: 8 }}>
              {t.summary}
            </p>
            <p className="small" style={{ marginTop: 6 }}>
              <strong>Como fazer:</strong> {t.howTo}
            </p>
            <p className="muted small" style={{ marginTop: 6 }}>
              Fontes: {t.sources.join('; ')}.
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** Plano de estudos dos próximos 7 dias, montado a partir dos dados do aluno e do diagnóstico. */
export function StudyPlanPage() {
  const today = todayLocal();
  const plan = useStudyPlan(today);
  const profile = useStudyProfile();

  return (
    <Page
      title="Plano de estudos"
      help={HELP.plan}
      actions={
        plan.isFetching && plan.data ? (
          <span className="muted" aria-label="Atualizando">
            <RefreshCw size={18} className="spin" />
          </span>
        ) : undefined
      }
    >
      {plan.isError ? (
        <ErrorState error={plan.error} onRetry={() => void plan.refetch()} />
      ) : !plan.data ? (
        <SkeletonList n={4} h={96} />
      ) : (
        <>
          {!plan.data.personalized && (
            <section className="card plan-cta" aria-labelledby="h-cta">
              <Sparkles size={24} aria-hidden style={{ color: 'var(--primary)', flex: 'none' }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2 id="h-cta">Personalize o seu plano</h2>
                <p className="small muted">
                  Este é um plano padrão. Responda 13 perguntas (3 minutos) para ajustar o tempo, os blocos de foco, a folga dos
                  trabalhos e o jeito de praticar.
                </p>
              </div>
              <Link to="/plano/diagnostico" className="btn btn-primary">
                <ClipboardList size={18} /> Fazer o diagnóstico
              </Link>
            </section>
          )}
          {plan.data.priorities.length === 0 ? (
            <div className="card">
              <Empty
                icon={<BookOpen size={26} />}
                title="Sem disciplinas para planejar"
                action={
                  <Link className="btn btn-primary btn-sm" to="/disciplinas">
                    Ir para Disciplinas
                  </Link>
                }
              >
                Cadastre suas matérias ou sincronize com a faculdade. O plano usa os tópicos, aulas, trabalhos e notas delas.
              </Empty>
            </div>
          ) : (
            <div className="grid-2">
              <div className="stack">
                <WeekCard key={plan.data.today} plan={plan.data} today={today} />
                <AdjustmentsCard today={today} />
              </div>
              <div className="stack">
                {profile.data?.profile && <ProfileCard profile={profile.data.profile} />}
                <PrioritiesCard plan={plan.data} />
                <TechniquesCard plan={plan.data} />
              </div>
            </div>
          )}
        </>
      )}
    </Page>
  );
}
