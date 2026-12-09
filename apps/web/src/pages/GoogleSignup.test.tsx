import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { jsonError, renderWithProviders, stubApi } from '../test/utils';
import { GoogleSignupPage } from './GoogleSignup';

const completeGoogleSignup = vi.fn();
vi.mock('../app/auth', () => ({ useAuth: () => ({ completeGoogleSignup, user: null, loading: false }) }));

const PENDING = { email: 'ana@gmail.com', name: 'Ana Google' };
const mount = () => renderWithProviders(<GoogleSignupPage />, { path: '/cadastro/google', route: '/cadastro/google' });

describe('GoogleSignupPage (aviso antes de criar a conta Google)', () => {
  beforeEach(() => completeGoogleSignup.mockReset());

  it('mostra de quem é a conta, só cria depois da caixa marcada e volta para a tela pedida', async () => {
    stubApi({ 'GET /api/auth/google/cadastro': PENDING });
    completeGoogleSignup.mockResolvedValue('/calendario');
    mount();
    expect(await screen.findByText('ana@gmail.com')).toBeInTheDocument();
    expect(screen.getByText(/Nada foi criado ainda/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('Para criar a conta, marque que leu o aviso de privacidade.')).toBeInTheDocument();
    expect(completeGoogleSignup).not.toHaveBeenCalled();

    await userEvent.click(screen.getByLabelText(/Li o aviso de privacidade/));
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    await waitFor(() => expect(completeGoogleSignup).toHaveBeenCalledTimes(1));
  });

  it('cancelar apaga a tentativa no servidor', async () => {
    const api = stubApi({ 'GET /api/auth/google/cadastro': PENDING, 'DELETE /api/auth/google/cadastro': null });
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(api.called('DELETE /api/auth/google/cadastro')).toHaveLength(1));
  });

  it('tentativa vencida (410) explica e leva de volta ao login', async () => {
    stubApi({ 'GET /api/auth/google/cadastro': () => jsonError(410, 'signup_expired', 'A tentativa de criar a conta expirou.') });
    mount();
    expect(await screen.findByText('A tentativa expirou.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar ao login' })).toHaveAttribute('href', '/login');
  });
});
