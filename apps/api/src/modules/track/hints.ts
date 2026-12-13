import { ATTEMPTS_TO_CLIMB, HINT_MAX_LEVEL, type HintLevel, type MessageIntent } from '@edumind/contracts';

/**
 * Escada de dicas (ADR 0005): regra pura, sem banco nem IA. O Tutor só sobe um degrau depois de o aluno mostrar uma
 * tentativa nova, e o degrau 4 (Encaminhamento) não chama a IA: manda o aluno ao professor ou ao monitor.
 * Nenhum degrau entrega a resposta final; isso é do texto do Tutor (prompt.ts) e do limite de tamanho (turn.ts).
 */
export interface HintState {
  level: HintLevel;
  /** Tentativas mostradas desde a última subida. */
  attempts: number;
}

export type HintDecision =
  /** A IA responde neste degrau (nunca acima de 3: o 4 não usa IA). */
  | { kind: 'answer'; level: HintLevel }
  /** Pediu mais ajuda sem ter mostrado uma tentativa nova: o app pede a tentativa antes de subir. */
  | { kind: 'need_attempt' }
  /** Degrau 4: encaminhar ao professor ou ao monitor, com o resumo do que o aluno já tentou. */
  | { kind: 'handoff' };

export const MAX_AI_LEVEL = HINT_MAX_LEVEL - 1;

export function decideHint(state: HintState, intent: MessageIntent | undefined): { state: HintState; decision: HintDecision } {
  const answerAt = (s: HintState): HintDecision => ({ kind: 'answer', level: Math.min(s.level, MAX_AI_LEVEL) as HintLevel });
  if (intent === 'tentativa') {
    const next = { ...state, attempts: state.attempts + 1 };
    return { state: next, decision: answerAt(next) };
  }
  if (intent !== 'mais_ajuda') return { state, decision: answerAt(state) };
  if (state.attempts < ATTEMPTS_TO_CLIMB) return { state, decision: { kind: 'need_attempt' } };
  const next: HintState = { level: Math.min(state.level + 1, HINT_MAX_LEVEL) as HintLevel, attempts: 0 };
  return { state: next, decision: next.level >= HINT_MAX_LEVEL ? { kind: 'handoff' } : answerAt(next) };
}

/** Começar outra etapa é um problema novo: a Escada volta ao degrau 0. */
export const resetHints = (): HintState => ({ level: 0, attempts: 0 });
