import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeLesson, fakeSubject, renderWithProviders, stubApi } from '../test/utils';
import { SubjectDetailPage } from './SubjectDetail';

const routes = (lessons: unknown[]) => ({
  'GET /api/subjects/1': fakeSubject({ id: 1 }),
  'GET /api/subjects/1/topics': { items: [] },
  'GET /api/lessons': { items: lessons },
  'GET /api/assignments': { items: [] },
});

const render = () => renderWithProviders(<SubjectDetailPage />, { route: '/disciplinas/1', path: '/disciplinas/:id' });

describe('SubjectDetailPage: abas', () => {
  it('sem aulas (ADR 0004) não há a aba Aulas', async () => {
    stubApi(routes([]));
    render();
    const tabs = within(await screen.findByRole('tablist'));
    expect(await tabs.findByRole('tab', { name: /Tópicos/ })).toBeInTheDocument();
    expect(tabs.getByRole('tab', { name: /Trabalhos/ })).toBeInTheDocument();
    expect(tabs.getByRole('tab', { name: /Materiais/ })).toBeInTheDocument();
    expect(tabs.queryByRole('tab', { name: /Aulas/ })).not.toBeInTheDocument();
  });

  it('com aulas, a aba Aulas aparece e lista as da disciplina', async () => {
    stubApi(routes([fakeLesson({ topic: 'Joins' })]));
    render();
    await userEvent.click(await screen.findByRole('tab', { name: /Aulas/ }));
    expect(await screen.findByText('Joins')).toBeInTheDocument();
  });
});
