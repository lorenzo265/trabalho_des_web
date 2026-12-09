import type { Db } from '../../db/db';
import { all, one, run } from '../../db/db';
import type { SubjectRow } from '../../db/rows';
import { DomainError } from '../../lib/errors';

export const SUBJECT_SQL = `
  select s.*,
    (select count(*) from topics t where t.subject_id = s.id) as topic_count,
    (select count(*) from topics t where t.subject_id = s.id and t.status = 'concluido') as done_count
  from subjects s`;

export const getSubject = (db: Db, userId: number, id: number) =>
  one<SubjectRow>(db, `${SUBJECT_SQL} where s.id = ? and s.user_id = ?`, id, userId);

/** Disciplina do usuário ou `not_found` (disciplina de outro usuário também; o `errorHandler` traduz para 404). */
export function requireSubject(db: Db, userId: number, id: number): SubjectRow {
  const s = getSubject(db, userId, id);
  if (!s) throw new DomainError('not_found', 'Disciplina não encontrada.');
  return s;
}

/** Comparação sem caixa e sem espaços nas pontas, com Unicode (o NOCASE do SQLite só cobre ASCII). */
export const normalizeName = (s: string): string => s.trim().toLocaleLowerCase('pt-BR');

/** A disciplina do aluno que já usa este nome exibido (ocultas contam: o nome continua dela), ou `undefined`. */
export function subjectNameOwner(db: Db, userId: number, name: string, exceptId = -1): { id: number; hidden: boolean } | undefined {
  const wanted = normalizeName(name);
  const hit = all<{ id: number; name: string; hidden_at: string | null }>(
    db, 'select id, name, hidden_at from subjects where user_id = ? and id != ?', userId, exceptId,
  ).find((r) => normalizeName(r.name) === wanted);
  return hit && { id: hit.id, hidden: hit.hidden_at !== null };
}

/**
 * O nome exibido de uma disciplina SEM apelido: o nome do LEX, ou, se outra disciplina do aluno já o usa (a unicidade é por
 * nome exibido), com o código da disciplina: "Redes (_11524_1)". O nome do LEX é um fato que a importação não pode recusar.
 */
export function lexDisplayName(db: Db, userId: number, officialName: string, externalId: string, exceptId = -1): string {
  return subjectNameOwner(db, userId, officialName, exceptId) ? `${officialName} (${externalId})` : officialName;
}

export interface SubjectNames {
  /** Nome que o LEX dá (só a importação passa isto). */
  officialName?: string;
  /** Apelido do aluno; `null` limpa. Só vale em disciplina do LEX. */
  alias?: string | null;
  /** Nome de uma disciplina criada pelo aluno (sem nome do LEX). */
  manualName?: string;
}

/**
 * O ÚNICO escritor de `subjects.name`, `official_name` e `alias`. `name` é o nome exibido, guardado para que as consultas
 * que leem `s.name` não mudem: o apelido, senão o nome do LEX, senão (disciplina manual) o nome que o aluno escolheu.
 * Quem chama confere antes que o apelido e o nome manual não colidem com outra disciplina; o nome do LEX, que a
 * importação não pode recusar, ganha o código da disciplina quando colide (`lexDisplayName`). Devolve o nome exibido.
 */
export function setSubjectNames(db: Db, subjectId: number, names: SubjectNames): string {
  const cur = one<{ user_id: number; name: string; official_name: string | null; alias: string | null; external_id: string | null }>(
    db, 'select user_id, name, official_name, alias, external_id from subjects where id = ?', subjectId,
  );
  if (!cur) throw new DomainError('not_found', 'Disciplina não encontrada.');
  const official = names.officialName ?? cur.official_name;
  const alias = names.alias === undefined ? cur.alias : names.alias;
  const name = alias ?? (official !== null ? lexDisplayName(db, cur.user_id, official, cur.external_id ?? String(subjectId), subjectId) : null) ?? names.manualName ?? cur.name;
  run(db, 'update subjects set name = ?, official_name = ?, alias = ? where id = ?', name, official, alias, subjectId);
  return name;
}
