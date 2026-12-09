import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { renderWithProviders, stubApi } from '../test/utils';
import { RegisterPage } from './Register';

const register = vi.fn();
vi.mock('../app/auth', () => ({ useAuth: () => ({ register, user: null, loading: false }) }));

async function fill() {
  await userEvent.type(screen.getByLabelText('Nome'), 'Ana Paula');
  await userEvent.type(screen.getByLabelText('E-mail'), '  Ana@Exemplo.com ');
  await userEvent.type(screen.getByLabelText('Senha'), 'senha-forte-1');
}

describe('RegisterPage', () => {
  beforeEach(() => {
    register.mockReset();
    stubApi({ 'GET /api/config': { appName: 'EduMind', aiMode: 'demo', googleEnabled: false, scraperSource: 'mock' } });
  });

  it('a caixa "Li o aviso de privacidade" é obrigatória: sem ela nada é enviado e a mensagem aparece', async () => {
    renderWithProviders(<RegisterPage />);
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('Para criar a conta, marque que leu o aviso de privacidade.')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('o aviso abre em outra aba e, marcada a caixa, o cadastro vai com acceptPrivacy', async () => {
    register.mockResolvedValue(undefined);
    renderWithProviders(<RegisterPage />);
    const link = screen.getByRole('link', { name: 'aviso de privacidade' });
    expect(link).toHaveAttribute('href', '/privacidade');
    expect(link).toHaveAttribute('target', '_blank');

    await fill();
    await userEvent.click(screen.getByLabelText(/Li o aviso de privacidade/));
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    await waitFor(() =>
      expect(register).toHaveBeenCalledWith({ name: 'Ana Paula', email: 'ana@exemplo.com', password: 'senha-forte-1', acceptPrivacy: true }),
    );
  });
});
