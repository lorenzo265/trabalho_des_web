import type { AssignmentStatus } from '@edumind/contracts';
import { cleanText, mapAssignmentStatus } from '../normalize';

/**
 * Helpers PUROS do adaptador Moodle: transformam o texto que o Moodle mostra ao aluno
 * (em português ou inglês) no formato dos contratos. Sem navegador, fáceis de testar.
 */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, fev: 2, mar: 3, apr: 4, abr: 4, may: 5, mai: 5, jun: 6, jul: 7,
  aug: 8, ago: 8, sep: 9, set: 9, oct: 10, out: 10, nov: 11, dec: 12, dez: 12,
};

const fold = (s: string): string =>
  cleanText(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

const iso = (y: number, m: number, d: number): string | null => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/**
 * Data exibida pelo Moodle → "AAAA-MM-DD". Aceita:
 *  - "Tuesday, 12 December 2023, 12:00 AM" · "12 December 2023"
 *  - "terça-feira, 12 de dezembro de 2023, 00:00" · "12 dez 2023"
 *  - "12/12/2023 00:00"
 * A data é a que o aluno VÊ (fuso do usuário no Moodle), nunca a conversão de um timestamp.
 */
export function parseMoodleDate(s: string | null | undefined): string | null {
  const t = fold(s ?? '');
  const numeric = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(t);
  if (numeric) return iso(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  const named = /\b(\d{1,2})(?:o|st|nd|rd|th)?\s+(?:de\s+)?([a-z]{3,})\.?,?\s+(?:de\s+)?(\d{4})\b/.exec(t);
  if (named) {
    const month = MONTHS[named[2]!.slice(0, 3)];
    if (month) return iso(Number(named[3]), month, Number(named[1]));
  }
  return null;
}

/** "12:00 AM" / "3:30 PM" / "15:30" / "15h30" → "HH:mm" (primeira hora do texto). */
export function parseMoodleTime(s: string | null | undefined): string | null {
  const times = parseAllTimes(s);
  return times[0] ?? null;
}

function parseAllTimes(s: string | null | undefined): string[] {
  const out: string[] = [];
  for (const m of fold(s ?? '').matchAll(/\b(\d{1,2})(?::|h)(\d{2})\s*([ap]\.?m\.?)?/g)) {
    let h = Number(m[1]);
    const min = Number(m[2]);
    const mer = m[3]?.[0];
    if (mer === 'p' && h < 12) h += 12;
    if (mer === 'a' && h === 12) h = 0;
    if (h > 23 || min > 59) continue;
    out.push(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  }
  return out;
}

/** "10:00 AM » 11:30 AM" / "10:00 » 11:30" / "10:00 - 11:30" → { start, end }; só uma hora → end = start. */
export function parseMoodleTimeRange(s: string | null | undefined): { start: string; end: string } | null {
  const t = parseAllTimes(s);
  if (t.length === 0) return null;
  return { start: t[0]!, end: t[1] ?? t[0]! };
}

/** Meses do texto "Tuesday, 3 November" (sem ano) → { day, month }. */
export function parseDayMonth(s: string | null | undefined): { day: number; month: number } | null {
  const m = /\b(\d{1,2})\s+(?:de\s+)?([a-z]{3,})/.exec(fold(s ?? ''));
  if (!m) return null;
  const month = MONTHS[m[2]!.slice(0, 3)];
  return month ? { day: Number(m[1]), month } : null;
}

/**
 * Situação do trabalho a partir do texto de "submission status" do Moodle.
 * Tem nota → corrigido; "Submitted/Enviado para avaliação" → entregue; o resto → pendente.
 */
export function moodleAssignmentStatus(submission: string | null | undefined, hasGrade: boolean): AssignmentStatus {
  if (hasGrade) return 'corrigido';
  const t = fold(submission ?? '');
  if (/\b(no submission|nenhum envio|sem envio|not submitted|nao enviado|nao ha envio)\b/.test(t)) return 'pendente';
  if (/(submitted|enviado|entregue|submetido)/.test(t)) return 'entregue';
  if (/(graded|avaliado|corrigido)/.test(t)) return 'corrigido';
  return mapAssignmentStatus(submission);
}

/** Nota exibida ("85,00", "-", "7.5") → número; sem nota → null. */
export function parseMoodleNumber(s: string | null | undefined): number | null {
  const t = cleanText(s);
  if (!t || /^[-–—]+$/.test(t)) return null;
  const m = /-?\d+(?:[.,]\d+)?/.exec(t);
  if (!m) return null;
  const n = Number(m[0].replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/**
 * Nota do item do boletim na escala 0–10 usada pelo app.
 * Prefere a coluna de percentual ("85,00 %"); senão nota ÷ máximo do intervalo ("0–100").
 */
export function moodleGradeOutOf10(cells: { grade?: string; range?: string; percentage?: string }): number | null {
  const pct = parseMoodleNumber(cells.percentage);
  if (pct !== null && /%/.test(cells.percentage ?? '')) return round1(Math.min(10, Math.max(0, pct / 10)));
  const grade = parseMoodleNumber(cells.grade);
  if (grade === null) return null;
  const nums = [...(cells.range ?? '').matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(',', '.')));
  const max = nums.length ? nums[nums.length - 1]! : null;
  if (max && max > 0) return round1(Math.min(10, Math.max(0, (grade / max) * 10)));
  return round1(grade);
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Nome do professor a partir de linhas como "Teacher: Fulana" / "Professor(a): Fulano". */
export function parseTeacherLines(text: string): string | null {
  const names: string[] = [];
  for (const line of text.split(/\n+/)) {
    const m = /^\s*(?:teacher|professor(?:a|\(a\))?|docente|lecturer)\s*:\s*(.+)$/i.exec(line);
    if (m) names.push(cleanText(m[1]));
  }
  const unique = [...new Set(names.filter(Boolean))];
  return unique.length ? unique.join(', ') : null;
}
