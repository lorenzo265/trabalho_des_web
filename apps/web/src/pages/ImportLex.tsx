import { isToDo, type ScrapeResult, type SyncRun } from '@edumind/contracts';
import { CheckCircle2, Download, GraduationCap } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LexBookmarklet } from '../components/LexBookmarklet';
import { Page } from '../components/layout/Page';
import { Spinner } from '../components/ui/bits';
import { clearLexReading, pendingLexReading } from '../lib/lexImport';
import { useConfig, useImportLex } from '../lib/queries';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function summary(reading: ScrapeResult) {
  const assignments = reading.courses.flatMap((c) => c.assignments);
  return {
    courses: reading.courses.length,
    assignments: assignments.length,
    graded: assignments.filter((a) => a.grade !== null).length,
    pending: assignments.filter((a) => isToDo({ ...a, deliveredOutsideAt: null, leftLexAt: null })).length,
  };
}

/**
 * Tela que o favorito "EduMind ← LEX" abre com a leitura feita no navegador do aluno. Mostra o que veio para o aluno
 * conferir; só grava quando ele clica em Importar. Sem leitura pendente, ensina a instalar e usar o favorito.
 */
export function ImportLexPage() {
  const [pending, setPending] = useState(pendingLexReading);
  const [done, setDone] = useState<SyncRun | null>(null);
  const importLex = useImportLex();
  const config = useConfig();
  const lexUrl = config.data?.lexUrl ?? null;

  function discard() {
    clearLexReading();
    setPending(null);
  }

  if (done) {
    const s = done.stats;
    return (
      <Page title="Importar do LEX">
        <section className="card card-pad-lg" aria-labelledby="h-imported">
          <h2 id="h-imported" className="row-wrap" style={{ gap: 8, fontSize: '1.125rem' }}>
            <CheckCircle2 size={22} aria-hidden style={{ color: 'var(--success)' }} /> Importado do LEX
          </h2>
          {s && (
            <p>
              {plural(s.subjects, 'disciplina', 'disciplinas')} e {plural(s.assignments, 'trabalho', 'trabalhos')} lidos
              {s.changes > 0 ? ` · ${plural(s.changes, 'novidade', 'novidades')} desde a última importação` : ''}.
            </p>
          )}
          <div className="row-wrap" style={{ gap: 8, marginTop: 12 }}>
            <Link className="btn btn-primary" to="/disciplinas">
              Ver disciplinas
            </Link>
            <Link className="btn btn-outline" to="/aulas">
              Prazos e novidades
            </Link>
          </div>
        </section>
      </Page>
    );
  }

  if (pending?.ok) {
    const reading = pending.reading;
    const n = summary(reading);
    return (
      <Page title="Importar do LEX">
        <section className="card card-pad-lg" aria-labelledby="h-preview">
          <h2 id="h-preview" style={{ fontSize: '1.125rem' }}>
            Confira o que veio do LEX
          </h2>
          <p className="muted small">
            Lido agora há pouco no seu navegador. {plural(n.courses, 'disciplina', 'disciplinas')}, {plural(n.assignments, 'trabalho', 'trabalhos')} (
            {n.pending} a fazer, {plural(n.graded, 'com nota', 'com nota')}).
          </p>
          {n.courses === 0 ? (
            <p role="alert">O LEX não mostrou nenhuma disciplina em andamento. Confira se entrou com a conta certa.</p>
          ) : (
            <ul className="lex-import-list" style={{ listStyle: 'none', padding: 0, margin: '12px 0 0' }}>
              {reading.courses.map((c) => (
                <li key={c.externalId} className="lex-import-course">
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: 'block', overflowWrap: 'anywhere' }}>
                      {c.name}
                    </strong>
                    {c.professor && <span className="muted small">{c.professor}</span>}
                  </div>
                  <span className="muted small" style={{ whiteSpace: 'nowrap' }}>
                    {plural(c.assignments.length, 'trabalho', 'trabalhos')}
                    {c.assignments.some((a) => a.grade !== null) && ` · ${c.assignments.filter((a) => a.grade !== null).length} com nota`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {importLex.error && (
            <p className="field-error" role="alert" style={{ marginTop: 8 }}>
              {importLex.error.message}
            </p>
          )}
          <div className="row-wrap" style={{ gap: 8, marginTop: 16 }}>
            <button
              className="btn btn-primary"
              disabled={n.courses === 0 || importLex.isPending}
              onClick={() =>
                importLex.mutate(reading, {
                  onSuccess: (run) => {
                    clearLexReading();
                    setDone(run);
                  },
                })
              }
            >
              {importLex.isPending ? <Spinner /> : <Download size={18} aria-hidden />} Importar para o EduMind
            </button>
            <button className="btn btn-ghost" onClick={discard} disabled={importLex.isPending}>
              Descartar
            </button>
          </div>
          <p className="muted small" style={{ marginTop: 10 }}>
            Importar de novo não duplica nada: o que mudou no LEX (prazo, nota, trabalho novo) aparece em Novidades.
          </p>
        </section>
      </Page>
    );
  }

  return (
    <Page title="Importar do LEX">
      {pending && !pending.ok && (
        <div className="form-error" role="alert" style={{ marginBottom: 12 }}>
          {pending.error}
        </div>
      )}
      <section className="card card-pad-lg" aria-labelledby="h-howto">
        <h2 id="h-howto" className="row-wrap" style={{ gap: 8, fontSize: '1.125rem' }}>
          <GraduationCap size={22} aria-hidden /> Traga suas disciplinas do LEX
        </h2>
        <p className="muted small">
          O favorito <strong>EduMind ← LEX</strong> lê, no seu navegador, as disciplinas do semestre, os trabalhos com prazo, a situação de cada um e as
          notas, e traz para cá.
        </p>
        <LexBookmarklet />
        {lexUrl && (
          <a className="btn btn-outline btn-sm" href={lexUrl} target="_blank" rel="noopener noreferrer" style={{ marginTop: 12 }}>
            Abrir o LEX
          </a>
        )}
      </section>
    </Page>
  );
}
