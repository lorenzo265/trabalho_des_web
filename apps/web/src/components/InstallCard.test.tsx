import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import type { PwaState } from '../lib/pwa';
import { renderWithProviders } from '../test/utils';
import { InstallCard } from './InstallCard';

let state: PwaState;
const promptInstall = vi.fn(async () => true);
vi.mock('../lib/pwa', () => ({ usePwa: () => state, promptInstall: () => promptInstall() }));

const base: PwaState = { online: true, canInstall: false, installed: false, ios: false, updateReady: false };

describe('InstallCard', () => {
  beforeEach(() => {
    state = { ...base };
    promptInstall.mockClear();
  });

  it('com o pedido do navegador, mostra o botão e instala', async () => {
    state = { ...base, canInstall: true };
    renderWithProviders(<InstallCard />);
    await userEvent.click(screen.getByRole('button', { name: /Instalar app/ }));
    expect(promptInstall).toHaveBeenCalledOnce();
    expect(await screen.findByText(/EduMind instalado/)).toBeInTheDocument();
  });

  it('no iPhone explica o caminho pelo Compartilhar', () => {
    state = { ...base, ios: true };
    renderWithProviders(<InstallCard />);
    expect(screen.getByText('Adicionar à Tela de Início')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Instalar app/ })).not.toBeInTheDocument();
  });

  it('sem pedido do navegador, aponta para o menu', () => {
    renderWithProviders(<InstallCard />);
    expect(screen.getByText('Instalar app')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('já instalado: só confirma', () => {
    state = { ...base, installed: true, canInstall: true };
    renderWithProviders(<InstallCard />);
    expect(screen.getByText(/está instalado neste aparelho/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
