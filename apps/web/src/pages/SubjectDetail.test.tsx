import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeSubject, renderWithProviders, stubApi } from '../test/utils';
import { SubjectDetailPage } from './SubjectDetail';

const lex = { source: 'scraper', officialName: 'Redes de Computadores II', alias: 'Redes', name: 'Redes' };

const open = (subject: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
  const api = stubApi({
    'GET /api/subjects/1': fakeSubject({ id: 1, ...subject }),
    'GET /api/subjects/1/topics': { items: [] },
    'PATCH /api/subjects/1': (c) => fakeSubject({ id: 1, ...subject, ...(c.body as object) }),
    ...extra,
  });
  renderWithProviders(<SubjectDetailPage />, { route: '/disciplinas/1', path: '/disciplinas/:id' });
  return api;
};

describe('SubjectDetailPage: ocultar em vez de excluir', () => {
  it('disciplina do LEX: oferece "Ocultar" (nunca "Excluir"), manda hidden e volta para a lista', async () => {
    const api = open(lex);
    await screen.findByRole('heading', { name: 'Redes' });
    expect(screen.queryByRole('button', { name: 'Excluir disciplina' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar disciplina' }));
    await waitFor(() => expect(api.called('PATCH /api/subjects/1')[0]!.body).toEqual({ hidden: true }));
    expect(await screen.findByText(/Disciplina oculta/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/disciplinas'));
    expect(api.called('DELETE /api/subjects/1')).toHaveLength(0);
  });

  it('disciplina oculta: avisa e mostra "Mostrar de novo"', async () => {
    const api = open({ ...lex, hiddenAt: '2026-11-05T12:00:00.000Z' });
    expect(await screen.findByText(/Esta disciplina está oculta/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ocultar disciplina' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Mostrar de novo/ }));
    await waitFor(() => expect(api.called('PATCH /api/subjects/1')[0]!.body).toEqual({ hidden: false }));
  });

  it('disciplina manual e a de período anterior continuam com "Excluir"', async () => {
    const manual = open({ name: 'Inglês' });
    await screen.findByRole('heading', { name: 'Inglês' });
    expect(screen.getByRole('button', { name: 'Excluir disciplina' })).toBeInTheDocument();
    expect(manual.called('PATCH /api/subjects/1')).toHaveLength(0);
  });

  it('período anterior (o LEX parou de trazer) também pode ser excluída', async () => {
    open({ ...lex, leftLexAt: '2026-10-01T12:00:00.000Z' });
    await screen.findByRole('heading', { name: 'Redes' });
    expect(screen.getByRole('button', { name: 'Excluir disciplina' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ocultar disciplina' })).not.toBeInTheDocument();
  });
});
