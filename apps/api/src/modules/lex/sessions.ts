import { lexSessionInputSchema, type LexSessionStatus } from '@edumind/contracts';
import { one, run, type Db } from '../../db/db';
import type { SecretBox } from '../../lib/secret-box';

interface Row {
  payload: string;
  status: 'ok' | 'expired';
  connected_at: string;
  checked_at: string | null;
}

/** `lex.lasalle.edu.br` aceita cookies de `lex.lasalle.edu.br` e `.lasalle.edu.br`; nunca os de outros sites (SSO etc.). */
export function cookieBelongsTo(host: string, cookieDomain: string): boolean {
  const d = cookieDomain.replace(/^\./, '').toLowerCase();
  const h = host.toLowerCase();
  return h === d || h.endsWith(`.${d}`);
}

/** Só os cookies do LEX são guardados: o resto do arquivo (outros domínios, localStorage) é descartado. */
export function pickLexCookies(input: unknown, host: string) {
  const parsed = lexSessionInputSchema.parse(input);
  const cookies = parsed.cookies.filter((c) => cookieBelongsTo(host, c.domain));
  return { cookies, origins: [] as unknown[] };
}

export function saveSession(db: Db, box: SecretBox, userId: number, state: object, nowIso: string): void {
  run(
    db,
    `insert into lex_sessions (user_id, payload, status, connected_at, checked_at) values (?, ?, 'ok', ?, null)
     on conflict(user_id) do update set payload = excluded.payload, status = 'ok', connected_at = excluded.connected_at, checked_at = null`,
    userId, box.encrypt(JSON.stringify(state)), nowIso,
  );
}

export type LoadedSession = { state: object; status: 'ok' | 'expired' } | 'none';

/** Lê e decifra. Se não decifra (chave trocada), a sessão é descartada: o aluno precisa conectar de novo. */
export function loadSession(db: Db, box: SecretBox, userId: number): LoadedSession {
  const row = one<Row>(db, 'select * from lex_sessions where user_id = ?', userId);
  if (!row) return 'none';
  const plain = box.decrypt(row.payload);
  if (plain === null) {
    deleteSession(db, userId);
    return 'none';
  }
  return { state: JSON.parse(plain) as object, status: row.status };
}

export const markChecked = (db: Db, userId: number, status: 'ok' | 'expired', nowIso: string): void => {
  run(db, 'update lex_sessions set status = ?, checked_at = ? where user_id = ?', status, nowIso, userId);
};

export const deleteSession = (db: Db, userId: number): void => {
  run(db, 'delete from lex_sessions where user_id = ?', userId);
};

export function sessionStatus(db: Db, userId: number): LexSessionStatus {
  const row = one<Row>(db, 'select status, connected_at, checked_at from lex_sessions where user_id = ?', userId);
  return row
    ? { connected: true, status: row.status, connectedAt: row.connected_at, checkedAt: row.checked_at }
    : { connected: false, status: null, connectedAt: null, checkedAt: null };
}
