import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeUser, renderWithProviders, stubApi } from '../test/utils';
import { AiMaterialsSwitch } from './AiMaterialsSwitch';

let currentUser = fakeUser();
vi.mock('../app/auth', () => ({ useUser: () => currentUser }));

describe('AiMaterialsSwitch', () => {
  beforeEach(() => {
    currentUser = fakeUser();
  });

  it('começa ligado (o padrão) e desligar manda o PATCH /me com aiShareMaterials: false', async () => {
    const api = stubApi({ 'PATCH /api/me': () => ({ user: fakeUser({ aiShareMaterials: false }) }) });
    renderWithProviders(<AiMaterialsSwitch />);
    const box = screen.getByRole('checkbox', { name: /trechos dos meus materiais/i });
    expect(box).toBeChecked();
    await userEvent.click(box);
    await waitFor(() => expect(api.called('PATCH /api/me')).toHaveLength(1));
    expect(api.called('PATCH /api/me')[0]!.body).toEqual({ aiShareMaterials: false });
  });

  it('desligado, ligar manda aiShareMaterials: true', async () => {
    currentUser = fakeUser({ aiShareMaterials: false });
    const api = stubApi({ 'PATCH /api/me': () => ({ user: fakeUser({ aiShareMaterials: true }) }) });
    renderWithProviders(<AiMaterialsSwitch />);
    const box = screen.getByRole('checkbox', { name: /trechos dos meus materiais/i });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    await waitFor(() => expect(api.called('PATCH /api/me')).toHaveLength(1));
    expect(api.called('PATCH /api/me')[0]!.body).toEqual({ aiShareMaterials: true });
  });

  it('falha ao salvar: avisa o aluno', async () => {
    stubApi({ 'PATCH /api/me': () => new Response(JSON.stringify({ error: { code: 'x', message: 'Falhou ao salvar.' } }), { status: 500 }) });
    renderWithProviders(<AiMaterialsSwitch />);
    await userEvent.click(screen.getByRole('checkbox'));
    expect(await screen.findByText('Falhou ao salvar.')).toBeInTheDocument();
  });
});
