import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { ApiConfig } from '../../config';
import { all, type Db } from '../../db/db';

/** Onde o arquivo de um material fica no disco: MATERIALS_DIR/<id do aluno>/<id do material> (sem o nome original). */
export const materialFile = (config: Pick<ApiConfig, 'materialsDir'>, userId: number, materialId: number): string =>
  join(config.materialsDir, String(userId), String(materialId));

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  html: 'text/html',
  htm: 'text/html',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  zip: 'application/zip',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
};

/** Tipo pelo nome do arquivo (o .zip não guarda o tipo). */
export function mimeFor(fileName: string): string {
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  return MIME[ext] ?? 'application/octet-stream';
}

/** Apaga os arquivos dos materiais do disco (ignora os que já não existem). */
export function removeMaterialFiles(config: Pick<ApiConfig, 'materialsDir'>, userId: number, ids: number[]): void {
  for (const id of ids) rmSync(materialFile(config, userId, id), { force: true });
}

/** Apaga do índice de busca os trechos dos materiais (a tabela FTS não tem cascade). */
export function deleteChunks(db: Db, ids: number[]): void {
  const del = db.prepare('delete from material_chunks where material_id = ?');
  for (const id of ids) del.run(id);
}

/** Apaga trechos e arquivos de todos os materiais de uma disciplina (as linhas somem pelo `on delete cascade`). */
export function purgeSubjectMaterials(db: Db, config: Pick<ApiConfig, 'materialsDir'>, userId: number, subjectId: number): void {
  const ids = all<{ id: number }>(db, 'select id from materials where subject_id = ? and user_id = ?', subjectId, userId).map((r) => r.id);
  deleteChunks(db, ids);
  removeMaterialFiles(config, userId, ids);
}

/** Apaga a pasta de arquivos de um aluno inteira (conta apagada). Não falha se ela não existe. */
export function removeUserMaterialDir(config: Pick<ApiConfig, 'materialsDir'>, userId: number): void {
  rmSync(join(config.materialsDir, String(userId)), { recursive: true, force: true });
}
