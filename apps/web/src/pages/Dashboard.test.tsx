import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { fakeAdjustment, fakeAssignment, fakeGoal, fakePlan, fakeSubject, fakeSyncRun, fakeUser, renderWithProviders, stubApi } from '../test/utils';
import { DashboardPage } from './Dashboard';

vi.mock('../app/auth', () => ({ useUser: () => fakeUser() }));

const prova = (over: Record<string, unknown> = {}) =>
  fakeAdjustment({ id: 5, adjustment: { kind: 'prova', subjectId: 1, date: '2026-11-13', title: 'Prova de Redes' }, label: 'Prova de Redes, sexta 13/11', endsOn: '2026-11-13', ...over });

function routes(extra: Record<string, unknown> = {}) {
  return {
    'GET /api/subjects': { items: [fakeSubject({ id: 1, name: 'Banco de Dados', topicCount: 4, doneCount: 1 }), fakeSubject({ id: 2, name: 'Redes', topicCount: 0, doneCount: 0 })] },
    'GET /api/goals': { items: [] },
    'GET /api/assignments': {
      items: [
        fakeAssignment({ id: 1, title: 'Lista de SQL', dueDate: '2026-11-08' }),
        fakeAssignment({ id: 2, title: 'Projeto final', dueDate: '2026-11-30' }),
        fakeAssignment({ id: 3, title: 'Relatório de Redes', subjectId: 2, subjectName: 'Redes', dueDate: '2026-11-04' }),
      ],
    },
    'GET /api/tracks': { items: [{ assignmentId: 1, policy: 'orientar', done: 2, skipped: 0, currentStage: 3 }] },
    'GET /api/study-plan/adjustments': { items: [prova()] },
    'GET /api/changes': { items: [], unseen: 0 },
    'GET /api/sync': { source: 'mock', current: null, last: fakeSyncRun({ fetchedAt: '2026-11-06T10:00:00.000Z' }) },
    ...extra,
  };
}

describe('Hoje (DashboardPage)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-06T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('cumprimenta pelo primeiro nome, mostra a data e a frase do dia calculada pelas regras', async () => {
    stubApi(routes());
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByRole('heading', { name: /Olá, Gustavo!/ })).toBeInTheDocument();
    expect(screen.getByText('Sexta-feira, 6 de novembro')).toBeInTheDocument();
    const summary = await screen.findByText(/1 entrega atrasada · 1 entrega nos próximos 7 dias/);
    expect(summary).toHaveTextContent('Próxima prova: Prova de Redes, Sex, 13/11 (em 7 dias).');
  });

  it('Entregas: agrupadas por prazo, com a etapa da trilha e o botão certo em cada uma', async () => {
    stubApi(routes());
    renderWithProviders(<DashboardPage />);
    const box = within(await screen.findByRole('region', { name: 'Entregas' }));
    const groups = (await box.findAllByRole('heading', { level: 3 })).map((h) => h.textContent);
    expect(groups).toEqual(['Atrasadas', 'Nesta semana', 'Depois']);

    // com trilha em andamento: diz a etapa e oferece "Continuar"
    expect(box.getByText('Etapa 3 de 7: Aprender o que falta')).toBeInTheDocument();
    expect(box.getByRole('link', { name: 'Continuar a trilha de Lista de SQL' })).toHaveAttribute('href', '/trabalhos/1');
    // sem trilha: "Começar"
    expect(box.getAllByText('Trilha não começada')).toHaveLength(2);
    expect(box.getByRole('link', { name: 'Começar a trilha de Projeto final' })).toHaveAttribute('href', '/trabalhos/2');
    expect(box.getByText(/venceu há 2 dias/)).toBeInTheDocument();
  });

  it('o que já foi entregue, saiu do LEX ou está antigo não aparece em Entregas', async () => {
    stubApi(
      routes({
        'GET /api/assignments': {
          items: [
            fakeAssignment({ id: 1, title: 'Lista de SQL', dueDate: '2026-11-08' }),
            fakeAssignment({ id: 2, title: 'Já entregue', dueDate: '2026-11-08', status: 'entregue' }),
            fakeAssignment({ id: 3, title: 'Do período anterior', dueDate: '2026-11-08', leftLexAt: '2026-11-01T10:00:00.000Z' }),
            ...[1, 2, 3, 4].map((n) => fakeAssignment({ id: 10 + n, title: `Lista antiga ${n}`, dueDate: `2026-09-0${n}` })),
          ],
        },
      }),
    );
    renderWithProviders(<DashboardPage />);
    const box = within(await screen.findByRole('region', { name: 'Entregas' }));
    expect(await box.findByText('Lista de SQL')).toBeInTheDocument();
    for (const t of ['Já entregue', 'Do período anterior', 'Lista antiga 1']) expect(box.queryByText(t)).not.toBeInTheDocument();
  });

  it('"Não deixe passar" lista as provas informadas e leva ao Plano para informar outra', async () => {
    stubApi(routes());
    renderWithProviders(<DashboardPage />);
    const box = within(await screen.findByRole('region', { name: 'Não deixe passar' }));
    expect(await box.findByText('Prova de Redes')).toBeInTheDocument();
    expect(box.getByText('Sex, 13/11 (em 7 dias)')).toBeInTheDocument();
    expect(box.getByRole('link', { name: 'Informar prova' })).toHaveAttribute('href', '/plano');
  });

  it('sem nenhuma prova, convida a informar a data (o LEX pode não ter trazido)', async () => {
    stubApi(routes({ 'GET /api/study-plan/adjustments': { items: [] } }));
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText(/Nenhuma prova à vista\. Se o LEX não trouxe uma prova sua/)).toBeInTheDocument();
  });

  it('a prova que o LEX traz (pelo nome) aparece em "Não deixe passar", com a matéria e o link, e sai das entregas', async () => {
    stubApi(
      routes({
        'GET /api/study-plan/adjustments': { items: [] },
        'GET /api/assignments': {
          items: [
            fakeAssignment({ id: 1, title: 'Prova G1', dueDate: '2026-11-10', kind: 'prova' }),
            fakeAssignment({ id: 2, title: 'Projeto final', dueDate: '2026-11-12', kind: 'trabalho' }),
            fakeAssignment({ id: 3, title: 'Diagramas', dueDate: '2026-11-13', kind: null }),
          ],
        },
      }),
    );
    renderWithProviders(<DashboardPage />);
    const strip = within(await screen.findByRole('region', { name: 'Não deixe passar' }));
    expect(await strip.findByRole('link', { name: 'Prova G1' })).toHaveAttribute('href', '/trabalhos/1');
    expect(strip.getByText(/Banco de Dados · Ter, 10\/11/)).toBeInTheDocument();
    const deliveries = within(screen.getByRole('region', { name: 'Entregas' }));
    expect(deliveries.queryByText('Prova G1')).not.toBeInTheDocument();
    expect(await deliveries.findByText('Projeto final')).toBeInTheDocument();
    expect(deliveries.getByText('Trabalho')).toBeInTheDocument(); // o tipo aparece ao lado do prazo
    expect(deliveries.getByText('Diagramas')).toBeInTheDocument(); // sem tipo: continua na lista, sem selo
    expect(await screen.findByText(/2 entregas nos próximos 7 dias\. Próxima prova: Prova G1/)).toBeInTheDocument();
  });

  it('cada matéria mostra a próxima entrega aberta, e o progresso de tópicos só quando há tópicos', async () => {
    stubApi(routes());
    renderWithProviders(<DashboardPage />);
    await screen.findByRole('region', { name: 'Entregas' });
    const tileLinks = () => screen.queryAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('/disciplinas/'));
    await waitFor(() => expect(tileLinks()).toHaveLength(2));
    const tiles = tileLinks();
    const bd = tiles.find((t) => t.getAttribute('href') === '/disciplinas/1')!;
    expect(bd).toHaveTextContent('Próxima entrega em 2 dias');
    expect(within(bd).getByRole('progressbar')).toBeInTheDocument();
    const redes = tiles.find((t) => t.getAttribute('href') === '/disciplinas/2')!;
    expect(redes).toHaveTextContent('Entrega atrasada (venceu há 2 dias)');
    expect(within(redes).queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('o Tutor leva a pergunta para a conversa e sugere a trilha da entrega mais próxima', async () => {
    stubApi(routes());
    renderWithProviders(<DashboardPage />);
    const box = within(await screen.findByRole('region', { name: 'Tutor' }));
    expect(box.getByRole('button', { name: 'Enviar ao Tutor' })).toBeDisabled();
    expect(await box.findByRole('link', { name: /Abrir a trilha de “Relatório de Redes”/ })).toHaveAttribute('href', '/trabalhos/3');
  });

  it('diz de quando são os dados do LEX', async () => {
    stubApi(routes());
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText(/Dados do LEX lidos/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Atualizar' })).toHaveAttribute('href', '/trabalhos');
  });

  it('lembrete só para o que vence em até 3 dias', async () => {
    stubApi(routes());
    renderWithProviders(<DashboardPage />);
    const reminders = within(await screen.findByRole('region', { name: /Lembretes/ }));
    expect(reminders.getByText('Lista de SQL')).toBeInTheDocument();
    expect(reminders.getByText('vence em 2 dias')).toBeInTheDocument();
    expect(reminders.queryByText('Projeto final')).not.toBeInTheDocument(); // 24 dias: longe demais
  });

  it('avisa das novidades da faculdade quando há não vistas', async () => {
    stubApi(routes({ 'GET /api/changes': { items: [], unseen: 3 } }));
    renderWithProviders(<DashboardPage />);
    const notice = await screen.findByRole('link', { name: /3 novidades da faculdade/ });
    expect(notice).toHaveAttribute('href', '/trabalhos');
  });

  it('metas de hoje só aparecem quando existem; marcar é otimista (antes da resposta da API) e excluir recarrega o contador', async () => {
    let goals = [fakeGoal({ id: 1 }), fakeGoal({ id: 2, description: 'Ler capítulo 3', done: true, targetMinutes: null })];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const api = stubApi(
      routes({
        'GET /api/goals': () => ({ items: goals }),
        'PATCH /api/goals/1': async () => {
          await gate;
          goals = goals.map((g) => (g.id === 1 ? { ...g, done: true } : g));
          return goals[0];
        },
        'DELETE /api/goals/2': () => ((goals = goals.filter((g) => g.id !== 2)), null),
      }),
    );
    renderWithProviders(<DashboardPage />);
    const goalsBox = within(await screen.findByRole('region', { name: 'Metas de hoje' }));
    expect(await goalsBox.findByText('1 de 2')).toBeInTheDocument();

    const box = goalsBox.getByRole('checkbox', { name: 'Concluir meta: Revisar joins' });
    await userEvent.click(box);
    expect(box).toBeChecked(); // marcou na hora: a API ainda nem respondeu
    await waitFor(() => expect(api.called('PATCH /api/goals/1')).toHaveLength(1));
    release();
    expect(await goalsBox.findByText('2 de 2')).toBeInTheDocument();

    await userEvent.click(goalsBox.getByRole('button', { name: 'Excluir meta: Ler capítulo 3' }));
    await waitFor(() => expect(api.called('DELETE /api/goals/2')).toHaveLength(1));
    expect(await goalsBox.findByText('1 de 1')).toBeInTheDocument();
  });

  it('sem metas hoje, a seção nem aparece (o Hoje é das entregas), mas dá para criar a primeira meta', async () => {
    const api = stubApi(routes({ 'POST /api/goals': () => fakeGoal({ id: 9, description: 'Estudar requisitos' }) }));
    renderWithProviders(<DashboardPage />);
    await screen.findByRole('region', { name: 'Entregas' });
    expect(screen.queryByRole('region', { name: 'Metas de hoje' })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: /Meta para hoje/ }));
    await userEvent.type(await screen.findByLabelText('O que você vai fazer?'), 'Estudar requisitos');
    await userEvent.click(screen.getByRole('button', { name: /^Adicionar$/ }));
    await waitFor(() => expect(api.called('POST /api/goals')).toHaveLength(1));
    expect(api.called('POST /api/goals')[0]!.body).toMatchObject({ description: 'Estudar requisitos' });
  });

  it('quem montou um plano vê as tarefas de hoje dele; sem plano, o cartão não aparece', async () => {
    stubApi(routes({ 'GET /api/study-plan': fakePlan() }));
    renderWithProviders(<DashboardPage />);
    const card = within(await screen.findByRole('region', { name: 'Plano de hoje' }));
    expect(await card.findByText('Estudar: Normalização')).toBeInTheDocument();
    expect(card.getByRole('link', { name: 'Ver plano' })).toHaveAttribute('href', '/plano');
  });

  it('sem plano (nenhuma prioridade), o Hoje não mostra o cartão do plano', async () => {
    stubApi(routes({ 'GET /api/study-plan': fakePlan({ priorities: [] }) }));
    renderWithProviders(<DashboardPage />);
    await screen.findByRole('region', { name: 'Entregas' });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Plano de hoje' })).not.toBeInTheDocument());
  });

  it('conta nova: diz que não há entrega aberta e convida a adicionar matéria', async () => {
    stubApi(routes({ 'GET /api/subjects': { items: [] }, 'GET /api/assignments': { items: [] }, 'GET /api/study-plan/adjustments': { items: [] }, 'GET /api/tracks': { items: [] } }));
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText(/Nenhuma entrega aberta\. Quando o LEX trouxer/)).toBeInTheDocument();
    expect(await screen.findByText('Nenhuma matéria ainda')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma entrega aberta nos próximos 7 dias.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Lembretes/ })).not.toBeInTheDocument();
  });
});
