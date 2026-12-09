import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, stubApi } from '../test/utils';
import { LEX_IMPORT_PATH } from '../lib/lexImport';
import { ImportLexPage } from './ImportLex';

const CONFIG = { appName: 'EduMind', aiMode: 'demo', aiProvider: 'demonstração', googleEnabled: false, scraperSource: 'portal', lexUrl: 'https://lex.lasalle.edu.br' };
const READING = {
  source: 'portal',
  fetchedAt: '2026-12-03T22:00:00.000Z',
  courses: [
    {
      externalId: '_11524_1',
      name: 'DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS',
      professor: 'Rogério Ramos',
      room: null,
      lessons: [],
      assignments: [
        { externalId: '_1', title: 'Projeto G2', description: null, dueDate: '2026-12-10', status: 'pendente', grade: null },
        { externalId: '_2', title: 'Prova 1', description: null, dueDate: '2026-10-10', status: 'corrigido', grade: 8.5 },
      ],
    },
    { externalId: '_200_1', name: 'BANCO DE DADOS', professor: null, room: null, lessons: [], assignments: [] },
  ],
};
const RUN = {
  id: 7,
  source: 'portal',
  status: 'ok',
  startedAt: '2026-12-03T22:01:00.000Z',
  finishedAt: '2026-12-03T22:01:01.000Z',
  stats: { subjects: 2, lessons: 0, assignments: 2, created: 4, updated: 0, changes: 0 },
  error: null,
};
const store = (data: unknown) => sessionStorage.setItem('edumind-lex-import', JSON.stringify(data));

describe('ImportLexPage', () => {
  beforeEach(() => sessionStorage.clear());

  it('sem leitura: ensina a usar o favorito e oferece abrir o LEX', async () => {
    stubApi({ 'GET /api/config': CONFIG });
    renderWithProviders(<ImportLexPage />, { route: LEX_IMPORT_PATH, path: LEX_IMPORT_PATH });
    expect(screen.getByRole('heading', { name: /Traga suas disciplinas do LEX/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /EduMind ← LEX/ })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Abrir o LEX' })).toHaveAttribute('href', 'https://lex.lasalle.edu.br');
  });

  it('mostra o que veio do LEX, importa ao confirmar e limpa a leitura guardada', async () => {
    store(READING);
    const api = stubApi({ 'GET /api/config': CONFIG, 'POST /api/lex/import': RUN });
    renderWithProviders(<ImportLexPage />, { route: LEX_IMPORT_PATH, path: LEX_IMPORT_PATH });
    expect(screen.getByRole('heading', { name: 'Confira o que veio do LEX' })).toBeInTheDocument();
    expect(screen.getByText(/2 disciplinas, 2 trabalhos \(1 a fazer, 1 com nota\)/)).toBeInTheDocument();
    expect(screen.getByText('DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS')).toBeInTheDocument();
    expect(screen.getByText('Rogério Ramos')).toBeInTheDocument();
    expect(api.called('POST /api/lex/import')).toHaveLength(0); // nada é gravado sem confirmar

    await userEvent.click(screen.getByRole('button', { name: /Importar para o EduMind/ }));
    expect(await screen.findByRole('heading', { name: /Importado do LEX/ })).toBeInTheDocument();
    expect(screen.getByText(/2 disciplinas e 2 trabalhos lidos/)).toBeInTheDocument();
    expect(api.called('POST /api/lex/import')[0]!.body).toEqual(READING);
    expect(sessionStorage.getItem('edumind-lex-import')).toBeNull();
    expect(screen.getByRole('link', { name: 'Ver disciplinas' })).toHaveAttribute('href', '/disciplinas');
  });

  it('mostra o erro da API sem perder a leitura', async () => {
    store(READING);
    stubApi({
      'GET /api/config': CONFIG,
      'POST /api/lex/import': () => new Response(JSON.stringify({ error: { code: 'sync_running', message: 'Já existe uma sincronização em andamento.' } }), { status: 409 }),
    });
    renderWithProviders(<ImportLexPage />, { route: LEX_IMPORT_PATH, path: LEX_IMPORT_PATH });
    await userEvent.click(screen.getByRole('button', { name: /Importar para o EduMind/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe uma sincronização em andamento.');
    expect(sessionStorage.getItem('edumind-lex-import')).not.toBeNull();
  });

  it('descartar apaga a leitura; leitura quebrada avisa para clicar no favorito de novo', async () => {
    store(READING);
    stubApi({ 'GET /api/config': CONFIG });
    const { unmount } = renderWithProviders(<ImportLexPage />, { route: LEX_IMPORT_PATH, path: LEX_IMPORT_PATH });
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(sessionStorage.getItem('edumind-lex-import')).toBeNull();
    expect(screen.getByRole('heading', { name: /Traga suas disciplinas do LEX/ })).toBeInTheDocument();
    unmount();

    store({ courses: 'quebrado' });
    renderWithProviders(<ImportLexPage />, { route: LEX_IMPORT_PATH, path: LEX_IMPORT_PATH });
    expect(screen.getByRole('alert')).toHaveTextContent(/clique no favorito de novo/);
  });

  it('LEX sem disciplinas em andamento: avisa e não deixa importar', () => {
    store({ ...READING, courses: [] });
    stubApi({ 'GET /api/config': CONFIG });
    renderWithProviders(<ImportLexPage />, { route: LEX_IMPORT_PATH, path: LEX_IMPORT_PATH });
    expect(screen.getByRole('alert')).toHaveTextContent(/nenhuma disciplina em andamento/);
    expect(screen.getByRole('button', { name: /Importar para o EduMind/ })).toBeDisabled();
  });
});
