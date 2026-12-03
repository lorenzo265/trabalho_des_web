import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import type { PwaState } from '../lib/pwa';
import { PwaStatus } from './PwaStatus';

let state: PwaState;
const applyUpdate = vi.fn();
vi.mock('../lib/pwa', () => ({ usePwa: () => state, applyUpdate: () => applyUpdate() }));

const base: PwaState = { online: true, canInstall: false, installed: false, ios: false, updateReady: false };

describe('PwaStatus', () => {
  beforeEach(() => applyUpdate.mockClear());

  it('online e sem versão nova: não mostra nada', () => {
    state = { ...base };
    const { container } = render(<PwaStatus />);
    expect(container).toBeEmptyDOMElement();
  });

  it('sem conexão: avisa que os dados são os guardados', () => {
    state = { ...base, online: false };
    render(<PwaStatus />);
    expect(screen.getByRole('status')).toHaveTextContent(/Sem conexão.*dados guardados/);
  });

  it('versão nova: botão Atualizar troca a versão', async () => {
    state = { ...base, updateReady: true };
    render(<PwaStatus />);
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    expect(applyUpdate).toHaveBeenCalledOnce();
  });
});
