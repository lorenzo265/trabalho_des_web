import { screen } from '@testing-library/react';
import { vi } from 'vitest';
import { fakeUser, renderWithProviders, stubApi } from '../test/utils';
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

  it('com IA real, nomeia o provedor deste servidor e lista o que vai, pela mesma fonte do aviso do Tutor', async () => {
    user = null;
    stubApi({ 'GET /api/config': { appName: 'EduMind', aiMode: 'anthropic', aiProvider: 'Anthropic (Claude)', googleEnabled: false, scraperSource: 'mock' } });
    renderWithProviders(<PrivacyPage />);
    expect(await screen.findByText(/Neste servidor, o Tutor usa Anthropic \(Claude\)/)).toBeInTheDocument();
    expect(screen.getByText(/a média atual e quanto falta para a meta/)).toBeInTheDocument();
    expect(screen.getByText(/desligar o envio dos trechos dos materiais/)).toBeInTheDocument();
  });

  it('no modo de demonstração, diz que nada sai do servidor', async () => {
    user = null;
    stubApi({ 'GET /api/config': { appName: 'EduMind', aiMode: 'demo', aiProvider: 'demonstração', googleEnabled: false, scraperSource: 'mock' } });
    renderWithProviders(<PrivacyPage />);
    expect(await screen.findByText(/Neste servidor, o Tutor está no modo de demonstração/)).toBeInTheDocument();
  });
});

