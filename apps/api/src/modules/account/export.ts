import { all, one, type Db } from '../../db/db';
import type { UserRow } from '../../db/rows';

/** Formato do arquivo de "Baixar meus dados". Mudou a forma de algum campo? Aumente. */
export const EXPORT_VERSION = 1;

type Row = Record<string, unknown>;

/**
 * Tudo que o app guarda do aluno, para o arquivo JSON de portabilidade. Cada tabela sai como as linhas dela (nomes de
 * coluna do banco), com `select *`: uma coluna nova (as anotações de disciplina, por exemplo) entra no arquivo sem mexer
 * aqui. Ficam de fora, de propósito, o que é segredo ou não é dado do aluno: hash da senha, `sub` do Google, token das
 * sessões (só o hash dele existe) e a sessão cifrada do LEX (só a situação dela sai). Toda consulta filtra pelo dono.
 */
export function exportAccount(db: Db, userId: number, now: string): Row {
  const user = one<UserRow>(db, 'select * from users where id = ?', userId);
  if (!user) throw new Error('Usuário não encontrado.');
  const own = (table: string) => all<Row>(db, `select * from ${table} where user_id = ? order by id`, userId);

  const threads = own('chat_threads');
  const messages = all<Row & { thread_id: number }>(
    db,
    'select m.* from chat_messages m join chat_threads t on t.id = m.thread_id where t.user_id = ? order by m.id',
    userId,
  );

  // Trilhas dos trabalhos: o enunciado que o aluno colou, as etapas e o Registro do processo (contagens e instantes).
  const tracks = own('work_tracks');
  const stages = all<Row & { track_id: number }>(db, 'select s.* from work_track_stages s join work_tracks t on t.id = s.track_id where t.user_id = ? order by s.track_id, s.stage', userId);
  const events = all<Row & { track_id: number }>(db, 'select e.* from work_track_events e join work_tracks t on t.id = e.track_id where t.user_id = ? order by e.id', userId);

  const { password_hash, google_sub, ...account } = user;
  return {
    version: EXPORT_VERSION,
    exportedAt: now,
    account: { ...account, google: google_sub !== null, hasPassword: password_hash !== '' },
    subjects: own('subjects'),
    topics: all<Row>(db, 'select t.* from topics t join subjects s on s.id = t.subject_id where s.user_id = ? order by t.id', userId),
    dailyGoals: own('daily_goals'),
    studySessions: own('study_sessions'),
    assignments: own('assignments'),
    lessons: own('lessons'),
    workTracks: tracks.map((t) => ({ ...t, stages: stages.filter((x) => x.track_id === t.id), events: events.filter((x) => x.track_id === t.id) })),
    chatThreads: threads.map((t) => ({ ...t, messages: messages.filter((m) => m.thread_id === t.id) })),
    materials: own('materials'),
    studyProfile: one<Row>(db, 'select * from study_profiles where user_id = ?', userId) ?? null,
    planAdjustments: own('plan_adjustments'),
    proposals: own('proposals'),
    changeEvents: own('change_events'),
    syncRuns: own('sync_runs'),
    lexSession: one<Row>(db, 'select status, connected_at, checked_at from lex_sessions where user_id = ?', userId) ?? null,
    sessions: all<Row>(
      db,
      `select id, device, user_agent, ip, created_at, last_seen_at, expires_at, revoked_at, revoke_reason
       from sessions where user_id = ? order by id`,
      userId,
    ),
    accessLogs: all<Row>(db, 'select * from access_logs where user_id = ? order by id', userId),
  };
}
