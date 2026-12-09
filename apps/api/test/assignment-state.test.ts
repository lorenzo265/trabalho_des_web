import { describe, expect, it } from 'vitest';
import {
  LEFT_LEX_RETENTION_DAYS,
  assignmentState,
  countsAsRemaining,
  isActionable,
  isDelivered,
  isInLex,
  isRecentlyLeftLex,
  isStale,
  isToDo,
  openDeadlines,
  type AssignmentFacts,
} from '@edumind/contracts';

/** Regras do estado de um trabalho (packages/contracts/src/assignmentState.ts): as mesmas no front e na API. */
const TODAY = '2026-11-20';
const LEFT = '2026-11-10T12:00:00.000Z';
const OUTSIDE = '2026-11-12T12:00:00.000Z';

const facts = (over: Partial<AssignmentFacts> = {}): AssignmentFacts => ({
  status: 'pendente', grade: null, dueDate: '2026-11-25', deliveredOutsideAt: null, leftLexAt: null, ...over,
});

describe('isInLex', () => {
  it('é verdade enquanto não houver saída do LEX', () => {
    expect(isInLex(facts())).toBe(true);
    expect(isInLex(facts({ leftLexAt: LEFT }))).toBe(false);
  });
});

describe('isRecentlyLeftLex', () => {
  it('só o que saiu do LEX há menos de 30 dias (a data da marca é UTC)', () => {
    expect(isRecentlyLeftLex(facts(), TODAY)).toBe(false); // ainda está no LEX
    expect(isRecentlyLeftLex(facts({ leftLexAt: LEFT }), TODAY)).toBe(true);
    expect(isRecentlyLeftLex(facts({ leftLexAt: '2026-10-22T08:00:00.000Z' }), TODAY)).toBe(true); // 29 dias
    expect(isRecentlyLeftLex(facts({ leftLexAt: '2026-10-21T08:00:00.000Z' }), TODAY)).toBe(false); // 30 dias
    expect(LEFT_LEX_RETENTION_DAYS).toBe(30);
  });
});

describe('isDelivered', () => {
  it('pendente sem anotação não foi entregue', () => expect(isDelivered(facts())).toBe(false));
  it('entregue e corrigido já foram entregues ao LEX', () => {
    expect(isDelivered(facts({ status: 'entregue' }))).toBe(true);
    expect(isDelivered(facts({ status: 'corrigido', grade: 8 }))).toBe(true);
  });
  it('pendente no LEX mas entregue por fora conta como entregue', () => {
    expect(isDelivered(facts({ deliveredOutsideAt: OUTSIDE }))).toBe(true);
  });
});

describe('isToDo', () => {
  it('pendente no LEX, sem entrega por fora', () => expect(isToDo(facts())).toBe(true));
  it('não é a fazer: entregue, corrigido, entregue por fora, saiu do LEX', () => {
    expect(isToDo(facts({ status: 'entregue' }))).toBe(false);
    expect(isToDo(facts({ status: 'corrigido', grade: 0 }))).toBe(false);
    expect(isToDo(facts({ deliveredOutsideAt: OUTSIDE }))).toBe(false);
    expect(isToDo(facts({ leftLexAt: LEFT }))).toBe(false);
  });
  it('vencido há meses continua a fazer (só deixa de ser acionável)', () => {
    expect(isToDo(facts({ dueDate: '2026-01-01' }))).toBe(true);
  });
});

describe('isStale (antigo)', () => {
  it('vencido há exatamente 7 dias ainda não é antigo; há 8 é', () => {
    expect(isStale(facts({ dueDate: '2026-11-13' }), TODAY)).toBe(false);
    expect(isStale(facts({ dueDate: '2026-11-12' }), TODAY)).toBe(true);
  });
  it('hoje, amanhã e futuro não são antigos', () => {
    expect(isStale(facts({ dueDate: TODAY }), TODAY)).toBe(false);
    expect(isStale(facts({ dueDate: '2027-01-01' }), TODAY)).toBe(false);
  });
  it('só o que é a fazer pode ser antigo', () => {
    const old = { dueDate: '2026-01-01' };
    expect(isStale(facts({ ...old, status: 'entregue' }), TODAY)).toBe(false);
    expect(isStale(facts({ ...old, status: 'corrigido', grade: 0 }), TODAY)).toBe(false);
    expect(isStale(facts({ ...old, deliveredOutsideAt: OUTSIDE }), TODAY)).toBe(false);
    expect(isStale(facts({ ...old, leftLexAt: LEFT }), TODAY)).toBe(false);
  });
  it('usa a janela de 7 dias do contrato de prazos', () => {
    expect(isStale(facts({ dueDate: '2026-03-01' }), '2026-03-09')).toBe(true); // virada de mês: 8 dias
    expect(isStale(facts({ dueDate: '2026-02-28' }), '2026-03-07')).toBe(false); // 7 dias
  });
});

describe('isActionable', () => {
  it('a fazer e não antigo', () => {
    expect(isActionable(facts(), TODAY)).toBe(true);
    expect(isActionable(facts({ dueDate: '2026-11-13' }), TODAY)).toBe(true);
    expect(isActionable(facts({ dueDate: '2026-11-12' }), TODAY)).toBe(false);
  });
  it('entregue, entregue por fora e fora do LEX nunca são acionáveis', () => {
    expect(isActionable(facts({ status: 'entregue' }), TODAY)).toBe(false);
    expect(isActionable(facts({ deliveredOutsideAt: OUTSIDE }), TODAY)).toBe(false);
    expect(isActionable(facts({ leftLexAt: LEFT }), TODAY)).toBe(false);
  });
});

describe('openDeadlines', () => {
  const a = (id: number, over: Partial<AssignmentFacts>) => ({ id, ...facts(over) });

  it('só os acionáveis, do prazo mais próximo ao mais distante', () => {
    const list = openDeadlines(
      [
        a(1, { dueDate: '2026-12-20' }),
        a(2, { dueDate: '2026-09-01' }),
        a(3, { dueDate: '2026-11-21' }),
        a(4, { dueDate: '2026-11-13' }),
        a(5, { dueDate: '2026-11-12' }),
        a(6, { dueDate: '2026-11-21', status: 'entregue' }),
        a(7, { dueDate: '2026-11-22', deliveredOutsideAt: OUTSIDE }),
        a(8, { dueDate: '2026-11-22', leftLexAt: LEFT }),
      ],
      TODAY,
    );
    expect(list.map((x) => x.id)).toEqual([4, 3, 1]);
  });

  it('empate de prazo mantém a ordem de entrada e não altera a lista original', () => {
    const input = [a(2, { dueDate: '2026-11-22' }), a(1, { dueDate: '2026-11-22' })];
    expect(openDeadlines(input, TODAY).map((x) => x.id)).toEqual([2, 1]);
    expect(input.map((x) => x.id)).toEqual([2, 1]);
  });
});

describe('countsAsRemaining', () => {
  it('no LEX, sem nota e não antigo', () => {
    expect(countsAsRemaining(facts(), TODAY)).toBe(true);
    expect(countsAsRemaining(facts({ status: 'entregue' }), TODAY)).toBe(true); // aguardando nota
    expect(countsAsRemaining(facts({ deliveredOutsideAt: OUTSIDE }), TODAY)).toBe(true);
  });
  it('nota zero é nota: não é restante', () => {
    expect(countsAsRemaining(facts({ status: 'corrigido', grade: 0 }), TODAY)).toBe(false);
  });
  it('antigo não é restante (conta zero); saiu do LEX não é restante', () => {
    expect(countsAsRemaining(facts({ dueDate: '2026-11-12' }), TODAY)).toBe(false);
    expect(countsAsRemaining(facts({ dueDate: '2026-11-13' }), TODAY)).toBe(true);
    expect(countsAsRemaining(facts({ leftLexAt: LEFT }), TODAY)).toBe(false);
  });
  it('entregue sem nota vencido há meses continua restante (não é a fazer, então não é antigo)', () => {
    expect(countsAsRemaining(facts({ status: 'entregue', dueDate: '2026-01-01' }), TODAY)).toBe(true);
  });
});

describe('assignmentState', () => {
  it('a fazer', () => expect(assignmentState(facts(), TODAY)).toBe('a_fazer'));
  it('atrasado há até 7 dias ainda é a fazer; depois, antigo', () => {
    expect(assignmentState(facts({ dueDate: '2026-11-13' }), TODAY)).toBe('a_fazer');
    expect(assignmentState(facts({ dueDate: '2026-11-12' }), TODAY)).toBe('antigo');
  });
  it('com nota: corrigido, inclusive nota zero', () => {
    expect(assignmentState(facts({ status: 'corrigido', grade: 8 }), TODAY)).toBe('corrigido');
    expect(assignmentState(facts({ status: 'corrigido', grade: 0 }), TODAY)).toBe('corrigido');
  });
  it('entregue ou corrigido sem nota: aguardando nota', () => {
    expect(assignmentState(facts({ status: 'entregue' }), TODAY)).toBe('aguardando_nota');
    expect(assignmentState(facts({ status: 'corrigido' }), TODAY)).toBe('aguardando_nota');
  });
  it('entregue fora do LEX, mesmo vencido há meses', () => {
    expect(assignmentState(facts({ deliveredOutsideAt: OUTSIDE }), TODAY)).toBe('entregue_fora');
    expect(assignmentState(facts({ deliveredOutsideAt: OUTSIDE, dueDate: '2026-01-01' }), TODAY)).toBe('entregue_fora');
  });
  it('a nota vence a entrega por fora; o status do LEX vence a entrega por fora', () => {
    expect(assignmentState(facts({ status: 'corrigido', grade: 7, deliveredOutsideAt: OUTSIDE }), TODAY)).toBe('corrigido');
    expect(assignmentState(facts({ status: 'entregue', deliveredOutsideAt: OUTSIDE }), TODAY)).toBe('aguardando_nota');
  });
  it('sair do LEX vence tudo', () => {
    expect(assignmentState(facts({ leftLexAt: LEFT }), TODAY)).toBe('saiu_do_lex');
    expect(assignmentState(facts({ leftLexAt: LEFT, status: 'corrigido', grade: 9 }), TODAY)).toBe('saiu_do_lex');
    expect(assignmentState(facts({ leftLexAt: LEFT, deliveredOutsideAt: OUTSIDE, dueDate: '2026-01-01' }), TODAY)).toBe('saiu_do_lex');
  });
});

describe('LEFT_LEX_RETENTION_DAYS', () => {
  it('são 30 dias', () => expect(LEFT_LEX_RETENTION_DAYS).toBe(30));
});
