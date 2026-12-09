import { isInLex, isRecentlyLeftLex, isToDo } from '@edumind/contracts';
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, ClipboardList, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChangesCard } from '../components/ChangesCard';
import { LexConnect } from '../components/LexConnect';
import { AssignmentItem, LessonRow } from '../components/items';
import { Page } from '../components/layout/Page';
import { Empty, ErrorState, SkeletonList, Spinner } from '../components/ui/bits';
import { useToast } from '../components/ui/Toast';
import { addDays, formatDateTime, formatDayMonthLong, todayLocal, weekdayShort, weekStartOf, formatDayMonth, relativeTime } from '../lib/dates';
import { HELP } from '../lib/help';
import { refreshAfterSync, useAssignments, useConfig, useHasLessons, useLessons, useLexSession, useStartSync, useSyncStatus } from '../lib/queries';

function SyncCard() {
  const status = useSyncStatus();
  const start = useStartSync();
  const config = useConfig();
  const qc = useQueryClient();
  const isPortal = (status.data?.source ?? config.data?.scraperSource) === 'portal';
  const lex = useLexSession(isPortal);
  // No LEX só dá para sincronizar com a conta conectada e a sessão válida.
  const needsLex = isPortal && !(lex.data?.connected && lex.data.status === 'ok');
  const toast = useToast();
  // Id da execução disparada por este clique; some quando o servidor reporta que ela terminou.
  const [startedId, setStartedId] = useState<number | null>(null);
  const serverRunning = status.data?.current?.status === 'running';
  const running = serverRunning || start.isPending || startedId !== null;
  const last = status.data?.last;

  useEffect(() => {
    if (startedId === null || !last || last.id !== startedId || last.status === 'running') return;
    setStartedId(null);
    refreshAfterSync(qc);
    if (last.status === 'ok' && last.stats) {
      const n = last.stats.changes;
      const counted = last.stats.lessons > 0 ? `${last.stats.lessons} aulas e ${last.stats.assignments} trabalhos` : `${last.stats.assignments} trabalhos`;
      toast.show(`Sincronizado: ${counted}${n > 0 ? ` · ${n} ${n === 1 ? 'novidade' : 'novidades'}` : ''}.`);
    }
    if (last.status === 'error') toast.show(last.error ?? 'A sincronização falhou.', 'error');
  }, [startedId, last, qc, toast]);

  // Segurança: se o servidor nunca reportar o fim, libera o botão.
  useEffect(() => {
    if (startedId === null) return;
    const t = setTimeout(() => setStartedId(null), 180_000);
    return () => clearTimeout(t);
  }, [startedId]);

  const source = isPortal ? 'LEX (Blackboard da La Salle)' : 'Portal de demonstração (local)';

  return (
    <section className="card sync-card" aria-labelledby="h-sync">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="h-sync">Sincronizar com a faculdade</h2>
          <p className="muted small" style={{ marginTop: 2 }}>
            Fonte: {source}. Leitura somente: nada é alterado na plataforma.
          </p>
          <p className="small" style={{ marginTop: 8 }} aria-live="polite">
            {running ? (
              'Lendo suas disciplinas e trabalhos…'
            ) : last ? (
              last.status === 'ok' ? (
                <>
                  <span className="badge badge-success">OK</span> Última sincronização {relativeTime(last.finishedAt ?? last.startedAt)} ({formatDateTime(last.finishedAt ?? last.startedAt)})
                  {last.stats && ` · ${last.stats.subjects} disciplinas, ${last.stats.lessons > 0 ? `${last.stats.lessons} aulas, ` : ''}${last.stats.assignments} trabalhos`}
                </>
              ) : (
                <>
                  <span className="badge badge-danger">Falhou</span> {last.error ?? 'Erro desconhecido.'}
                </>
              )
            ) : (
              <span className="muted">Ainda não sincronizado.</span>
            )}
          </p>
        </div>
        {/* Sem sessão no servidor, quem traz os dados é o favorito "EduMind ← LEX" (abaixo): o botão só confundiria. */}
        {!needsLex && (
          <button
            className="btn btn-primary"
            disabled={running}
            onClick={() => start.mutate(undefined, { onSuccess: (run) => setStartedId(run.id), onError: (e) => toast.error(e) })}
          >
            {running ? <Spinner /> : <RefreshCw size={18} />} {running ? 'Sincronizando…' : 'Sincronizar'}
          </button>
        )}
      </div>
      {isPortal && <LexConnect />}
    </section>
  );
}

/** Agenda semanal de aulas. Só entra na página quando o aluno tem aulas (ADR 0004). */
function WeekAgenda() {
  const today = todayLocal();
  const [weekStart, setWeekStart] = useState(weekStartOf(today));
  const weekEnd = addDays(weekStart, 6);
  const lessons = useLessons(weekStart, weekEnd);

  const byDay = useMemo(() => {
    const map = new Map<string, NonNullable<typeof lessons.data>>();
    for (const l of lessons.data ?? []) map.set(l.date, [...(map.get(l.date) ?? []), l]);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [lessons.data]);

  return (
    <section aria-labelledby="h-agenda">
      <div className="section-head">
        <h2 id="h-agenda" className="section-title" style={{ marginBottom: 0 }}>
          Agenda · {formatDayMonthLong(weekStart)} – {formatDayMonthLong(weekEnd)}
        </h2>
        <div className="row" style={{ gap: 4 }}>
          <Link to="/calendario" className="btn btn-outline btn-sm">
            <CalendarRange size={16} /> Calendário
          </Link>
          <button className="btn btn-outline btn-sm btn-icon" aria-label="Semana anterior" onClick={() => setWeekStart(addDays(weekStart, -7))}>
            <ChevronLeft size={18} />
          </button>
          <button className="btn btn-outline btn-sm" onClick={() => setWeekStart(weekStartOf(today))} disabled={weekStart === weekStartOf(today)}>
            Hoje
          </button>
          <button className="btn btn-outline btn-sm btn-icon" aria-label="Próxima semana" onClick={() => setWeekStart(addDays(weekStart, 7))}>
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      {lessons.isLoading ? (
        <SkeletonList n={3} h={72} />
      ) : lessons.isError ? (
        <ErrorState error={lessons.error} onRetry={() => void lessons.refetch()} />
      ) : byDay.length === 0 ? (
        <div className="card">
          <Empty icon={<CalendarDays size={26} />} title="Nenhuma aula nesta semana">
            Use as setas para ver outras semanas ou sincronize com a faculdade.
          </Empty>
        </div>
      ) : (
        <div className="stack">
          {byDay.map(([date, items]) => (
            <div key={date} className="card">
              <div className="day-head">
                <strong style={{ textTransform: 'capitalize' }}>
                  {weekdayShort(date)}, {formatDayMonth(date)}
                </strong>
                {date === today && <span className="badge badge-info">hoje</span>}
              </div>
              <ul className="items">
                {items.map((l) => (
                  <LessonRow key={l.id} lesson={l} showDate={false} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function LessonsPage() {
  const today = todayLocal();
  const hasLessons = useHasLessons();
  const assignments = useAssignments();
  const [showDone, setShowDone] = useState(false);

  // O que saiu do LEX há menos de 30 dias fica à vista, riscado, mesmo sem "Mostrar concluídos".
  const list = (assignments.data ?? [])
    .filter((a) => isRecentlyLeftLex(a, today) || (showDone ? isInLex(a) : isToDo(a)))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return (
    <Page title="Trabalhos" help={HELP.lessons}>
      <SyncCard />
      <ChangesCard />

      <div className={hasLessons ? 'grid-2' : undefined}>
        {hasLessons && <WeekAgenda />}

        <section aria-labelledby="h-assign" className="card" style={{ alignSelf: 'start' }}>
          <div className="card-title">
            <h2 id="h-assign">Trabalhos e prazos</h2>
            <label className="row small muted" style={{ gap: 6 }}>
              <input type="checkbox" className="checkbox" style={{ width: 20, height: 20 }} checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
              Mostrar concluídos
            </label>
          </div>
          {assignments.isLoading ? (
            <SkeletonList n={2} h={64} />
          ) : list.length === 0 ? (
            <Empty icon={<ClipboardList size={26} />} title="Nada a fazer">
              Quando houver trabalhos na faculdade, eles aparecem aqui com o prazo.
            </Empty>
          ) : (
            <ul className="items">
              {list.map((a) => (
                <AssignmentItem key={a.id} assignment={a} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </Page>
  );
}
