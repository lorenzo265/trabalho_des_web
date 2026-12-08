import { LIMITS, profilePatchSchema, studySessionInputSchema } from '@edumind/contracts';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { fakeSubject, fakeUser, fakeWeekStats, renderWithProviders, stubApi } from '../test/utils';
import { ProgressPage } from './Progress';

vi.mock('../app/auth', () => ({ useUser: () => fakeUser() }));

// Evidência (não entra no patch): limites do front x contrato.
describe('limites: Progresso x packages/contracts', () => {
  beforeEach(() => localStorage.clear());

  it('cronômetro esquecido por 13 h manda minutos que o contrato recusa', async () => {
    localStorage.setItem('edumind_timer', JSON.stringify({ subjectId: 1, startedAt: new Date(Date.now() - 13 * 3600_000).toISOString() }));
    const api = stubApi({
      'GET /api/subjects': { items: [fakeSubject({ id: 1 })] },
      'GET /api/stats/week': fakeWeekStats(),
      'POST /api/study-sessions': new Response(JSON.stringify({ error: { code: 'validation', message: 'Dados inválidos.' } }), { status: 400 }),
    });
    renderWithProviders(<ProgressPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Parar e salvar/ }));
    await waitFor(() => expect(api.called('POST /api/study-sessions')).toHaveLength(1));
    const body = api.called('POST /api/study-sessions')[0]!.body;
    console.log('minutos enviados =', body.minutes, '| LIMITS.studyMinutesMax =', LIMITS.studyMinutesMax, '| contrato aceita?', studySessionInputSchema.safeParse(body).success);
    expect(body.minutes).toBe(780);
    expect(studySessionInputSchema.safeParse(body).success).toBe(false);
  });

  it('meta semanal: o front recusa 120 h, o contrato aceita (até 168 h)', async () => {
    stubApi({ 'GET /api/subjects': { items: [] }, 'GET /api/stats/week': fakeWeekStats() });
    renderWithProviders(<ProgressPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Editar meta semanal' }));
    const input = screen.getByLabelText('Horas por semana');
    await userEvent.clear(input);
    await userEvent.type(input, '120');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informe entre 0,5 e 100 horas por semana.')).toBeInTheDocument();
    console.log('contrato aceita 120 h?', profilePatchSchema.safeParse({ weeklyGoalMinutes: 120 * 60 }).success);
    expect(profilePatchSchema.safeParse({ weeklyGoalMinutes: 120 * 60 }).success).toBe(true);
  });
});
