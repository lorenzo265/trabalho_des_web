import { screen } from '@testing-library/react';
import { vi } from 'vitest';
import { fakeUser, renderWithProviders } from '../test/utils';
import { PrivacyPage } from './Privacy';

let user: ReturnType<typeof fakeUser> | null = null;
vi.mock('../app/auth', () => ({ useAuth: () => ({ user }) }));

describe('PrivacyPage', () => {
  it('é pública e diz o que guarda, os prazos, para onde vai e os direitos', () => {
    user = null;
    renderWithProviders(<PrivacyPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Aviso de privacidade' })).toBeInTheDocument();
    for (const h of ['O que guardamos', 'Por quanto tempo', 'Para onde os dados vão', 'Seus direitos e como exercê-los']) {
      expect(screen.getByRole('heading', { name: h })).toBeInTheDocument();
    }
    expect(screen.getByRole('cell', { name: '90 dias' })).toBeInTheDocument();
    expect(screen.getAllByRole('cell', { name: '180 dias' })).toHaveLength(1);
    expect(screen.getByText(/Anthropic.*OpenRouter/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Voltar ao cadastro/ })).toHaveAttribute('href', '/cadastro');
  });

  it('logado, o link volta ao perfil', () => {
    user = fakeUser();
    renderWithProviders(<PrivacyPage />);
    expect(screen.getByRole('link', { name: /Voltar ao perfil/ })).toHaveAttribute('href', '/perfil');
  });
});
