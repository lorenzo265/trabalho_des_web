import type { LogoutReason } from '@edumind/contracts';
import type { ApiConfig } from '../../config';
import { all, one, run, type Db } from '../../db/db';
import { deleteChunks, removeUserMaterialDir } from '../materials/storage';

/** Nome que o registro de acessos guarda no lugar do dono, depois que a conta é apagada. */
export const DELETED_ACCOUNT_NAME = 'Conta apagada';

/** `true` quando o usuário é o único administrador ativo (apagá-lo ou bloqueá-lo deixaria o app sem admin). */
export function isLastActiveAdmin(db: Db, userId: number): boolean {
  const me = one<{ role: string; is_active: number }>(db, 'select role, is_active from users where id = ?', userId);
  if (!me || me.role !== 'admin' || me.is_active !== 1) return false;
  return one<{ c: number }>(db, "select count(*) c from users where role = 'admin' and is_active = 1")!.c <= 1;
}

/**
 * Apaga a conta e tudo que depende dela. Único caminho de exclusão: o aluno (`DELETE /me`) e o admin
 * (`DELETE /admin/users/:id`) passam por aqui. `reason` é o motivo de logout gravado nas sessões que estavam abertas.
 *
 * Numa transação: tira o texto dos materiais do índice de busca (a tabela FTS não tem cascade), fecha as sessões abertas,
 * anonimiza o registro de acessos (nome, e-mail e IP somem; as datas e o dispositivo ficam) e apaga o usuário (o resto
 * sai por `on delete cascade`). Depois da transação, apaga a pasta de arquivos do aluno: se isso falhar, a conta já se
 * foi e a rotina de retenção limpa a pasta órfã.
 */
export function deleteAccount(db: Db, config: Pick<ApiConfig, 'materialsDir'>, userId: number, reason: LogoutReason, now: string): void {
  db.transaction(() => {
    const materialIds = all<{ id: number }>(db, 'select id from materials where user_id = ?', userId).map((r) => r.id);
    deleteChunks(db, materialIds);
    run(db, 'delete from material_chunks where user_id = ?', userId); // trechos que ficaram sem material
    run(db, 'update sessions set revoked_at = ?, revoke_reason = ? where user_id = ? and revoked_at is null', now, reason, userId);
    run(db, 'update access_logs set logout_at = ?, logout_reason = ? where user_id = ? and logout_at is null', now, reason, userId);
    run(db, 'update access_logs set user_name = ?, user_email = ?, ip = null where user_id = ?', DELETED_ACCOUNT_NAME, '', userId);
    run(db, 'delete from users where id = ?', userId);
  })();
  try {
    removeUserMaterialDir(config, userId);
  } catch (e) {
    console.warn(`[api] não foi possível apagar a pasta de materiais do usuário ${userId}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
