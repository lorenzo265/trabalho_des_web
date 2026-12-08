import { describe, expect, it } from 'vitest';
import { planDayLabel, STEPS, stepComplete, tutorLink } from './plan';

describe('plano (ajudantes)', () => {
  it('rótulo do dia: Hoje, Amanhã e dia da semana com data', () => {
    expect(planDayLabel('2026-11-06', '2026-11-06')).toBe('Hoje');
    expect(planDayLabel('2026-11-07', '2026-11-06')).toBe('Amanhã');
    expect(planDayLabel('2026-11-09', '2026-11-06')).toBe('Seg 09/11');
  });

  it('link do tutor leva a disciplina e o pedido codificado; sem pedido, nada', () => {
    expect(tutorLink({ subjectId: 3, tutorPrompt: 'Revisar "A & B"?' })).toBe('/tutor?subject=3&q=Revisar%20%22A%20%26%20B%22%3F');
    expect(tutorLink({ subjectId: 3, tutorPrompt: null })).toBeNull();
  });

  it('etapa completa só com as obrigatórias respondidas (listas opcionais podem ficar vazias)', () => {
    const rotina = STEPS[0]!;
    expect(stepComplete(rotina, { weeklyHours: 8, period: 'noite', focus: 'medio' })).toBe(false);
    expect(stepComplete(rotina, { weeklyHours: 8, days: [], period: 'noite', focus: 'medio' })).toBe(false);
    expect(stepComplete(rotina, { weeklyHours: 8, days: [1], period: 'noite', focus: 'medio' })).toBe(true);
    const habitos = STEPS[1]!;
    expect(stepComplete(habitos, { strategies: [], examPrep: 'vespera', selfCheck: 'familiar' })).toBe(true);
  });

  it('as 13 perguntas cobrem todas as respostas do contrato', () => {
    const keys = STEPS.flatMap((s) => s.questions.map((q) => q.key)).sort();
    expect(keys).toEqual(
      ['anxiety', 'assignmentStart', 'days', 'distraction', 'examPrep', 'focus', 'goal', 'hardSubjects', 'period', 'practice', 'selfCheck', 'strategies', 'weeklyHours'].sort(),
    );
  });
});
