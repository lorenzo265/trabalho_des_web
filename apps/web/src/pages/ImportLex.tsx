import { LEFT_LEX_RETENTION_DAYS, isStaleReading, isToDo, type ScrapeResult, type SyncRun } from '@edumind/contracts';
import { CheckCircle2, Download, GraduationCap } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LexBookmarklet } from '../components/LexBookmarklet';
import { Page } from '../components/layout/Page';
import { Spinner } from '../components/ui/bits';
import { formatDateTime, relativeTime } from '../lib/dates';
import { clearLexReading, pendingLexReading } from '../lib/lexImport';
import { useConfig, useImportLex, useSyncStatus } from '../lib/queries';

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
  const sync = useSyncStatus();
  const lexUrl = config.data?.lexUrl ?? null;
  // A última importação lida com sucesso: uma leitura mais velha que ela (além da tolerância) a API recusaria.
  const lastReadAt = sync.data?.last?.status === 'ok' ? sync.data.last.fetchedAt : null;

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
          {s && s.leftLex > 0 && (
            <p className="muted small">
              {plural(s.leftLex, 'trabalho saiu', 'trabalhos saíram')} do LEX: {s.leftLex === 1 ? 'fica riscado' : 'ficam riscados'} em Trabalhos por {LEFT_LEX_RETENTION_DAYS} dias e
              {s.leftLex === 1 ? ' deixa' : ' deixam'} de contar nos prazos, no plano e nas notas.
            </p>
          )}
          <div className="row-wrap" style={{ gap: 8, marginTop: 12 }}>
            <Link className="btn btn-primary" to="/disciplinas">
              Ver disciplinas
            </Link>
            <Link className="btn btn-outline" to="/trabalhos">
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
    const stale = isStaleReading(reading.fetchedAt, lastReadAt);
    return (
      <Page title="Importar do LEX">
        <section className="card card-pad-lg" aria-labelledby="h-preview">
          <h2 id="h-preview" style={{ fontSize: '1.125rem' }}>
            Confira o que veio do LEX
          </h2>
          <p className="muted small">
            Lido {relativeTime(reading.fetchedAt)} ({formatDateTime(reading.fetchedAt)}) no seu navegador. {plural(n.courses, 'disciplina', 'disciplinas')}, {plural(n.assignments, 'trabalho', 'trabalhos')} (
            {n.pending} a fazer, {plural(n.graded, 'com nota', 'com nota')}).
          </p>
          {stale && lastReadAt && (
            <p className="form-error" role="alert" style={{ marginTop: 8 }}>
              Esta leitura é mais antiga que a última importação ({formatDateTime(lastReadAt)}) e não pode ser importada. Abra o LEX e clique no favorito de
              novo.
            </p>
          )}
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
              disabled={n.courses === 0 || stale || importLex.isPending}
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
