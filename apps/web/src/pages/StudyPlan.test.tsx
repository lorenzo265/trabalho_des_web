import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeAnswers, fakePlan, fakePlanItem, fakeProfile, renderWithProviders, stubApi } from '../test/utils';
import { StudyPlanPage } from './StudyPlan';

const NO_PROFILE = { answers: null, profile: null, updatedAt: null };
const open = () => renderWithProviders(<StudyPlanPage />, { route: '/plano', path: '/plano' });

describe('StudyPlanPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-06T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('sem diagnóstico, convida a personalizar e mostra o plano padrão de hoje', async () => {
    const api = stubApi({ 'GET /api/study-plan': fakePlan(), 'GET /api/study-profile': NO_PROFILE });
    open();
    expect(await screen.findByRole('heading', { name: 'Personalize o seu plano' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Fazer o diagnóstico/ })).toHaveAttribute('href', '/plano/diagnostico');
    expect(api.called('GET /api/study-plan')[0]!.query).toBe('?today=2026-11-06');

    expect(screen.getByRole('tab', { name: /Hoje/ })).toHaveAttribute('aria-selected', 'true');
    const panel = screen.getByRole('tabpanel', { name: 'Hoje' });
    expect(within(panel).getByText('Estudar: Normalização')).toBeInTheDocument();
    expect(within(panel).getByText(/Técnica: Autoexplicação e elaboração/)).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /Fazer com o Tutor IA/ })).toHaveAttribute(
      'href',
      `/tutor?subject=1&q=${encodeURIComponent('Vou estudar "Normalização" de Banco de Dados.')}`,
    );
    // prioridades e técnicas usadas
    expect(screen.getByText('100% do tempo livre')).toBeInTheDocument();
    expect(screen.getByText('Autoexplicação e elaboração', { selector: 'summary span' })).toBeInTheDocument();
  });

  it('troca de dia: dia livre e dia sem tarefas', async () => {
    stubApi({ 'GET /api/study-plan': fakePlan(), 'GET /api/study-profile': NO_PROFILE });
    open();
    await userEvent.click(await screen.findByRole('tab', { name: /Amanhã/ }));
    expect(screen.getByText(/Dia livre no seu diagnóstico/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Seg 09\/11/ }));
    expect(screen.getByText('Nada marcado para este dia.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Levar para as metas/ })).not.toBeInTheDocument();
  });

  it('leva as tarefas do dia para as metas', async () => {
    const api = stubApi({
      'GET /api/study-plan': fakePlan({}, [fakePlanItem(), fakePlanItem({ id: 'pratica-s1', kind: 'pratica', title: 'Praticar de memória: SQL', tutorPrompt: null })]),
      'GET /api/study-profile': NO_PROFILE,
      'POST /api/study-plan/apply': { created: 2, skipped: 0 },
    });
    open();
    const panel = await screen.findByRole('tabpanel', { name: 'Hoje' });
    expect(within(panel).getAllByRole('listitem')).toHaveLength(2);
    expect(within(panel).getAllByRole('link', { name: /Tutor IA/ })).toHaveLength(1); // a tarefa sem pedido não tem atalho
    await userEvent.click(screen.getByRole('button', { name: /Levar para as metas do dia/ }));
    await waitFor(() => expect(api.called('POST /api/study-plan/apply')).toHaveLength(1));
    expect(api.called('POST /api/study-plan/apply')[0]!.body).toEqual({ today: '2026-11-06', date: '2026-11-06' });
    expect(await screen.findByText('2 tarefas adicionadas às metas de hoje.')).toBeInTheDocument();
  });

  it('avisa quando o dia passa do tempo de estudo', async () => {
    stubApi({
      'GET /api/study-plan': fakePlan({}, [fakePlanItem({ minutes: 75 }), fakePlanItem({ id: 'x2', title: 'Outra', minutes: 50 })]),
      'GET /api/study-profile': NO_PROFILE,
    });
    open();
    expect(await screen.findByText(/Este dia passou do seu tempo de estudo \(2h 05min de 1h 40min\)/)).toBeInTheDocument();
  });

  it('com diagnóstico, mostra o modelo de estudo e os pontos de atenção', async () => {
    stubApi({
      'GET /api/study-plan': fakePlan({ personalized: true }),
      'GET /api/study-profile': { answers: fakeAnswers(), profile: fakeProfile(), updatedAt: '2026-11-06T12:00:00.000Z' },
    });
    open();
    expect(await screen.findByRole('heading', { name: 'Seu modelo de estudo' })).toBeInTheDocument();
    expect(screen.getByText(/Blocos de 25 min com 5 de pausa/)).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Pontos de atenção' })).getByText('Estudo concentrado perto da prova')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Refazer diagnóstico' })).toHaveAttribute('href', '/plano/diagnostico');
    expect(screen.queryByRole('heading', { name: 'Personalize o seu plano' })).not.toBeInTheDocument();
  });

  it('sem disciplinas, explica o que falta', async () => {
    stubApi({ 'GET /api/study-plan': fakePlan({ priorities: [] }, []), 'GET /api/study-profile': NO_PROFILE });
    open();
    expect(await screen.findByText('Sem disciplinas para planejar')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para Disciplinas' })).toBeInTheDocument();
  });

  it('erro ao carregar mostra o aviso com "Tentar de novo"', async () => {
    stubApi({ 'GET /api/study-profile': NO_PROFILE });
    open();
    expect(await screen.findByRole('button', { name: /Tentar de novo/ })).toBeInTheDocument();
  });
});
