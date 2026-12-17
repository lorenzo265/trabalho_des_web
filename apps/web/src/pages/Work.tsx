import {
  ASSIGNMENT_KIND_LABEL,
  ASSIGNMENT_KINDS,
  assignmentState,
  classifyAssignment,
  currentStageOf,
  isToDo,
  TRACK_BRIEF_MAX, TRACK_POLICIES, TRACK_POLICY_INFO, TRACK_STAGES,
  type Assignment,
  type AssignmentKind,
  type Track,
  type TrackPolicy,
  type TrackStage,
} from '@edumind/contracts';
import { Check, CircleCheck, ClipboardList, RotateCcw, SkipForward } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SubjectDot } from '../components/items';
import { Page } from '../components/layout/Page';
import { WorkChat } from '../components/WorkChat';
import { Empty, ErrorState, SkeletonList } from '../components/ui/bits';
import { useToast } from '../components/ui/Toast';
import { ASSIGNMENT_STATE_LABEL } from '../lib/assignmentStatus';
import { assignmentDue, formatDayMonth, todayLocal } from '../lib/dates';
import { HELP } from '../lib/help';
import { useAssignments, useSetAssignmentKind, useTrack, useTrackMutations } from '../lib/queries';

const STATUS_TEXT: Record<TrackStage['status'], string> = { pendente: 'A fazer', feita: 'Feita', pulada: 'Pulada' };

/** Etapa 1: o enunciado que o aluno cola (o LEX não o entrega ao app) e o que o Tutor lê. */
function BriefEditor({ assignmentId, track }: { assignmentId: number; track: Track }) {
  const { save } = useTrackMutations(assignmentId);
  const toast = useToast();
  const [text, setText] = useState(track.brief ?? '');
  useEffect(() => setText(track.brief ?? ''), [track.brief]);
  const dirty = text.trim() !== (track.brief ?? '');
  return (
    <div className="stack-sm" style={{ marginTop: 10 }}>
      <label htmlFor="brief" className="small" style={{ fontWeight: 600 }}>
        Enunciado
      </label>
      <textarea
        id="brief"
        className="textarea"
        rows={6}
        placeholder="Cole aqui o enunciado do trabalho, com os critérios de avaliação, se tiver."
        value={text}
        maxLength={TRACK_BRIEF_MAX}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="row-wrap">
        <button className="btn btn-outline btn-sm" disabled={!dirty || save.isPending} onClick={() => save.mutate({ brief: text }, { onSuccess: () => toast.show('Enunciado salvo.'), onError: (err) => toast.error(err) })}>
          Salvar enunciado
        </button>
        <span className="muted small">O Tutor lê este texto para ajudar; ele vai ao serviço de IA junto com as suas perguntas.</span>
      </div>
    </div>
  );
}

function PolicyPicker({ assignmentId, track }: { assignmentId: number; track: Track }) {
  const { save } = useTrackMutations(assignmentId);
  const toast = useToast();
  return (
    <fieldset className="policy">
      <legend className="section-title">O que o Tutor pode fazer nesta atividade</legend>
      <div className="policy-options">
        {TRACK_POLICIES.map((p: TrackPolicy) => (
          <label key={p} className={`policy-option ${track.policy === p ? 'on' : ''}`}>
            <input
              type="radio"
              name="policy"
              checked={track.policy === p}
              disabled={save.isPending}
              onChange={() => save.mutate({ policy: p }, { onError: (err) => toast.error(err) })}
            />
            <span>
              <strong>{TRACK_POLICY_INFO[p].label}</strong>
              <span className="muted small"> {TRACK_POLICY_INFO[p].what}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="muted small">Por enquanto você escolhe. Se o professor definiu uma regra para esta atividade, siga a regra dele.</p>
    </fieldset>
  );
}

/**
 * O tipo da atividade (prova, trabalho, exercício). O LEX não o informa: o app deduz pelo nome e o aluno corrige aqui.
 * Numa prova, avisa que a trilha é para trabalhos e oferece estudar com o Tutor; a trilha continua aberta, porque o nome
 * pode enganar ("Não é prova" corrige).
 */
function KindBar({ assignment }: { assignment: Assignment }) {
  const set = useSetAssignmentKind();
  const toast = useToast();
  const detected = classifyAssignment(assignment.title);
  const change = (kind: AssignmentKind | null) => set.mutate({ id: assignment.id, kind }, { onError: (err) => toast.error(err) });
  const studyPrompt = `Quero me preparar para "${assignment.title}" de ${assignment.subjectName}. Me faça perguntas sobre a matéria, uma de cada vez.`;
  return (
    <div className="stack-sm">
      <div className="row small" style={{ gap: 8, flexWrap: 'wrap' }}>
        <label htmlFor="kind">Tipo da atividade</label>
        <select
          id="kind"
          className="select select-sm"
          value={assignment.kindInformed ? (assignment.kind ?? '') : ''}
          disabled={set.isPending}
          onChange={(e) => change(e.target.value ? (e.target.value as AssignmentKind) : null)}
        >
          <option value="">{`Pelo nome (${detected ? ASSIGNMENT_KIND_LABEL[detected] : 'sem tipo'})`}</option>
          {ASSIGNMENT_KINDS.map((k) => (
            <option key={k} value={k}>
              {ASSIGNMENT_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </div>
      {assignment.kind === 'prova' && (
        <div className="notice" role="note" style={{ display: 'block' }}>
          <p>
            <strong>Isto é uma prova.</strong> A trilha abaixo é para trabalhos: numa prova, o melhor uso do Tutor é estudar a matéria
            com ele.
          </p>
          <div className="row-wrap" style={{ marginTop: 8 }}>
            <Link className="btn btn-primary btn-sm" to={`/tutor?q=${encodeURIComponent(studyPrompt)}`}>
              Estudar para a prova com o Tutor
            </Link>
            <button type="button" className="btn btn-outline btn-sm" disabled={set.isPending} onClick={() => change('trabalho')}>
              Não é prova
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** No celular o Tutor fica abaixo das etapas: leva o aluno até a conversa e põe o cursor na caixa de mensagem. */
function goToChat() {
  document.getElementById('tutor-do-trabalho')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  document.getElementById('work-msg')?.focus({ preventScroll: true });
}

function StageCard({ assignmentId, track, stage, current }: { assignmentId: number; track: Track; stage: TrackStage; current: boolean }) {
  const info = TRACK_STAGES[stage.n - 1]!;
  const { setStage } = useTrackMutations(assignmentId);
  const toast = useToast();
  const set = (status: TrackStage['status']) => setStage.mutate({ n: stage.n, status }, { onError: (err) => toast.error(err) });
  return (
    <li className={`stage stage-${stage.status} ${current ? 'current' : ''}`} aria-current={current ? 'step' : undefined}>
      <div className="stage-n" aria-hidden>
        {stage.status === 'feita' ? <Check size={16} /> : stage.status === 'pulada' ? <SkipForward size={14} /> : stage.n}
      </div>
      <div className="stage-body">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <h3 className="stage-title">{info.title}</h3>
          <span className={`badge ${stage.status === 'feita' ? 'badge-success' : stage.status === 'pulada' ? '' : current ? 'badge-warning' : ''}`}>{STATUS_TEXT[stage.status]}</span>
        </div>
        <p className="muted small">{info.what}</p>
        {stage.n === 1 && <BriefEditor assignmentId={assignmentId} track={track} />}
        {info.where === 'tutor' && stage.status === 'pendente' && (
          <>
            <p className="small">Esta etapa acontece na conversa com o Tutor.</p>
            <button type="button" className="btn btn-outline btn-sm only-narrow" style={{ marginTop: 6 }} onClick={goToChat}>
              Ir para a conversa
            </button>
          </>
        )}
        <div className="row-wrap" style={{ marginTop: 8 }}>
          {stage.status === 'pendente' ? (
            <>
              <button className="btn btn-primary btn-sm" disabled={setStage.isPending} onClick={() => set('feita')}>
                <Check size={16} /> Marcar como feita
              </button>
              <button className="btn btn-ghost btn-sm" disabled={setStage.isPending} onClick={() => set('pulada')}>
                <SkipForward size={16} /> Pular
              </button>
            </>
          ) : (
            <button className="btn btn-ghost btn-sm" disabled={setStage.isPending} onClick={() => set('pendente')}>
              <RotateCcw size={16} /> Reabrir
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/** O Registro do processo: do aluno, só contagens. O texto que ele escreveu fica na conversa, nunca aqui. */
function ProcessRecord({ track }: { track: Track }) {
  const r = track.record;
  const hints = r.hints.reduce((a, b) => a + b, 0);
  return (
    <section className="card" aria-labelledby="h-record">
      <div className="card-title">
        <h2 id="h-record">Registro do processo</h2>
      </div>
      <ul className="stack-sm small">
        <li>{r.attempts} {r.attempts === 1 ? 'tentativa mostrada' : 'tentativas mostradas'}</li>
        <li>{hints} {hints === 1 ? 'resposta do Tutor' : 'respostas do Tutor'} em modo trabalho</li>
        <li>{r.refused} {r.refused === 1 ? 'pedido recusado' : 'pedidos recusados'} (o Tutor não escreve nem resolve o que vale nota)</li>
      </ul>
      <p className="muted small" style={{ marginTop: 8 }}>
        Este registro é seu. Ninguém na faculdade o vê, e ele não guarda o texto que você escreveu.
      </p>
    </section>
  );
}

export function WorkPage() {
  const id = Number(useParams().id);
  const today = todayLocal();
  const assignments = useAssignments();
  const track = useTrack(id);
  const assignment = (assignments.data ?? []).find((a) => a.id === id);

  if (assignments.isLoading || track.isLoading) {
    return (
      <Page title="Trabalho" back="/trabalhos">
        <SkeletonList n={3} h={90} />
      </Page>
    );
  }
  if (track.isError || !assignment || !track.data) {
    return (
      <Page title="Trabalho" back="/trabalhos">
        {track.isError ? (
          <ErrorState error={track.error} onRetry={() => void track.refetch()} />
        ) : (
          <Empty icon={<ClipboardList size={26} />} title="Trabalho não encontrado">
            Ele pode ter saído do LEX. Volte para a lista de trabalhos.
          </Empty>
        )}
      </Page>
    );
  }

  const t = track.data;
  const current = currentStageOf(t.stages);
  const { text: dueText, overdue } = assignmentDue(assignment, today);
  return (
    <Page title={assignment.title} back="/trabalhos" help={HELP.work}>
      <p className="row small" style={{ gap: 8, marginTop: -8, flexWrap: 'wrap' }}>
        <SubjectDot color={assignment.subjectColor} /> {assignment.subjectName} ·{' '}
        <span style={{ color: overdue ? 'var(--danger)' : undefined }}>
          prazo {formatDayMonth(assignment.dueDate)} ({dueText})
        </span>{' '}
        · {ASSIGNMENT_STATE_LABEL[assignmentState(assignment, today)]}
      </p>
      {!isToDo(assignment) && <p className="muted small">Este trabalho não está mais a fazer. A trilha continua aqui para consulta.</p>}
      <KindBar assignment={assignment} />

      <div className="grid-2 work-grid">
        <div className="stack">
          <PolicyPicker assignmentId={id} track={t} />
          <section aria-labelledby="h-stages">
            <div className="section-head">
              <h2 id="h-stages" className="section-title">
                Trilha do trabalho
              </h2>
              {current === null && (
                <span className="row small" style={{ gap: 4, color: 'var(--success)' }}>
                  <CircleCheck size={16} /> concluída
                </span>
              )}
            </div>
            <ol className="stages">
              {t.stages.map((s) => (
                <StageCard key={s.n} assignmentId={id} track={t} stage={s} current={s.n === current} />
              ))}
            </ol>
          </section>
          <ProcessRecord track={t} />
        </div>
        <div className="work-side">
          <WorkChat assignmentId={id} track={t} />
        </div>
      </div>
    </Page>
  );
}
