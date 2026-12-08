import { z } from 'zod';
import { isoDateTime } from './common';

/**
 * Materiais de uma disciplina (arquivos do LEX que o aluno enviou ao EduMind no .zip do favorito).
 * `status` é o da extração de texto para o Tutor IA: `pending` (na fila), `ok` (indexado), `skipped` (tipo sem texto,
 * ex.: imagem) ou `failed` (o arquivo não pôde ser lido).
 */
export const materialStatusSchema = z.enum(['pending', 'ok', 'skipped', 'failed']);
export type MaterialStatus = z.infer<typeof materialStatusSchema>;

export const materialSchema = z.object({
  id: z.number().int(),
  subjectId: z.number().int(),
  /** Pastas dentro do .zip, sem a pasta da disciplina (ex.: ["Semana 1", "Slides"]); vazio = raiz. */
  folders: z.array(z.string()),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.number().int(),
  status: materialStatusSchema,
  /** Quantos trechos de texto o Tutor pode consultar. */
  chunks: z.number().int(),
  createdAt: isoDateTime,
});
export type Material = z.infer<typeof materialSchema>;

export const materialsResponseSchema = z.object({
  items: z.array(materialSchema),
  /** Bytes usados por todos os materiais do aluno e a cota dele. */
  usedBytes: z.number().int(),
  quotaBytes: z.number().int(),
});
export type MaterialsResponse = z.infer<typeof materialsResponseSchema>;

/** Resposta do envio do .zip. */
export const materialsUploadSchema = z.object({
  added: z.number().int(),
  replaced: z.number().int(),
  skipped: z.array(z.string()),
});
export type MaterialsUpload = z.infer<typeof materialsUploadSchema>;
