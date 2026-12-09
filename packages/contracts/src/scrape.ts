import { z } from 'zod';
import { dateOnly, timeOnly } from './common';

/**
 * Formato de saída de QUALQUER adaptador de scraper (mock ou faculdade real).
 * O backend só conhece este formato; descobrir/ler a plataforma é problema do scraper.
 * `externalId` identifica o item na plataforma de origem (importação idempotente).
 */
export const scrapedLessonSchema = z.object({
  externalId: z.string().min(1),
  date: dateOnly,
  start: timeOnly,
  end: timeOnly,
  topic: z.string().nullish().transform((v) => v || null),
  room: z.string().nullish().transform((v) => v || null),
});
export type ScrapedLesson = z.infer<typeof scrapedLessonSchema>;

export const scrapedAssignmentSchema = z.object({
  externalId: z.string().min(1),
  title: z.string().min(1),
  description: z.string().nullish().transform((v) => v || null),
  dueDate: dateOnly,
  status: z.enum(['pendente', 'entregue', 'corrigido']).default('pendente'),
  grade: z.number().nullish().transform((v) => v ?? null),
});
export type ScrapedAssignment = z.infer<typeof scrapedAssignmentSchema>;

export const scrapedCourseSchema = z.object({
  externalId: z.string().min(1),
  name: z.string().min(1),
  professor: z.string().nullish().transform((v) => v || null),
  room: z.string().nullish().transform((v) => v || null),
  lessons: z.array(scrapedLessonSchema).default([]),
  assignments: z.array(scrapedAssignmentSchema).default([]),
});
export type ScrapedCourse = z.infer<typeof scrapedCourseSchema>;

export const scrapeResultSchema = z.object({
  source: z.enum(['mock', 'portal']),
  fetchedAt: z.iso.datetime(),
  courses: z.array(scrapedCourseSchema),
});
export type ScrapeResult = z.infer<typeof scrapeResultSchema>;

/**
 * Uma leitura do LEX mais velha que a última importada é recusada (`stale_reading`), com esta tolerância para o relógio
 * do navegador do aluno estar desajustado em relação ao do servidor.
 */
export const LEX_READING_TOLERANCE_MINUTES = 10;

/** `reading` é mais velha que `lastFetchedAt` (a leitura da última importação) além da tolerância. Instantes ISO. */
export const isStaleReading = (reading: string, lastFetchedAt: string | null): boolean =>
  lastFetchedAt !== null && Date.parse(reading) < Date.parse(lastFetchedAt) - LEX_READING_TOLERANCE_MINUTES * 60_000;

/** Limites da leitura enviada pelo favorito do LEX (o navegador do aluno leu o LEX e manda o resultado). */
export const LEX_IMPORT_LIMITS = { courses: 60, itemsPerCourse: 500 } as const;

export const lexImportSchema = scrapeResultSchema.refine(
  (r) =>
    r.courses.length <= LEX_IMPORT_LIMITS.courses &&
    r.courses.every((c) => c.assignments.length <= LEX_IMPORT_LIMITS.itemsPerCourse && c.lessons.length <= LEX_IMPORT_LIMITS.itemsPerCourse),
  { message: 'A leitura do LEX veio grande demais. Confira se é o LEX da faculdade e tente de novo.' },
);
