import { insert, one, type Db } from '../../db/db';
import type { UserRow } from '../../db/rows';
import { hashPassword, verifyPassword } from '../../lib/password';

export const findUserById = (db: Db, id: number) => one<UserRow>(db, 'select * from users where id = ?', id);
export const findUserByEmail = (db: Db, email: string) =>
  one<UserRow>(db, 'select * from users where email = ?', email);
export const findUserByGoogleSub = (db: Db, sub: string) =>
  one<UserRow>(db, 'select * from users where google_sub = ?', sub);

export interface NewUser {
  name: string;
  email: string;
  /** Vazio = conta sem senha (criada pelo Google). */
  passwordHash: string;
  googleSub?: string;
  role?: 'user' | 'admin';
  level?: UserRow['level'];
  isActive?: boolean;
  /** Quando o aluno aceitou o aviso de privacidade (cadastro por senha ou Google); ausente = sem aceite registrado. */
  privacyAcceptedAt?: string;
  createdAt: string;
}

export function insertUser(db: Db, u: NewUser): UserRow {
  const id = insert(
    db,
    `insert into users (email, name, password_hash, google_sub, level, role, is_active, created_at, privacy_accepted_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    u.email, u.name, u.passwordHash, u.googleSub ?? null, u.level ?? 'superior', u.role ?? 'user', u.isActive === false ? 0 : 1, u.createdAt,
    u.privacyAcceptedAt ?? null,
  );
  return findUserById(db, id)!;
}

/**
 * Cria (ou promove) o administrador inicial. Idempotente; nunca troca a senha de uma conta existente.
 * O cadastro não confirma e-mail: quem registrasse o ADMIN_EMAIL primeiro viraria administrador no início seguinte.
 * Por isso uma conta já existente só é promovida (ou reativada) se a senha de ADMIN_PASSWORD confere com a dela;
 * conta só do Google (sem senha) ou com outra senha fica como está e o resultado é `conflict`.
 */
export async function bootstrapAdmin(
  db: Db,
  admin: { email: string; password: string; name: string },
  nowIso: string,
): Promise<'created' | 'promoted' | 'unchanged' | 'conflict'> {
  const email = admin.email.trim().toLowerCase();
  const existing = findUserByEmail(db, email);
  if (!existing) {
    insertUser(db, {
      name: admin.name,
      email,
      passwordHash: await hashPassword(admin.password),
      role: 'admin',
      createdAt: nowIso,
    });
    return 'created';
  }
  if (existing.role === 'admin' && existing.is_active === 1) return 'unchanged';
  // Hash ausente (conta só do Google) ou malformado: não confere, e o início da API não pode cair por isso.
  const confere = existing.password_hash
    ? await verifyPassword(admin.password, existing.password_hash).catch(() => false)
    : false;
  if (!confere) return 'conflict';
  db.prepare("update users set role = 'admin', is_active = 1 where id = ?").run(existing.id);
  return 'promoted';
}
