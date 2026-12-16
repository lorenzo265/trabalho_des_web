import type { Assignment } from '@edumind/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { AssignmentRow } from './items';

const a = (over: Partial<Assignment> = {}): Assignment => ({
  id: 1, subjectId: 1, subjectName: 'Banco de Dados', subjectColor: '#2563EB', title: 'Lista de SQL',
  description: null, dueDate: '2026-11-04', status: 'pendente', grade: null, weight: 1, deliveredOutsideAt: null, leftLexAt: null, kind: null, kindInformed: false, ...over,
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

  it('mostra o tipo da atividade (prova, trabalho, exercício) ao lado do prazo; sem tipo, sem selo', () => {
    expect(row({ kind: 'prova' })).toHaveTextContent('Prova');
    cleanup();
    expect(row({ kind: 'exercicio' })).toHaveTextContent('Exercício');
    cleanup();
    const li = row({ kind: null });
    expect(li).not.toHaveTextContent(/Prova|Trabalho|Exercício/);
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

describe('AssignmentRow: "Entreguei fora do LEX"', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-06T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  const show = (over: Partial<Assignment>, onDeliveredOutside = vi.fn()) => {
    render(<ul><AssignmentRow assignment={a(over)} onDeliveredOutside={onDeliveredOutside} /></ul>);
    return onDeliveredOutside;
  };

  it('trabalho a fazer: o botão marca (delivered true)', async () => {
    vi.useRealTimers(); // userEvent usa timers
    const on = show({ dueDate: '2026-11-20' });
    await userEvent.click(screen.getByRole('button', { name: 'Entreguei fora do LEX' }));
    expect(on).toHaveBeenCalledWith(true);
  });

  it('já anotado: o botão desfaz (delivered false)', async () => {
    vi.useRealTimers();
    const on = show({ deliveredOutsideAt: '2026-11-05T12:00:00.000Z' });
    await userEvent.click(screen.getByRole('button', { name: /Desfazer/ }));
    expect(on).toHaveBeenCalledWith(false);
  });

  it('sem botão para o que o LEX já mostra como entregue ou corrigido, para o que saiu do LEX e quando ninguém escuta', () => {
    for (const over of [{ status: 'entregue' as const }, { status: 'corrigido' as const, grade: 8 }, { leftLexAt: '2026-11-05T12:00:00.000Z' }]) {
      const { unmount } = render(<ul><AssignmentRow assignment={a(over)} onDeliveredOutside={vi.fn()} /></ul>);
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      unmount();
    }
    render(<ul><AssignmentRow assignment={a({})} /></ul>);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
