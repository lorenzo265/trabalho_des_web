import type { Assignment } from '@edumind/contracts';
import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { AssignmentRow } from './items';

const a = (over: Partial<Assignment> = {}): Assignment => ({
  id: 1, subjectId: 1, subjectName: 'Banco de Dados', subjectColor: '#2563EB', title: 'Lista de SQL',
  description: null, dueDate: '2026-11-04', status: 'pendente', grade: null, weight: 1, deliveredOutsideAt: null, leftLexAt: null, ...over,
});

describe('AssignmentRow: texto do prazo', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-06T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  const row = (over: Partial<Assignment>) => {
    render(<ul><AssignmentRow assignment={a(over)} /></ul>);
    return screen.getByRole('listitem');
  };

  it('pendente usa o texto de prazo do contrato ("venceu há 2 dias") e marca em atraso', () => {
    const li = row({});
    expect(li).toHaveTextContent('04/11 · venceu há 2 dias');
    expect(li).toHaveTextContent('Em atraso');
  });

  it('entregue por fora do LEX: rótulo próprio e sem atraso', () => {
    const li = row({ deliveredOutsideAt: '2026-11-05T12:00:00.000Z' });
    expect(li).toHaveTextContent('Entregue fora do LEX');
    expect(li).not.toHaveTextContent('Em atraso');
  });

  it('saiu do LEX: título riscado, selo "Saiu do LEX" e nenhuma cobrança de prazo', () => {
    const li = row({ leftLexAt: '2026-11-05T12:00:00.000Z' });
    expect(li).toHaveTextContent('Saiu do LEX');
    expect(li).not.toHaveTextContent('Em atraso');
    expect(screen.getByText('Lista de SQL')).toHaveStyle({ textDecoration: 'line-through' });
  });

  it('pendente que vence amanhã: "amanhã", sem atraso', () => {
    const li = row({ dueDate: '2026-11-07' });
    expect(li).toHaveTextContent('07/11 · amanhã');
    expect(li).not.toHaveTextContent('Em atraso');
  });

  it('o selo usa as palavras do aluno: "A fazer", "Aguardando nota" e "Corrigido" (o valor guardado segue sendo do LEX)', () => {
    expect(row({ dueDate: '2026-11-07' })).toHaveTextContent('A fazer');
    for (const [status, label] of [['entregue', 'Aguardando nota'], ['corrigido', 'Corrigido']] as const) {
      const { unmount } = render(<ul><AssignmentRow assignment={a({ status, grade: status === 'corrigido' ? 8 : null })} /></ul>);
      const li = screen.getAllByRole('listitem').at(-1)!;
      expect(li).toHaveTextContent(label);
      expect(li).not.toHaveTextContent('Pendente');
      unmount();
    }
  });

  it('entregue ou corrigido não é prazo: usa "há 2 dias" e nunca "Em atraso"', () => {
    for (const status of ['entregue', 'corrigido'] as const) {
      const { unmount } = render(<ul><AssignmentRow assignment={a({ status, grade: status === 'corrigido' ? 8 : null })} /></ul>);
      const li = screen.getByRole('listitem');
      expect(li).toHaveTextContent('04/11 · há 2 dias');
      expect(li).not.toHaveTextContent('venceu');
      expect(li).not.toHaveTextContent('Em atraso');
      unmount();
    }
  });
});
