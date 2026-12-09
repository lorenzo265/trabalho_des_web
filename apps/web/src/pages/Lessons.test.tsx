import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { fakeAssignment, fakeLesson, fakeSyncRun, renderWithProviders, stubApi } from '../test/utils';
import { LessonsPage } from './Lessons';

const CONFIG = { appName: 'EduMind', aiMode: 'demo', aiProvider: 'demonstração', googleEnabled: false, scraperSource: 'mock' };
const idle = { source: 'mock', current: null, last: null };

function routes(extra: Record<string, unknown> = {}) {
  return {
    'GET /api/config': CONFIG,
    'GET /api/sync': idle,
    'GET /api/lessons': { items: [fakeLesson({ id: 1, date: '2026-11-06', start: '19:00', subjectName: 'Redes', topic: 'Roteamento' }), fakeLesson({ id: 2, date: '2026-11-09', subjectName: 'Banco de Dados', topic: 'Joins' })] },
    'GET /api/assignments': {
      items: [
        fakeAssignment({ id: 1, title: 'Lista de SQL', status: 'pendente', dueDate: '2026-11-08' }),
        fakeAssignment({ id: 2, title: 'Relatório entregue', status: 'entregue', dueDate: '2026-11-01' }),
        fakeAssignment({ id: 3, title: 'Prova corrigida', status: 'corrigido', dueDate: '2026-10-20', grade: 9 }),
      ],
    },
    'GET /api/changes': { items: [], unseen: 0 },
    ...extra,
  };
}

describe('LessonsPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-06T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('antes de sincronizar: mostra a fonte e que ainda não houve sincronização', async () => {
    stubApi(routes());
    renderWithProviders(<LessonsPage />);
    expect(await screen.findByText('Ainda não sincronizado.')).toBeInTheDocument();
    expect(await screen.findByText(/Fonte: Portal de demonstração \(local\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sincronizar/ })).toBeEnabled();
  });

  it('com o LEX como fonte: pede para conectar a conta e só libera o sync com a sessão válida', async () => {
    const lexOff = { connected: false, status: null, connectedAt: null, checkedAt: null };
    stubApi(routes({ 'GET /api/config': { ...CONFIG, scraperSource: 'portal' }, 'GET /api/sync': { ...idle, source: 'portal' }, 'GET /api/lex/session': lexOff }));
    const { unmount } = renderWithProviders(<LessonsPage />);
    expect(await screen.findByText(/Fonte: LEX \(Blackboard da La Salle\)/)).toBeInTheDocument();
    expect(await screen.findByText('Não conectada')).toBeInTheDocument();
    // sem sessão no servidor, o caminho é o favorito: o botão Sincronizar nem aparece
    expect(screen.queryByRole('button', { name: /^Sincronizar$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /EduMind ← LEX/ })).toBeInTheDocument();
    unmount();

    const lexOn = { connected: true, status: 'ok', connectedAt: '2026-11-06T11:00:00.000Z', checkedAt: null };
    stubApi(routes({ 'GET /api/config': { ...CONFIG, scraperSource: 'portal' }, 'GET /api/sync': { ...idle, source: 'portal' }, 'GET /api/lex/session': lexOn }));
    renderWithProviders(<LessonsPage />);
    expect(await screen.findByText('Conectada')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /Sincronizar/ })).toBeEnabled());
  });

  it('última sincronização com sucesso mostra as contagens; com erro mostra o motivo', async () => {
    stubApi(routes({ 'GET /api/sync': { ...idle, last: fakeSyncRun() } }));
    const { unmount } = renderWithProviders(<LessonsPage />);
    const card = within(await screen.findByRole('region', { name: /Sincronizar com a faculdade/ }));
    expect(await card.findByText('OK')).toBeInTheDocument();
    expect(card.getByText(/5 disciplinas, 31 aulas, 12 trabalhos/)).toBeInTheDocument();
    unmount();

    stubApi(routes({ 'GET /api/sync': { ...idle, last: fakeSyncRun({ status: 'error', stats: null, error: 'Não foi possível sincronizar: portal fora do ar' }) } }));
    renderWithProviders(<LessonsPage />);
    expect(await screen.findByText('Falhou')).toBeInTheDocument();
    expect(screen.getByText(/portal fora do ar/)).toBeInTheDocument();
  });

  it('Sincronizar: dispara o POST, mostra o andamento e avisa quantas novidades chegaram', async () => {
    let phase: 'idle' | 'running' | 'done' = 'idle';
    let polls = 0;
    const api = stubApi(
      routes({
        'GET /api/sync': () => {
          if (phase === 'idle') return idle;
          if (phase === 'running' && ++polls >= 2) phase = 'done';
          return phase === 'running'
            ? { source: 'mock', current: fakeSyncRun({ id: 7, status: 'running', finishedAt: null, stats: null }), last: null }
            : { source: 'mock', current: null, last: fakeSyncRun({ id: 7, stats: { subjects: 5, lessons: 3, assignments: 1, created: 2, updated: 1, changes: 2 } }) };
        },
        'POST /api/sync': () => ((phase = 'running'), fakeSyncRun({ id: 7, status: 'running', finishedAt: null, stats: null })),
      }),
    );
    renderWithProviders(<LessonsPage />);
    await userEvent.click(await screen.findByRole('button', { name: /^Sincronizar$/ }));
    expect(await screen.findByRole('button', { name: /Sincronizando…/ })).toBeDisabled();
    expect(api.called('POST /api/sync')).toHaveLength(1);

    // quando termina: aviso com as novidades e recarga de aulas, trabalhos e novidades
    expect(await screen.findByText('Sincronizado: 3 aulas e 1 trabalhos · 2 novidades.', {}, { timeout: 8000 })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /^Sincronizar$/ })).toBeEnabled());
    expect(api.called('GET /api/changes').length).toBeGreaterThanOrEqual(2);
    expect(api.called('GET /api/assignments').length).toBeGreaterThanOrEqual(2);
  }, 15000);

  it('falha na sincronização mostra o erro em um aviso e libera o botão', async () => {
    let phase: 'idle' | 'running' | 'done' = 'idle';
    stubApi(
      routes({
        'GET /api/sync': () =>
          phase === 'idle'
            ? idle
            : { source: 'mock', current: null, last: fakeSyncRun({ id: 8, status: 'error', stats: null, error: 'Não foi possível sincronizar: senha inválida' }) },
        'POST /api/sync': () => ((phase = 'done'), fakeSyncRun({ id: 8, status: 'running', finishedAt: null, stats: null })),
      }),
    );
    renderWithProviders(<LessonsPage />);
    await userEvent.click(await screen.findByRole('button', { name: /^Sincronizar$/ }));
    expect((await screen.findAllByText(/senha inválida/, {}, { timeout: 5000 })).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByRole('button', { name: /^Sincronizar$/ })).toBeEnabled());
  }, 12000);

  it('agenda da semana: aulas por dia, "hoje" marcado, e navegação pede a semana certa', async () => {
    const api = stubApi(routes());
    renderWithProviders(<LessonsPage />);
    const agenda = within(await screen.findByRole('region', { name: /Agenda/ }));
    expect(await agenda.findByText('Redes')).toBeInTheDocument();
    expect(agenda.getByText('hoje')).toBeInTheDocument();
    const weeks = () => api.called('GET /api/lessons').filter((c) => c.query !== '');
    expect(weeks()[0]!.query).toBe('?from=2026-11-02&to=2026-11-08');

    await userEvent.click(screen.getByRole('button', { name: 'Próxima semana' }));
    await waitFor(() => expect(weeks().at(-1)!.query).toBe('?from=2026-11-09&to=2026-11-15'));
    await userEvent.click(screen.getByRole('button', { name: 'Hoje' }));
    await waitFor(() => expect(weeks().at(-1)!.query).toBe('?from=2026-11-02&to=2026-11-08'));
  });

  it('semana sem aulas (mas com aulas em outras semanas) mostra o estado vazio da agenda', async () => {
    stubApi(routes({ 'GET /api/lessons': (c: { query: string }) => ({ items: c.query === '' ? [fakeLesson()] : [] }) }));
    renderWithProviders(<LessonsPage />);
    expect(await screen.findByText('Nenhuma aula nesta semana')).toBeInTheDocument();
  });

  it('a página se chama Trabalhos', async () => {
    stubApi(routes());
    renderWithProviders(<LessonsPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Trabalhos' })).toBeInTheDocument();
  });

  it('sem aulas (ADR 0004): não mostra a agenda nem busca a semana, e mantém a sincronização e os trabalhos', async () => {
    const api = stubApi(routes({ 'GET /api/lessons': { items: [] } }));
    renderWithProviders(<LessonsPage />);
    expect(await screen.findByRole('region', { name: 'Trabalhos e prazos' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Sincronizar com a faculdade/ })).toBeInTheDocument();
    await waitFor(() => expect(api.called('GET /api/lessons').length).toBeGreaterThan(0));
    expect(screen.queryByRole('region', { name: /Agenda/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Nenhuma aula nesta semana')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Próxima semana' })).not.toBeInTheDocument();
    expect(api.called('GET /api/lessons').filter((c) => c.query !== '')).toHaveLength(0);
  });

  it('a sincronização não conta "0 aulas" quando a fonte não traz aulas', async () => {
    stubApi(routes({ 'GET /api/lessons': { items: [] }, 'GET /api/sync': { ...idle, last: fakeSyncRun({ stats: { subjects: 5, lessons: 0, assignments: 12, created: 0, updated: 0, changes: 0, leftLex: 0 } }) } }));
    renderWithProviders(<LessonsPage />);
    const card = within(await screen.findByRole('region', { name: /Sincronizar com a faculdade/ }));
    expect(await card.findByText(/5 disciplinas, 12 trabalhos/)).toBeInTheDocument();
    expect(card.queryByText(/aulas/)).not.toBeInTheDocument();
  });

  it('trabalhos: só os pendentes por padrão; "Mostrar concluídos" inclui os outros', async () => {
    stubApi(routes());
    renderWithProviders(<LessonsPage />);
    const box = within(await screen.findByRole('region', { name: 'Trabalhos e prazos' }));
    expect(await box.findByText('Lista de SQL')).toBeInTheDocument();
    expect(box.queryByText('Relatório entregue')).not.toBeInTheDocument();
    expect(box.queryByText('Prova corrigida')).not.toBeInTheDocument();

    await userEvent.click(box.getByRole('checkbox', { name: 'Mostrar concluídos' }));
    expect(box.getByText('Relatório entregue')).toBeInTheDocument();
    expect(box.getByText('Prova corrigida')).toBeInTheDocument();
    expect(box.getByText('Nota 9')).toBeInTheDocument();
  });

  it('trabalho que saiu do LEX há menos de 30 dias aparece riscado; depois disso some', async () => {
    stubApi(
      routes({
        'GET /api/assignments': {
          items: [
            fakeAssignment({ id: 1, title: 'Lista de SQL' }),
            fakeAssignment({ id: 4, title: 'Trabalho que sumiu', leftLexAt: '2026-10-20T12:00:00.000Z' }),
            fakeAssignment({ id: 5, title: 'Trabalho esquecido', leftLexAt: '2026-09-20T12:00:00.000Z' }),
          ],
        },
      }),
    );
    renderWithProviders(<LessonsPage />);
    const box = within(await screen.findByRole('region', { name: 'Trabalhos e prazos' }));
    const gone = await box.findByText('Trabalho que sumiu');
    expect(gone).toHaveStyle({ textDecoration: 'line-through' });
    expect(box.getByText('Saiu do LEX')).toBeInTheDocument();
    expect(box.getByText('Lista de SQL')).not.toHaveStyle({ textDecoration: 'line-through' });
    expect(box.queryByText('Trabalho esquecido')).not.toBeInTheDocument();
  });

  it('inclui o cartão de novidades e o atalho para o calendário', async () => {
    stubApi(routes({ 'GET /api/changes': { unseen: 0, items: [] } }));
    renderWithProviders(<LessonsPage />);
    expect(await screen.findByRole('region', { name: 'Novidades da faculdade' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Calendário/ })).toHaveAttribute('href', '/calendario');
  });

  it('"Entreguei fora do LEX" no trabalho a fazer grava a anotação e recarrega os trabalhos', async () => {
    vi.useRealTimers(); // o userEvent espera timers de verdade
    let delivered = false;
    const api = stubApi(
      routes({
        'GET /api/assignments': () => ({ items: [fakeAssignment({ id: 1, title: 'Lista de SQL', status: 'pendente', dueDate: '2026-11-08', deliveredOutsideAt: delivered ? '2026-11-06T12:00:00.000Z' : null })] }),
        'PATCH /api/assignments/1': () => {
          delivered = true;
          return fakeAssignment({ id: 1, deliveredOutsideAt: '2026-11-06T12:00:00.000Z' });
        },
      }),
    );
    renderWithProviders(<LessonsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Entreguei fora do LEX' }));
    await waitFor(() => expect(api.called('PATCH /api/assignments/1')[0]!.body).toEqual({ deliveredOutside: true }));
    // recarrega os trabalhos; entregue, o trabalho sai de "a fazer" (volta em "Mostrar concluídos", com "Desfazer")
    await waitFor(() => expect(api.called('GET /api/assignments').length).toBeGreaterThan(1));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Entreguei fora do LEX' })).not.toBeInTheDocument());
    await userEvent.click(screen.getByLabelText('Mostrar concluídos'));
    expect(await screen.findByRole('button', { name: /Desfazer/ })).toBeInTheDocument();
  });
});
