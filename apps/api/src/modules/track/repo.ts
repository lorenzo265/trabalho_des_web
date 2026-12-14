import { currentStageOf, HINT_MAX_LEVEL, TRACK_STAGE_COUNT, type HintLevel, type Track, type TrackStage, type TrackStageStatus, type TrackSummary } from '@edumind/contracts';
import { all, insert, one, run, type Db } from '../../db/db';
import type { WorkTrackEventRow, WorkTrackRow, WorkTrackStageRow } from '../../db/rows';
import { DomainError } from '../../lib/errors';

/** O trabalho do aluno que a trilha acompanha, com o que o Tutor e as telas precisam saber dele. */
export interface TrackedAssignment {
  id: number;
  subjectId: number;
  subjectName: string;
  title: string;
  dueDate: string;
}

export function requireAssignment(db: Db, userId: number, assignmentId: number): TrackedAssignment {
  const a = one<{ id: number; subject_id: number; subject_name: string; title: string; due_date: string }>(
    db,
    `select a.id, a.subject_id, s.name as subject_name, a.title, a.due_date
     from assignments a join subjects s on s.id = a.subject_id where a.id = ? and a.user_id = ?`,
    assignmentId, userId,
  );
  if (!a) throw new DomainError('not_found', 'Trabalho não encontrado.');
  return { id: a.id, subjectId: a.subject_id, subjectName: a.subject_name, title: a.title, dueDate: a.due_date };
}

export const findTrackRow = (db: Db, userId: number, assignmentId: number): WorkTrackRow | undefined =>
  one<WorkTrackRow>(db, 'select * from work_tracks where user_id = ? and assignment_id = ?', userId, assignmentId);

/** A trilha do trabalho, criada (com os padrões) na primeira escrita. Só a rota e o Tutor a criam. */
export function ensureTrackRow(db: Db, userId: number, assignmentId: number, now: string): WorkTrackRow {
  requireAssignment(db, userId, assignmentId);
  const existing = findTrackRow(db, userId, assignmentId);
  if (existing) return existing;
  insert(db, 'insert into work_tracks (user_id, assignment_id, created_at, updated_at) values (?, ?, ?, ?)', userId, assignmentId, now, now);
  return findTrackRow(db, userId, assignmentId)!;
}

/** A trilha como o contrato a descreve; trabalho sem trilha ainda aparece com as sete etapas pendentes e os padrões. */
export function loadTrack(db: Db, userId: number, assignmentId: number): Track {
  requireAssignment(db, userId, assignmentId);
  const row = findTrackRow(db, userId, assignmentId);
  const done = row ? all<WorkTrackStageRow>(db, 'select * from work_track_stages where track_id = ?', row.id) : [];
  const events = row ? all<WorkTrackEventRow>(db, 'select * from work_track_events where track_id = ?', row.id) : [];
  const stages: TrackStage[] = Array.from({ length: TRACK_STAGE_COUNT }, (_, i) => {
    const hit = done.find((d) => d.stage === i + 1);
    return { n: i + 1, status: hit ? hit.status : 'pendente', at: hit ? hit.at : null };
  });
  const hints = Array<number>(HINT_MAX_LEVEL + 1).fill(0);
  for (const e of events) if (e.kind === 'dica' && e.level !== null) hints[e.level]!++;
  return {
    assignmentId,
    brief: row?.brief ?? null,
    policy: row?.policy ?? 'orientar',
    hintLevel: (row?.hint_level ?? 0) as HintLevel,
    attemptsSinceHint: row?.attempts_since_hint ?? 0,
    stages,
    record: {
      attempts: events.filter((e) => e.kind === 'tentativa').length,
      hints,
      refused: events.filter((e) => e.kind === 'pedido_recusado').length,
    },
    threadId: one<{ id: number }>(db, 'select id from chat_threads where user_id = ? and assignment_id = ? order by id limit 1', userId, assignmentId)?.id ?? null,
    updatedAt: row?.updated_at ?? null,
  };
}

export function updateTrackInfo(db: Db, userId: number, assignmentId: number, patch: { brief?: string | null; policy?: 'sem_ia' | 'entender' | 'orientar' }, now: string): void {
  const row = ensureTrackRow(db, userId, assignmentId, now);
  if (patch.brief !== undefined) run(db, 'update work_tracks set brief = ?, updated_at = ? where id = ?', patch.brief, now, row.id);
  if (patch.policy !== undefined) run(db, 'update work_tracks set policy = ?, updated_at = ? where id = ?', patch.policy, now, row.id);
}

/**
 * Marca uma etapa como feita, pulada ou volta a pendente. Resolver ou reabrir uma etapa é um problema novo: a Escada de dicas
 * volta ao degrau 0. A etapa 7 só se fecha com as anteriores resolvidas (feitas ou puladas): pular é permitido, fechar sem
 * olhar o que ficou para trás não.
 */
export function setStage(db: Db, userId: number, assignmentId: number, stage: number, status: TrackStageStatus, now: string): void {
  if (!Number.isInteger(stage) || stage < 1 || stage > TRACK_STAGE_COUNT) throw new DomainError('not_found', 'Etapa não encontrada.');
  const row = ensureTrackRow(db, userId, assignmentId, now);
  if (status !== 'pendente' && stage === TRACK_STAGE_COUNT) {
    const resolved = all<{ stage: number }>(db, 'select stage from work_track_stages where track_id = ? and stage < ?', row.id, stage).length;
    if (resolved < TRACK_STAGE_COUNT - 1) throw new DomainError('invalid', 'Resolva (ou pule) as etapas anteriores antes de fechar a trilha.');
  }
  db.transaction(() => {
    if (status === 'pendente') run(db, 'delete from work_track_stages where track_id = ? and stage = ?', row.id, stage);
    else run(db, 'insert into work_track_stages (track_id, stage, status, at) values (?, ?, ?, ?) on conflict (track_id, stage) do update set status = excluded.status, at = excluded.at', row.id, stage, status, now);
    run(db, 'update work_tracks set hint_level = 0, attempts_since_hint = 0, updated_at = ? where id = ?', now, row.id);
  })();
}

export function recordEvent(db: Db, trackId: number, kind: WorkTrackEventRow['kind'], level: number | null, now: string): void {
  run(db, 'insert into work_track_events (track_id, kind, level, at) values (?, ?, ?, ?)', trackId, kind, level, now);
}

export function saveHintState(db: Db, trackId: number, level: number, attempts: number, now: string): void {
  run(db, 'update work_tracks set hint_level = ?, attempts_since_hint = ?, updated_at = ? where id = ?', level, attempts, now, trackId);
}

/** Uma linha por trabalho que já tem trilha, para as telas Hoje e Trabalhos mostrarem a etapa ao lado do prazo. */
export function listSummaries(db: Db, userId: number): TrackSummary[] {
  const tracks = all<WorkTrackRow>(db, 'select * from work_tracks where user_id = ? order by assignment_id', userId);
  const stages = all<WorkTrackStageRow>(db, 'select s.* from work_track_stages s join work_tracks t on t.id = s.track_id where t.user_id = ?', userId);
  return tracks.map((t) => {
    const mine = stages.filter((s) => s.track_id === t.id);
    const full = Array.from({ length: TRACK_STAGE_COUNT }, (_, i) => ({ n: i + 1, status: (mine.find((s) => s.stage === i + 1)?.status ?? 'pendente') as TrackStageStatus }));
    return {
      assignmentId: t.assignment_id,
      policy: t.policy,
      done: mine.filter((s) => s.status === 'feita').length,
      skipped: mine.filter((s) => s.status === 'pulada').length,
      currentStage: currentStageOf(full),
    };
  });
}

/** O trabalho de cada conversa em modo trabalho: uma conversa por trabalho, criada no primeiro pedido. */
export function ensureWorkThread(db: Db, userId: number, a: TrackedAssignment, now: string): number {
  const existing = one<{ id: number }>(db, 'select id from chat_threads where user_id = ? and assignment_id = ? order by id limit 1', userId, a.id);
  if (existing) return existing.id;
  const title = `Trabalho: ${a.title}`.slice(0, 80);
  return insert(
    db,
    'insert into chat_threads (user_id, subject_id, assignment_id, title, created_at, updated_at) values (?, ?, ?, ?, ?, ?)',
    userId, a.subjectId, a.id, title, now, now,
  );
}
