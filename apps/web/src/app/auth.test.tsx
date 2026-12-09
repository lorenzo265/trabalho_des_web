import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { fakeUser, jsonError, renderWithProviders, stubApi } from '../test/utils';
import { AuthProvider, useAuth } from './auth';

function Probe() {
  const { user, login, logout, completeGoogleSignup } = useAuth();
  return (
    <>
      <output data-testid="who">{user?.email ?? 'ninguém'}</output>
      <button onClick={() => void login({ email: 'aluno@edumind.local', password: 'aluno12345' })}>entrar</button>
      <button onClick={() => void logout()}>sair</button>
      <button onClick={() => void completeGoogleSignup().then((next) => document.title = next)}>criar google</button>
    </>
  );
}

describe('AuthProvider e os dados guardados no aparelho (PWA)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('login e logout apagam os dados guardados; depois de entrar, confirma a sessão para guardá-la', async () => {
    const del = vi.fn(async () => true);
    vi.stubGlobal('caches', { delete: del });
    let signedIn = false;
    const api = stubApi({
      'GET /api/me': () => (signedIn ? { user: fakeUser() } : jsonError(401, 'unauthorized', 'Entre na sua conta.')),
      'POST /api/auth/login': () => ((signedIn = true), { user: fakeUser() }),
      'POST /api/auth/logout': () => ((signedIn = false), null),
    });
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText('ninguém')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'entrar' }));
    expect(await screen.findByText('aluno@edumind.local')).toBeInTheDocument();
    expect(del).toHaveBeenCalledWith('edumind-dados-v1');
    // Depois de entrar, o app confirma a sessão com GET /api/me: é essa resposta que fica guardada para abrir sem conexão.
    await waitFor(() => expect(api.called('GET /api/me')).toHaveLength(2));
    expect(screen.getByTestId('who')).toHaveTextContent('aluno@edumind.local');

    del.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'sair' }));
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('ninguém'));
    expect(del).toHaveBeenCalledWith('edumind-dados-v1');
  });

  it('conta Google nova: manda o aceite do aviso, entra e devolve a tela para onde voltar', async () => {
    let signedIn = false;
    const api = stubApi({
      'GET /api/me': () => (signedIn ? { user: fakeUser() } : jsonError(401, 'unauthorized', 'Entre na sua conta.')),
      'POST /api/auth/google/cadastro': () => ((signedIn = true), { user: fakeUser(), next: '/calendario' }),
    });
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText('ninguém')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'criar google' }));
    expect(await screen.findByText('aluno@edumind.local')).toBeInTheDocument();
    expect(api.called('POST /api/auth/google/cadastro')[0]!.body).toEqual({ acceptPrivacy: true });
    await waitFor(() => expect(document.title).toBe('/calendario'));
  });
});
