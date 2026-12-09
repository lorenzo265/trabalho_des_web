import { screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { fakeUser, renderWithProviders, stubApi } from '../test/utils';
import { GoogleCard } from './GoogleCard';

let currentUser = fakeUser();
vi.mock('../app/auth', () => ({ useUser: () => currentUser }));

const config = (googleEnabled: boolean) => ({ 'GET /api/config': { appName: 'EduMind', aiMode: 'demo', aiProvider: 'demonstração', googleEnabled, scraperSource: 'mock' } });

describe('GoogleCard (Perfil → Conta Google)', () => {
  beforeEach(() => {
    currentUser = fakeUser();
  });

  it('oferece conectar quando o Google está ligado no servidor', async () => {
    stubApi(config(true));
    renderWithProviders(<GoogleCard />);
    const link = await screen.findByRole('link', { name: 'Conectar Google' });
    expect(link).toHaveAttribute('href', '/api/auth/google?conectar=1');
    expect(screen.getByRole('heading', { name: 'Conta Google' })).toBeInTheDocument();
  });

  it('some quando o Google está desligado e a conta não tem Google', async () => {
    const api = stubApi(config(false));
    renderWithProviders(<GoogleCard />);
    await waitFor(() => expect(api.called('GET /api/config')).toHaveLength(1));
    expect(screen.queryByRole('heading', { name: 'Conta Google' })).not.toBeInTheDocument();
  });

  it('conta conectada: com senha e só pelo Google', async () => {
    currentUser = fakeUser({ google: true, hasPassword: true });
    stubApi(config(false));
    const { unmount } = renderWithProviders(<GoogleCard />);
    expect(screen.getByText(/Conectada: você entra com e-mail e senha ou pelo botão do Google/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Conectar Google' })).not.toBeInTheDocument();
    unmount();
    currentUser = fakeUser({ google: true, hasPassword: false });
    renderWithProviders(<GoogleCard />);
    expect(screen.getByText(/criada pelo Google e entra pelo botão do Google/)).toBeInTheDocument();
  });

  it('mostra o resultado da volta do Google e limpa o endereço', async () => {
    stubApi(config(true));
    renderWithProviders(<GoogleCard />, { route: '/perfil?google=conectado', path: '/perfil' });
    expect(await screen.findByText('Conta Google conectada. Agora você também entra pelo Google.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/perfil$/));
  });

  it('erro ao conectar aparece como aviso', async () => {
    stubApi(config(true));
    renderWithProviders(<GoogleCard />, { route: '/perfil?google=google_em_uso', path: '/perfil' });
    expect(await screen.findByText('Esta conta Google já está ligada a outro usuário do EduMind.')).toBeInTheDocument();
  });
});
