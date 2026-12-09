import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db/db';
import { hashPassword } from '../src/lib/password';
import { bootstrapAdmin, findUserByEmail, insertUser } from '../src/modules/auth/users';

const NOW = '2026-10-23T15:00:00.000Z';
const admin = { email: 'Admin@Teste.com', password: 'admin-12345', name: 'Admin' };
const row = (db: Db) => findUserByEmail(db, 'admin@teste.com');

describe('bootstrapAdmin', () => {
  it('sem conta com o e-mail, cria o administrador', async () => {
    const db = openDb(':memory:');
    expect(await bootstrapAdmin(db, admin, NOW)).toBe('created');
    expect(row(db)).toMatchObject({ role: 'admin', is_active: 1 });
  });

  it('conta existente com a mesma senha é promovida, sem trocar a senha', async () => {
    const db = openDb(':memory:');
    const hash = await hashPassword(admin.password);
    insertUser(db, { name: 'Aluno', email: 'admin@teste.com', passwordHash: hash, createdAt: NOW });
    expect(await bootstrapAdmin(db, admin, NOW)).toBe('promoted');
    expect(row(db)).toMatchObject({ role: 'admin', is_active: 1, password_hash: hash });
  });

  it('conta existente com outra senha não é promovida (quem cadastrou o e-mail primeiro não vira admin)', async () => {
    const db = openDb(':memory:');
    insertUser(db, { name: 'Intruso', email: 'admin@teste.com', passwordHash: await hashPassword('outra-senha-123'), createdAt: NOW });
    expect(await bootstrapAdmin(db, admin, NOW)).toBe('conflict');
    expect(row(db)).toMatchObject({ role: 'user', is_active: 1 });
  });

  it('conta só do Google (sem senha) não é promovida', async () => {
    const db = openDb(':memory:');
    insertUser(db, { name: 'Google', email: 'admin@teste.com', passwordHash: '', googleSub: 'g-123', createdAt: NOW });
    expect(await bootstrapAdmin(db, admin, NOW)).toBe('conflict');
    expect(row(db)).toMatchObject({ role: 'user', password_hash: '' });
  });

  it('administrador ativo continua como está, com qualquer senha na configuração', async () => {
    const db = openDb(':memory:');
    await bootstrapAdmin(db, admin, NOW);
    expect(await bootstrapAdmin(db, { ...admin, password: 'trocada-9999' }, NOW)).toBe('unchanged');
  });

  it('administrador desativado só volta com a senha certa', async () => {
    const db = openDb(':memory:');
    await bootstrapAdmin(db, admin, NOW);
    db.prepare("update users set is_active = 0 where email = 'admin@teste.com'").run();
    expect(await bootstrapAdmin(db, { ...admin, password: 'trocada-9999' }, NOW)).toBe('conflict');
    expect(row(db)!.is_active).toBe(0);
    expect(await bootstrapAdmin(db, admin, NOW)).toBe('promoted');
    expect(row(db)!.is_active).toBe(1);
  });
});
