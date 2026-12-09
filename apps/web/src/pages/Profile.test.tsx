import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { formatHours } from '../lib/dates';
import { fakeAccess, fakeDevice, fakeUser, jsonError, renderWithProviders, stubApi } from '../test/utils';
import { ProfilePage } from './Profile';

let currentUser = fakeUser();
const logout = vi.fn(async () => undefined);
vi.mock('../app/auth', () => ({ useUser: () => currentUser, useAuth: () => ({ logout }) }));

function routes(extra: Record<string, unknown> = {}) {
  return {
    'GET /api/me/sessions': { items: [fakeDevice({ id: 1, current: true }), fakeDevice({ id: 2, device: 'Safari · iPhone', current: false, ip: null })] },
    'GET /api/me/access-log': { items: [fakeAccess({ id: 1 }), fakeAccess({ id: 2, device: 'Safari · iPhone', logoutAt: '2026-11-06T13:00:00.000Z', logoutReason: 'manual' })], total: 2 },
    ...extra,
  };
}

describe('ProfilePage', () => {
  beforeEach(() => {
    currentUser = fakeUser();
    logout.mockClear();
  });

  it('mostra os dados da conta e esconde a área do administrador de quem não é admin', async () => {
    stubApi(routes());
    renderWithProviders(<ProfilePage />);
    expect(await screen.findByRole('heading', { name: 'Gustavo Peixoto' })).toBeInTheDocument();
    expect(screen.getByText('aluno@edumind.local')).toBeInTheDocument();
    expect(screen.getByText('Ensino superior')).toBeInTheDocument();
    expect(screen.getByText(`Meta: ${formatHours(600)}/semana`)).toBeInTheDocument();
    expect(screen.queryByText('Área do administrador')).not.toBeInTheDocument();
    expect(screen.queryByText('Administrador')).not.toBeInTheDocument();
  });

  it('a seção de privacidade do Tutor tem o interruptor dos trechos dos materiais', async () => {
    const api = stubApi(routes({ 'PATCH /api/me': () => ({ user: fakeUser({ aiShareMaterials: false }) }) }));
    renderWithProviders(<ProfilePage />);
    const section = within(await screen.findByRole('region', { name: 'Privacidade do Tutor' }));
    await userEvent.click(section.getByRole('checkbox', { name: /trechos dos meus materiais/i }));
    await waitFor(() => expect(api.called('PATCH /api/me')).toHaveLength(1));
    expect(api.called('PATCH /api/me')[0]!.body).toEqual({ aiShareMaterials: false });
  });

  it('administrador vê o selo e o atalho para a área admin', async () => {
    currentUser = fakeUser({ role: 'admin' });
    stubApi(routes());
    renderWithProviders(<ProfilePage />);
    expect(await screen.findByText('Administrador')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Área do administrador/ })).toHaveAttribute('href', '/admin');
  });

  it('lista os dispositivos: o atual não pode ser desconectado, os outros podem', async () => {
    stubApi(routes());
    renderWithProviders(<ProfilePage />);
    const devices = within(await screen.findByRole('region', { name: 'Dispositivos conectados' }));
    const items = await devices.findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Chrome · Windows');
    expect(items[0]).toHaveTextContent('Este dispositivo');
    expect(within(items[0]!).queryByRole('button', { name: 'Desconectar' })).not.toBeInTheDocument();
    expect(items[1]).toHaveTextContent('Safari · iPhone');
    expect(within(items[1]!).getByRole('button', { name: 'Desconectar' })).toBeInTheDocument();
  });

  it('desconectar pede confirmação; cancelar não faz nada, confirmar encerra a sessão', async () => {
    const api = stubApi(routes({ 'DELETE /api/me/sessions/2': null }));
    renderWithProviders(<ProfilePage />);
    const disconnect = await screen.findByRole('button', { name: 'Desconectar' });

    await userEvent.click(disconnect);
    expect(screen.getByRole('dialog')).toHaveTextContent('O acesso em "Safari · iPhone" será encerrado');
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(api.called('DELETE /api/me/sessions/2')).toHaveLength(0);

    await userEvent.click(disconnect);
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desconectar' }));
    await waitFor(() => expect(api.called('DELETE /api/me/sessions/2')).toHaveLength(1));
    expect(await screen.findByText('Dispositivo desconectado.')).toBeInTheDocument();
  });

  it('mostra o histórico de acessos (log do aluno)', async () => {
    stubApi(routes());
    renderWithProviders(<ProfilePage />);
    const section = within(await screen.findByRole('region', { name: 'Meus acessos' }));
    expect((await section.findAllByRole('row')).length).toBeGreaterThanOrEqual(3); // cabeçalho + 2 acessos
    expect(section.getAllByText(/Chrome · Windows/).length).toBeGreaterThan(0);
  });

  it('sem acessos registrados, avisa', async () => {
    stubApi(routes({ 'GET /api/me/access-log': { items: [], total: 0 } }));
    renderWithProviders(<ProfilePage />);
    expect(await screen.findByText('Nenhum acesso registrado')).toBeInTheDocument();
  });

  it('editar perfil: valida o nome e envia nome e nível', async () => {
    const api = stubApi(routes({ 'PATCH /api/me': (c: { body: Record<string, unknown> }) => ({ user: fakeUser(c.body) }) }));
    renderWithProviders(<ProfilePage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Editar' }));

    const name = screen.getByLabelText('Nome');
    await userEvent.clear(name);
    await userEvent.type(name, 'A');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informe seu nome.')).toBeInTheDocument();
    expect(api.called('PATCH /api/me')).toHaveLength(0);

    await userEvent.clear(name);
    await userEvent.type(name, '  Gustavo P.  ');
    await userEvent.selectOptions(screen.getByLabelText('Nível de estudo'), 'concurso');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.called('PATCH /api/me')).toHaveLength(1));
    expect(api.called('PATCH /api/me')[0]!.body).toEqual({ name: 'Gustavo P.', level: 'concurso' });
    expect(await screen.findByText('Perfil atualizado.')).toBeInTheDocument();
  });

  it('sair da conta chama o logout', async () => {
    stubApi(routes());
    renderWithProviders(<ProfilePage />);
    await userEvent.click(await screen.findByRole('button', { name: /Sair da conta/ }));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  });

  describe('Seus dados', () => {
    it('"Baixar meus dados" é um download de /api/me/export e o aviso de privacidade está à mão', async () => {
      stubApi(routes());
      renderWithProviders(<ProfilePage />);
      const section = within(await screen.findByRole('region', { name: 'Seus dados' }));
      const download = section.getByRole('link', { name: /Baixar meus dados/ });
      expect(download).toHaveAttribute('href', '/api/me/export');
      expect(download).toHaveAttribute('download');
      expect(section.getByRole('link', { name: 'aviso de privacidade' })).toHaveAttribute('href', '/privacidade');
    });

    it('apagar a conta: o botão só habilita com a senha digitada, cancelar não apaga, confirmar apaga e sai', async () => {
      localStorage.setItem('edumind_timer_1', '{"subjectId":1,"startedAt":"2026-11-06T10:00:00.000Z"}');
      const api = stubApi(routes({ 'DELETE /api/me': null }));
      renderWithProviders(<ProfilePage />);
      await userEvent.click(await screen.findByRole('button', { name: /Apagar minha conta/ }));
      let dialog = screen.getByRole('dialog');
      expect(dialog).toHaveTextContent('Não dá para desfazer');
      expect(within(dialog).getByRole('button', { name: 'Apagar minha conta' })).toBeDisabled();
      await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
      expect(api.called('DELETE /api/me')).toHaveLength(0);

      await userEvent.click(screen.getByRole('button', { name: /Apagar minha conta/ }));
      dialog = screen.getByRole('dialog');
      const password = within(dialog).getByLabelText('Senha');
      expect(password).toHaveAttribute('type', 'password');
      await userEvent.type(password, 'minha-senha-1');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Apagar minha conta' }));
      await waitFor(() => expect(api.called('DELETE /api/me')).toHaveLength(1));
      expect(api.called('DELETE /api/me')[0]!.body).toEqual({ password: 'minha-senha-1' });
      await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
      expect(localStorage.getItem('edumind_timer_1')).toBeNull(); // o cronômetro dela não fica no aparelho
    });

    it('senha errada: avisa no próprio diálogo e deixa tentar de novo, sem sair da conta', async () => {
      let attempts = 0;
      const api = stubApi(
        routes({
          'DELETE /api/me': () => (++attempts === 1 ? jsonError(403, 'wrong_confirmation', 'Senha incorreta.') : null),
        }),
      );
      renderWithProviders(<ProfilePage />);
      await userEvent.click(await screen.findByRole('button', { name: /Apagar minha conta/ }));
      await userEvent.type(within(screen.getByRole('dialog')).getByLabelText('Senha'), 'errada-123');
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Apagar minha conta' }));

      await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('Senha incorreta. Tente de novo.'));
      expect(logout).not.toHaveBeenCalled();
      await userEvent.type(within(screen.getByRole('dialog')).getByLabelText('Senha'), 'certa-1234');
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Apagar minha conta' }));
      await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
      expect(api.called('DELETE /api/me').map((c) => c.body)).toEqual([{ password: 'errada-123' }, { password: 'certa-1234' }]);
    });

    it('conta só do Google confirma digitando o próprio e-mail', async () => {
      currentUser = fakeUser({ hasPassword: false, google: true });
      const api = stubApi(routes({ 'DELETE /api/me': null }));
      renderWithProviders(<ProfilePage />);
      await userEvent.click(await screen.findByRole('button', { name: /Apagar minha conta/ }));
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveTextContent('Digite o seu e-mail (aluno@edumind.local)');
      expect(within(dialog).queryByLabelText('Senha')).not.toBeInTheDocument();
      await userEvent.type(within(dialog).getByLabelText('Seu e-mail'), 'aluno@edumind.local');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Apagar minha conta' }));
      await waitFor(() => expect(api.called('DELETE /api/me')).toHaveLength(1));
      expect(api.called('DELETE /api/me')[0]!.body).toEqual({ email: 'aluno@edumind.local' });
    });

    it('outro erro (ex.: último administrador) vira aviso e a conta continua aberta', async () => {
      stubApi(routes({ 'DELETE /api/me': () => jsonError(409, 'last_admin', 'Você é o último administrador ativo.') }));
      renderWithProviders(<ProfilePage />);
      await userEvent.click(await screen.findByRole('button', { name: /Apagar minha conta/ }));
      await userEvent.type(within(screen.getByRole('dialog')).getByLabelText('Senha'), 'senha-123');
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Apagar minha conta' }));
      expect(await screen.findByText('Você é o último administrador ativo.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(logout).not.toHaveBeenCalled();
    });
  });
});
