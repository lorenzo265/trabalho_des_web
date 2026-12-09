import {
  MAX_ACTIVE_ADJUSTMENTS,
  planAdjustmentSchema,
  type PlanAdjustment,
  type PlanAdjustmentItem,
} from '@edumind/contracts';
import { all, insert, one, run, type Db } from '../../db/db';
import { HttpError } from '../../lib/errors';
import { addDays, dayMonth, weekdayName } from '../../lib/dates';
import { checkAdjustment } from './engine';
import type { StudentSituation } from '../situation';

/**
 * Ajustes do plano que o aluno declarou (prova, tempo, foco), guardados na tabela `plan_adjustments`.
 * A porta de entrada de quem escreve é `addAdjustment` (valida o formato e confere os ids contra os dados do aluno);
 * a de quem lê é `activeAdjustments` (só os que ainda valem). O motor do plano confere de novo a cada leitura.
 */

/** Ajustes vencidos há mais de 30 dias são apagados na hora de gravar um novo (uma instância só: não precisa de tarefa agendada). */
const KEEP_EXPIRED_DAYS = 30;

const dayLabel = (date: string) => `${weekdayName(date).split('-')[0]} ${dayMonth(date)}`;
const hoursLabel = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : h === 0 ? `${m} min` : `${h} h ${m} min`;
};

/** Último dia em que o ajuste vale: a data da prova ou o fim do período. */
export function adjustmentEndsOn(s: StudentSituation, a: PlanAdjustment): string {
  switch (a.kind) {
    case 'prova':
      return a.date;
    case 'tempo':
    case 'foco':
      return a.until;
  }
}

/** Minúsculas e sem acento, para comparar títulos com o nome da disciplina. */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Texto para o aluno, montado com os nomes que estão nos dados dele. */
export function adjustmentLabel(s: StudentSituation, a: PlanAdjustment): string {
  const subjectName = (id: number) => s.subjects.find((x) => x.id === id)?.name ?? 'disciplina';
  switch (a.kind) {
    case 'prova': {
      // "Prova 1" ganha o prefixo e a disciplina; "Prova de Banco de Dados" já se explica sozinho.
      const name = subjectName(a.subjectId);
      const title = fold(a.title.trim());
      const prefix = /^prova (de|do|da|dos|das)\b/.test(title) ? '' : 'Prova: ';
      const suffix = title.includes(fold(name)) ? '' : ` (${name})`;
      return `${prefix}${a.title.trim()}${suffix}, ${dayLabel(a.date)}`;
    }
    case 'tempo':
      return `${hoursLabel(a.weeklyMinutes)} por semana, de ${dayMonth(a.from)} a ${dayMonth(a.until)}`;
    case 'foco':
      return `Foco em ${subjectName(a.subjectId)} até ${dayLabel(a.until)}`;
  }
}

interface Row {
  id: number;
  payload: string;
  source: 'aluno' | 'tutor';
  ends_on: string;
}

function toItem(s: StudentSituation, r: Row): PlanAdjustmentItem | null {
  let raw: unknown;
  try {
    raw = JSON.parse(r.payload);
  } catch {
    return null;
  }
  const parsed = planAdjustmentSchema.safeParse(raw);
  if (!parsed.success) return null;
  return { id: r.id, adjustment: parsed.data, label: adjustmentLabel(s, parsed.data), endsOn: r.ends_on, source: r.source };
}

/**
 * Ajustes que valem hoje, na ordem em que foram criados: ainda dentro do prazo e que o motor aceita (um trabalho que o
 * LEX passou a mostrar como entregue, por exemplo, deixa de valer sozinho). Linhas ilegíveis também ficam de fora.
 */
export function activeAdjustments(db: Db, userId: number, s: StudentSituation): PlanAdjustmentItem[] {
  const rows = all<Row>(db, 'select id, payload, source, ends_on from plan_adjustments where user_id = ? and ends_on >= ? order by id', userId, s.today);
  return rows.flatMap((r) => {
    const item = toItem(s, r);
    return item && checkAdjustment(s, item.adjustment).ok ? [item] : [];
  });
}

/**
 * Lê o formato de um ajuste (422 em português quando não vale). O tipo `trabalho_pronto` deixou de existir: vive agora
 * como "entreguei fora do LEX", anotação no próprio trabalho. Um app aberto desde antes (PWA) ainda pode mandá-lo, e
 * recebe a explicação em vez de um erro de formato.
 */
export function parseAdjustment(input: unknown): PlanAdjustment {
  if (typeof input === 'object' && input !== null && (input as { kind?: unknown }).kind === 'trabalho_pronto') {
    throw new HttpError(
      422,
      'validation_error',
      'Esse ajuste mudou: use "Entreguei fora do LEX" no trabalho (na tela Trabalhos ou no Plano de estudos). Atualize o app e tente de novo.',
    );
  }
  const parsed = planAdjustmentSchema.safeParse(input);
  if (!parsed.success) throw new HttpError(422, 'validation_error', parsed.error.issues[0]?.message ?? 'Ajuste inválido.');
  return parsed.data;
}

/**
 * Valida e grava um ajuste do aluno. `input` é desconhecido de propósito: quem escreve (formulário, Tutor) passa pelo
 * mesmo caminho. Recusa com 422 e um motivo em português. Pedir o mesmo ajuste de novo devolve o que já existe.
 */
export function addAdjustment(
  db: Db,
  userId: number,
  input: unknown,
  source: 'aluno' | 'tutor',
  s: StudentSituation,
  now: string,
): { item: PlanAdjustmentItem; created: boolean } {
  const adjustment = parseAdjustment(input);
  const checked = checkAdjustment(s, adjustment);
  if (!checked.ok) throw new HttpError(422, 'validation_error', checked.reason);

  const active = activeAdjustments(db, userId, s);
  const payload = JSON.stringify(adjustment);
  const same = active.find((i) => JSON.stringify(i.adjustment) === payload);
  if (same) return { item: same, created: false };
  if (active.length >= MAX_ACTIVE_ADJUSTMENTS) {
    throw new HttpError(422, 'validation_error', `Você já tem ${MAX_ACTIVE_ADJUSTMENTS} ajustes valendo. Remova algum antes de adicionar outro.`);
  }

  const endsOn = adjustmentEndsOn(s, adjustment);
  let id = 0;
  db.transaction(() => {
    run(db, 'delete from plan_adjustments where user_id = ? and ends_on < ?', userId, addDays(s.today, -KEEP_EXPIRED_DAYS));
    id = insert(
      db,
      'insert into plan_adjustments (user_id, payload, source, ends_on, created_at) values (?, ?, ?, ?, ?)',
      userId, payload, source, endsOn, now,
    );
  })();
  return { item: { id, adjustment, label: adjustmentLabel(s, adjustment), endsOn, source }, created: true };
}

/** Remove um ajuste do aluno; `false` quando não existe ou é de outro aluno. */
export function removeAdjustment(db: Db, userId: number, id: number): boolean {
  if (!one(db, 'select 1 as x from plan_adjustments where id = ? and user_id = ?', id, userId)) return false;
  run(db, 'delete from plan_adjustments where id = ? and user_id = ?', id, userId);
  return true;
}
