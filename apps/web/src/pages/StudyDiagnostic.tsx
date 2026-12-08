import { studyAnswersSchema, type StudyAnswersInput } from '@edumind/contracts';
import { ArrowLeft, ArrowRight, Check, FlaskConical } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Page } from '../components/layout/Page';
import { ErrorState, ProgressBar, SkeletonList, Spinner } from '../components/ui/bits';
import { useToast } from '../components/ui/Toast';
import { HELP } from '../lib/help';
import { STEPS, stepComplete, type Draft, type Question } from '../lib/plan';
import { useSaveStudyProfile, useStudyProfile, useSubjects } from '../lib/queries';

function QuestionField({ q, draft, onChange }: { q: Question; draft: Draft; onChange: (d: Draft) => void }) {
  const value = draft[q.key];
  const selected = (v: string | number) => (Array.isArray(value) ? (value as (string | number)[]).includes(v) : value === v);
  const toggle = (v: string | number) => {
    if (!q.multi) return onChange({ ...draft, [q.key]: v });
    const list = Array.isArray(value) ? (value as (string | number)[]) : [];
    onChange({ ...draft, [q.key]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] });
  };
  const hintId = q.hint ? `q-${q.key}-hint` : undefined;
  return (
    <fieldset className="q" aria-describedby={hintId}>
      <legend>{q.title}</legend>
      {q.hint && (
        <p id={hintId} className="muted small">
          {q.hint}
        </p>
      )}
      <div className={q.compact ? 'options options-compact' : 'options'}>
        {q.options.map((o) => (
          <label key={String(o.value)} className="option">
            <input
              type={q.multi ? 'checkbox' : 'radio'}
              name={q.key}
              value={String(o.value)}
              checked={selected(o.value)}
              onChange={() => toggle(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Diagnóstico de estudo em 4 etapas; ao concluir, o plano passa a ser personalizado. */
export function StudyDiagnosticPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const profile = useStudyProfile();
  const subjects = useSubjects();
  const save = useSaveStudyProfile();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>({ strategies: [], hardSubjects: [] });
  const [loaded, setLoaded] = useState(false);

  // Refazer: começa com as respostas anteriores.
  useEffect(() => {
    if (loaded || !profile.isSuccess) return;
    if (profile.data.answers) setDraft(profile.data.answers);
    setLoaded(true);
  }, [loaded, profile.isSuccess, profile.data]);

  const steps = useMemo(
    () =>
      STEPS.map((s) => ({
        ...s,
        questions: s.questions
          .map((q) => (q.key === 'hardSubjects' ? { ...q, options: (subjects.data ?? []).map((x) => ({ value: x.id, label: x.name })) } : q))
          .filter((q) => q.options.length > 0),
      })),
    [subjects.data],
  );
  const current = steps[step]!;
  const last = step === steps.length - 1;
  const complete = stepComplete(current, draft);

  async function finish() {
    const parsed = studyAnswersSchema.safeParse(draft);
    if (!parsed.success) {
      toast.show('Responda todas as perguntas antes de concluir.', 'error');
      return;
    }
    try {
      await save.mutateAsync(draft as StudyAnswersInput);
      toast.show('Pronto! Seu plano agora segue o seu diagnóstico.');
      navigate('/plano');
    } catch (e) {
      toast.error(e);
    }
  }

  if (profile.isError) {
    return (
      <Page title="Diagnóstico de estudo" back="/plano">
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      </Page>
    );
  }

  return (
    <Page title="Diagnóstico de estudo" back="/plano" help={HELP.diagnostic}>
      {!loaded ? (
        <SkeletonList n={3} h={90} />
      ) : (
        <div className="stack" style={{ maxWidth: 720 }}>
          {step === 0 && (
            <div className="card row" style={{ alignItems: 'flex-start', gap: 12 }}>
              <FlaskConical size={22} style={{ color: 'var(--primary)', flex: 'none', marginTop: 2 }} aria-hidden />
              <p className="small">
                São 13 perguntas rápidas sobre a sua rotina e o seu jeito de estudar. Não existe resposta certa. Elas não medem
                &quot;estilo de aprendizagem&quot; (visual, auditivo…), que a pesquisa não confirmou. Medem o que muda o seu
                plano: tempo, foco, hábitos e prazos. O plano usa técnicas com evidência científica.
              </p>
            </div>
          )}

          <div>
            <div className="row small muted" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <span>
                Etapa {step + 1} de {steps.length}: <strong style={{ color: 'var(--text)' }}>{current.title}</strong>
              </span>
            </div>
            <ProgressBar value={(step + (complete ? 1 : 0.5)) / steps.length} label="Progresso do diagnóstico" />
          </div>

          <section className="card stack" aria-label={current.title}>
            {current.questions.map((q) => (
              <QuestionField key={q.key} q={q} draft={draft} onChange={setDraft} />
            ))}
          </section>

          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button className="btn btn-outline" onClick={() => (step === 0 ? navigate('/plano') : setStep(step - 1))}>
              <ArrowLeft size={18} /> {step === 0 ? 'Cancelar' : 'Voltar'}
            </button>
            {last ? (
              <button className="btn btn-primary" disabled={!complete || save.isPending} onClick={() => void finish()}>
                {save.isPending ? <Spinner /> : <Check size={18} />} Ver meu plano
              </button>
            ) : (
              <button className="btn btn-primary" disabled={!complete} onClick={() => setStep(step + 1)}>
                Próximo <ArrowRight size={18} />
              </button>
            )}
          </div>
          {!complete && <p className="muted small">Responda as perguntas desta etapa para continuar.</p>}
        </div>
      )}
    </Page>
  );
}
