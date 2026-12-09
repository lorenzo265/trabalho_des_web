import { subjectProgress } from '../lib/subject';
import { BookOpen, Eye, Plus, RefreshCw, User } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Subject } from '@edumind/contracts';
import { Page } from '../components/layout/Page';
import { SubjectFormModal } from '../components/SubjectFormModal';
import { Empty, ErrorState, ProgressBar, SkeletonList } from '../components/ui/bits';
import { HELP } from '../lib/help';
import { useHiddenSubjects, useSubjectMutations, useSubjects } from '../lib/queries';
import { useToast } from '../components/ui/Toast';

function SubjectCard({ s, previous = false }: { s: Subject; previous?: boolean }) {
  return (
    <li>
      <Link to={`/disciplinas/${s.id}`} className="subject-card" style={{ ['--c' as string]: s.color }}>
        <span className="subject-bar" aria-hidden />
        <div className="subject-main">
          <div className="row" style={{ gap: 8 }}>
            <strong className="truncate">{s.name}</strong>
            {s.source === 'scraper' && !previous && (
              <span className="badge badge-info" title="Veio da plataforma da faculdade">
                <RefreshCw size={11} /> Sincronizada
              </span>
            )}
          </div>
          {s.officialName && s.officialName !== s.name && <div className="muted small truncate">No LEX: {s.officialName}</div>}
          <div className="muted small truncate row" style={{ gap: 4 }}>
            <User size={13} aria-hidden />
            {[s.professor, s.room].filter(Boolean).join(' — ') || 'Sem professor/local informado'}
          </div>
          <div className="row" style={{ gap: 10, marginTop: 8 }}>
            <div style={{ flex: 1 }}>
              <ProgressBar value={subjectProgress(s)} color={s.color} label={`Progresso em ${s.name}`} />
            </div>
            <span className="small muted nowrap">{s.topicCount === 0 ? 'sem tópicos' : `${s.doneCount}/${s.topicCount} tópicos`}</span>
          </div>
        </div>
      </Link>
    </li>
  );
}

/** "Ocultas (n)": o que o aluno tirou da tela. Nada foi apagado; "Mostrar de novo" devolve a disciplina. */
function HiddenSubjects({ items }: { items: readonly Subject[] }) {
  const { update } = useSubjectMutations();
  const toast = useToast();
  if (items.length === 0) return null;
  return (
    <details className="card" style={{ marginTop: 16 }}>
      <summary className="small" style={{ cursor: 'pointer', fontWeight: 600 }}>
        Ocultas ({items.length})
      </summary>
      <ul className="stack" style={{ marginTop: 8, listStyle: 'none', padding: 0 }}>
        {items.map((s) => (
          <li key={s.id} className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
            <Link to={`/disciplinas/${s.id}`} className="truncate">
              {s.name}
            </Link>
            <button
              className="btn btn-outline btn-sm"
              disabled={update.isPending}
              aria-label={`Mostrar de novo: ${s.name}`}
              onClick={() => update.mutate({ id: s.id, patch: { hidden: false } }, { onError: (e) => toast.error(e) })}
            >
              <Eye size={15} aria-hidden /> Mostrar de novo
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function SubjectsPage() {
  const subjects = useSubjects();
  const hidden = useHiddenSubjects();
  const [open, setOpen] = useState(false);
  // Em andamento (ou criadas pelo aluno) × períodos anteriores (o LEX deixou de trazer, em geral no fim do semestre).
  const current = (subjects.data ?? []).filter((s) => s.leftLexAt === null);
  const previous = (subjects.data ?? []).filter((s) => s.leftLexAt !== null);

  return (
    <Page
      title="Suas matérias"
      help={HELP.subjects}
      actions={
        <button className="btn btn-primary btn-sm only-desktop" onClick={() => setOpen(true)}>
          <Plus size={16} /> Adicionar nova matéria
        </button>
      }
    >
      {subjects.isLoading ? (
        <SkeletonList n={3} h={92} />
      ) : subjects.isError ? (
        <ErrorState error={subjects.error} onRetry={() => void subjects.refetch()} />
      ) : current.length === 0 && previous.length === 0 ? (
        <div className="card">
          <Empty icon={<BookOpen size={26} />} title="Cadastre sua primeira matéria" action={<button className="btn btn-primary" onClick={() => setOpen(true)}>Adicionar matéria</button>}>
            Ou use "Sincronizar" na tela Trabalhos para trazer suas disciplinas da faculdade.
          </Empty>
        </div>
      ) : (
        <>
          <ul className="subject-grid">
            {current.map((s) => (
              <SubjectCard key={s.id} s={s} />
            ))}
          </ul>
          {previous.length > 0 && (
            <details className="card" style={{ marginTop: 16 }}>
              <summary className="small" style={{ cursor: 'pointer', fontWeight: 600 }}>
                Períodos anteriores ({previous.length})
              </summary>
              <p className="small muted" style={{ margin: '8px 0' }}>
                O LEX deixou de trazer estas disciplinas (em geral, o semestre acabou). Elas ficam aqui com as notas e os trabalhos.
              </p>
              <ul className="subject-grid">
                {previous.map((s) => (
                  <SubjectCard key={s.id} s={s} previous />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      <HiddenSubjects items={hidden.data ?? []} />

      <button className="btn btn-block add-subject only-mobile" style={{ background: 'var(--info-soft)', color: 'var(--primary)', borderColor: 'transparent' }} onClick={() => setOpen(true)}>
        <Plus size={18} /> Adicionar nova matéria
      </button>

      {open && <SubjectFormModal onClose={() => setOpen(false)} />}
    </Page>
  );
}
