import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeAdjustment, fakeAnswers, fakeAssignment, fakePlan, fakePlanItem, fakeProfile, fakeSubject, renderWithProviders, stubApi } from '../test/utils';
import { StudyPlanPage } from './StudyPlan';

const NO_PROFILE = { answers: null, profile: null, updatedAt: null };
const NO_ADJUSTMENTS = { items: [] };
const base = (over: Record<string, unknown> = {}) => ({
  'GET /api/study-plan': fakePlan(),
  'GET /api/study-profile': NO_PROFILE,
  'GET /api/study-plan/adjustments': NO_ADJUSTMENTS,
  'GET /api/subjects': { items: [fakeSubject(), fakeSubject({ id: 2, name: 'Redes' })] },
  'GET /api/assignments': { items: [fakeAssignment(), fakeAssignment({ id: 2, title: 'Lista antiga', status: 'entregue' })] },
  ...over,
});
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

  describe('ajustar a semana', () => {
    it('sem ajustes, explica e mostra a lista vazia', async () => {
      stubApi(base());
      open();
      expect(await screen.findByRole('heading', { name: 'Ajustar a semana' })).toBeInTheDocument();
      expect(screen.getByText(/Nenhum ajuste por enquanto/)).toBeInTheDocument();
      expect(screen.getByText(/não muda suas notas nem os prazos da faculdade/)).toBeInTheDocument();
    });

    it('adiciona uma prova: manda o ajuste, avisa e refaz o plano', async () => {
      let plans = 0;
      const api = stubApi(
        base({
          'GET /api/study-plan': () => (plans++, fakePlan()),
          'POST /api/study-plan/adjustments': fakeAdjustment({ id: 5, label: 'Prova: Prova 1 (Redes), sexta 13/11', endsOn: '2026-11-13' }),
        }),
      );
      open();
      await screen.findByRole('heading', { name: 'Ajustar a semana' });
      await screen.findByRole('option', { name: 'Redes' });
      await userEvent.selectOptions(screen.getByLabelText('Matéria'), 'Redes');
      await userEvent.clear(screen.getByLabelText('Nome da prova'));
      await userEvent.type(screen.getByLabelText('Nome da prova'), 'Prova 1');
      await userEvent.type(screen.getByLabelText('Dia da prova'), '2026-11-13');
      await userEvent.click(screen.getByRole('button', { name: /Adicionar ao plano/ }));

      await waitFor(() => expect(api.called('POST /api/study-plan/adjustments')).toHaveLength(1));
      const call = api.called('POST /api/study-plan/adjustments')[0]!;
      expect(call.body).toEqual({ kind: 'prova', subjectId: 2, date: '2026-11-13', title: 'Prova 1' });
      expect(call.query).toBe('?today=2026-11-06');
      expect(await screen.findByText('Ajuste adicionado. O plano já foi refeito.')).toBeInTheDocument();
      await waitFor(() => expect(plans).toBeGreaterThan(1)); // invalida 'study-plan': o plano é buscado de novo
      expect(api.called('GET /api/study-plan/adjustments').length).toBeGreaterThan(1);
    });

    it('cada tipo monta o ajuste certo (tempo em horas, foco)', async () => {
      const api = stubApi(base({ 'POST /api/study-plan/adjustments': fakeAdjustment() }));
      open();
      await screen.findByRole('heading', { name: 'Ajustar a semana' });
      const kind = screen.getByLabelText('O que mudou?');
      const submit = () => userEvent.click(screen.getByRole('button', { name: /Adicionar ao plano/ }));
      const last = () => api.called('POST /api/study-plan/adjustments').at(-1)!.body;

      await userEvent.selectOptions(kind, 'Vou ter menos (ou mais) tempo para estudar');
      await userEvent.type(screen.getByLabelText('Horas de estudo por semana'), '3,5');
      await submit();
      await waitFor(() => expect(last()).toEqual({ kind: 'tempo', weeklyMinutes: 210, from: '2026-11-06', until: '2026-11-12' }));

      await userEvent.selectOptions(kind, 'Quero focar numa matéria');
      await userEvent.selectOptions(screen.getByLabelText('Matéria'), 'Redes');
      await submit();
      await waitFor(() => expect(last()).toEqual({ kind: 'foco', subjectId: 2, until: '2026-11-12' }));
    });

    it('"Entreguei um trabalho fora do LEX" anota no trabalho (PATCH), não cria ajuste do plano', async () => {
      const api = stubApi(base({ 'PATCH /api/assignments/1': () => fakeAssignment({ id: 1, deliveredOutsideAt: '2026-11-06T12:00:00.000Z' }) }));
      open();
      await screen.findByRole('heading', { name: 'Ajustar a semana' });
      await userEvent.selectOptions(screen.getByLabelText('O que mudou?'), 'Entreguei um trabalho fora do LEX');
      await screen.findByRole('option', { name: /Lista de SQL/ });
      // só trabalhos a fazer aparecem na lista
      expect(screen.queryByRole('option', { name: /Lista antiga/ })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Anotar entrega' }));
      expect(await screen.findByText('Escolha o trabalho que você entregou.')).toBeInTheDocument();
      await userEvent.selectOptions(screen.getByLabelText('Qual trabalho?'), 'Lista de SQL (Banco de Dados), até 08/11');
      await userEvent.click(screen.getByRole('button', { name: 'Anotar entrega' }));
      await waitFor(() => expect(api.called('PATCH /api/assignments/1').at(-1)!.body).toEqual({ deliveredOutside: true }));
      expect(await screen.findByText('Anotado. O plano não cobra mais esse trabalho.')).toBeInTheDocument();
      expect(api.called('POST /api/study-plan/adjustments')).toHaveLength(0);
    });

    it('campos que faltam são avisados sem chamar o servidor; o motivo do servidor aparece no formulário', async () => {
      const api = stubApi(
        base({
          'POST /api/study-plan/adjustments': () =>
            new Response(JSON.stringify({ error: { code: 'validation_error', message: 'A data da prova já passou.' } }), { status: 422 }),
        }),
      );
      open();
      await screen.findByRole('heading', { name: 'Ajustar a semana' });
      await userEvent.click(screen.getByRole('button', { name: /Adicionar ao plano/ }));
      expect(await screen.findByText('Escolha a matéria da prova.')).toBeInTheDocument();
      expect(api.called('POST /api/study-plan/adjustments')).toHaveLength(0);

      await screen.findByRole('option', { name: 'Redes' });
      await userEvent.selectOptions(screen.getByLabelText('Matéria'), 'Redes');
      await userEvent.type(screen.getByLabelText('Dia da prova'), '2026-11-13');
      await userEvent.click(screen.getByRole('button', { name: /Adicionar ao plano/ }));
      expect(await screen.findByText('A data da prova já passou.')).toBeInTheDocument();
    });

    it('lista os ajustes valendo e remove um', async () => {
      let items = [fakeAdjustment(), fakeAdjustment({ id: 2, label: 'Prova: Prova 1 (Redes), sexta 13/11', endsOn: '2026-11-13' })];
      const api = stubApi(
        base({
          'GET /api/study-plan/adjustments': () => ({ items }),
          'DELETE /api/study-plan/adjustments/1': () => ((items = items.filter((i) => i.id !== 1)), null),
        }),
      );
      open();
      const list = await screen.findByRole('list', { name: 'Ajustes valendo' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(2);
      expect(within(list).getByText('Foco em Banco de Dados até terça 10/11')).toBeInTheDocument();
      expect(within(list).getByText(/vale até 13\/11/)).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Remover ajuste: Foco em Banco de Dados até terça 10/11' }));
      await waitFor(() => expect(api.called('DELETE /api/study-plan/adjustments/1')).toHaveLength(1));
      expect(await screen.findByText('Ajuste removido.')).toBeInTheDocument();
      await waitFor(() => expect(within(screen.getByRole('list', { name: 'Ajustes valendo' })).getAllByRole('listitem')).toHaveLength(1));
    });
  });
});
