import { TECHNIQUES, type PlanDay, type PlanItem, type StudyPlan, type StudyProfile, type TechniqueId } from '@edumind/contracts';
import { BookOpen, Bot, ClipboardList, Lightbulb, ListChecks, RefreshCw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SubjectDot } from '../components/items';
import { Page } from '../components/layout/Page';
import { Empty, ErrorState, ProgressBar, SkeletonList, Spinner } from '../components/ui/bits';
import { useToast } from '../components/ui/Toast';
import { formatHours, formatMinutes, todayLocal } from '../lib/dates';
import { HELP } from '../lib/help';
import { KIND_BADGE, KIND_LABEL, planDayLabel, tutorLink } from '../lib/plan';
import { useApplyPlanDay, useStudyPlan, useStudyProfile } from '../lib/queries';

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
            {day.minutes > plan.capacityMinutes && (
              <p className="plan-warn small" role="note">
                {day.available
                  ? `Este dia passou do seu tempo de estudo (${formatMinutes(day.minutes)} de ${formatMinutes(plan.capacityMinutes)}). `
                  : `Este é um dia livre no seu diagnóstico, mas há prazos que não cabem antes (${formatMinutes(day.minutes)}). `}
                Há muitos prazos perto: comece pelo que vale mais na média e, se puder, aumente as horas no diagnóstico.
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
