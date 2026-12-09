import { LIMITS, studySessionInputSchema } from '@edumind/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { fakeSubject, fakeUser, fakeWeekStats, renderWithProviders, stubApi } from '../test/utils';
import { ProgressPage } from './Progress';

vi.mock('../app/auth', () => ({ useUser: () => fakeUser() }));

const NOW = new Date('2026-11-06T12:00:00');
const session = { id: 1, subjectId: 1, startedAt: NOW.toISOString(), day: '2026-11-06', minutes: 30 };

const routes = (extra: Record<string, unknown> = {}) => ({
  'GET /api/subjects': { items: [fakeSubject({ id: 1 })] },
  'GET /api/stats/week': fakeWeekStats(),
  ...extra,
}) as Parameters<typeof stubApi>[0];

/** Cronômetro que começou `hours` horas antes do "agora" fixo do teste. */
const startTimer = (hours: number) =>
  localStorage.setItem('edumind_timer_1', JSON.stringify({ subjectId: 1, startedAt: new Date(NOW.getTime() - hours * 3600_000).toISOString() }));

describe('Progresso: limites vêm de packages/contracts', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  describe('meta semanal', () => {
    async function openGoal() {
      renderWithProviders(<ProgressPage />);
      await userEvent.click(await screen.findByRole('button', { name: 'Editar meta semanal' }));
      const input = screen.getByLabelText('Horas por semana');
      await userEvent.clear(input);
      return input;
    }

    it('o máximo é um valor só (100 h): 120 h é recusada na tela e 100 h é salva', async () => {
      const api = stubApi(routes({ 'PATCH /api/me': { user: fakeUser({ weeklyGoalMinutes: 6000 }) } }));
      const input = await openGoal();

      await userEvent.type(input, '120');
      await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
      expect(await screen.findByText('Informe entre 0,5 e 100 horas por semana.')).toBeInTheDocument();
      expect(api.called('PATCH /api/me')).toHaveLength(0);

      await userEvent.clear(input);
      await userEvent.type(input, '100');
      await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(api.called('PATCH /api/me')).toHaveLength(1));
      expect(api.called('PATCH /api/me')[0]!.body).toEqual({ weeklyGoalMinutes: LIMITS.weeklyGoalMinutesMax });
    });

    it('o mínimo é 30 min: 0,4 h é recusada', async () => {
      const api = stubApi(routes());
      const input = await openGoal();
      await userEvent.type(input, '0,4');
      await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
      expect(await screen.findByText('Informe entre 0,5 e 100 horas por semana.')).toBeInTheDocument();
      expect(api.called('PATCH /api/me')).toHaveLength(0);
    });
  });

  describe('cronômetro', () => {
    it('a chave leva o id do aluno: o cronômetro de outro aluno do aparelho não aparece, e a chave antiga é descartada', async () => {
      localStorage.setItem('edumind_timer', JSON.stringify({ subjectId: 1, startedAt: new Date(NOW.getTime() - 3600_000).toISOString() }));
      localStorage.setItem('edumind_timer_2', JSON.stringify({ subjectId: 1, startedAt: new Date(NOW.getTime() - 3600_000).toISOString() }));
      stubApi(routes());
      renderWithProviders(<ProgressPage />);
      expect(await screen.findByRole('button', { name: /Iniciar/ })).toBeInTheDocument(); // aluno 1: sem cronômetro rodando
      expect(screen.queryByRole('button', { name: /Parar e salvar/ })).not.toBeInTheDocument();
      expect(localStorage.getItem('edumind_timer')).toBeNull();
      expect(localStorage.getItem('edumind_timer_2')).not.toBeNull(); // o do outro aluno não é mexido
    });

    it('até 12 h salva direto, com os minutos medidos', async () => {
      startTimer(2);
      const api = stubApi(routes({ 'POST /api/study-sessions': { ...session, minutes: 120 } }));
      renderWithProviders(<ProgressPage />);
      await userEvent.click(await screen.findByRole('button', { name: /Parar e salvar/ }));
      await waitFor(() => expect(api.called('POST /api/study-sessions')).toHaveLength(1));
      const body = api.called('POST /api/study-sessions')[0]!.body;
      expect(body).toMatchObject({ subjectId: 1, minutes: 120 });
      expect(studySessionInputSchema.safeParse(body).success).toBe(true);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('esquecido por 13 h: não manda nada à API, abre o registro manual com 720 min e o dia certo', async () => {
      startTimer(13);
      const api = stubApi(routes({ 'POST /api/study-sessions': { ...session, minutes: 600 } }));
      renderWithProviders(<ProgressPage />);
      await userEvent.click(await screen.findByRole('button', { name: /Parar e salvar/ }));

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('Registrar sessão de estudo')).toBeInTheDocument();
      expect(within(dialog).getByText(/ficou ligado por mais de 12 horas/)).toBeInTheDocument();
      expect(within(dialog).getByLabelText('Quanto tempo (minutos)')).toHaveValue(String(LIMITS.studyMinutesMax));
      expect(within(dialog).getByLabelText('Dia')).toHaveValue('2026-11-05'); // o cronômetro começou ontem às 23h
      expect(api.called('POST /api/study-sessions')).toHaveLength(0);
      // o tempo não fica preso no aparelho: o cronômetro foi encerrado
      expect(localStorage.getItem('edumind_timer_1')).toBeNull();
      expect(screen.queryByRole('button', { name: /Parar e salvar/ })).not.toBeInTheDocument();

      // o aluno corrige para o que estudou de verdade e salva
      const minutes = within(dialog).getByLabelText('Quanto tempo (minutos)');
      await userEvent.clear(minutes);
      await userEvent.type(minutes, '600');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(api.called('POST /api/study-sessions')).toHaveLength(1));
      const body = api.called('POST /api/study-sessions')[0]!.body;
      expect(body).toMatchObject({ subjectId: 1, day: '2026-11-05', minutes: 600 });
      expect(studySessionInputSchema.safeParse(body).success).toBe(true);
    });

    it('registro manual: acima de 720 min é recusado antes de ir à API', async () => {
      const api = stubApi(routes());
      renderWithProviders(<ProgressPage />);
      await userEvent.click(await screen.findByRole('button', { name: /Registrar manualmente/ }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).queryByText(/ficou ligado/)).not.toBeInTheDocument();
      const minutes = within(dialog).getByLabelText('Quanto tempo (minutos)');
      await userEvent.clear(minutes);
      await userEvent.type(minutes, '721');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
      expect(await within(dialog).findByText(`Informe os minutos (1 a ${LIMITS.studyMinutesMax}).`)).toBeInTheDocument();
      expect(api.called('POST /api/study-sessions')).toHaveLength(0);
    });
  });
});
