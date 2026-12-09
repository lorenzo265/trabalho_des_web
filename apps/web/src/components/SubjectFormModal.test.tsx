import type { Subject } from '@edumind/contracts';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { fakeSubject, renderWithProviders, stubApi } from '../test/utils';
import { SubjectFormModal } from './SubjectFormModal';

describe('SubjectFormModal: disciplina do LEX', () => {
  const subjectOf = (over: Record<string, unknown>) => fakeSubject(over) as unknown as Subject;
  const lexSubject = subjectOf({ id: 4, name: 'Redes', source: 'scraper', officialName: 'Redes de Computadores II', alias: 'Redes', professor: 'Prof. Ana', room: null });

  it('mostra o nome no LEX, deixa o professor só para leitura e edita o apelido (sem mandar nome nem professor)', async () => {
    const api = stubApi({ 'PATCH /api/subjects/4': (c) => ({ ...lexSubject, ...(c.body as object) }) });
    const onClose = vi.fn();
    renderWithProviders(<SubjectFormModal subject={lexSubject} onClose={onClose} />);

    expect(screen.getByText('Redes de Computadores II')).toBeInTheDocument();
    expect(screen.queryByLabelText('Nome da disciplina')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Professor / instrutor')).toBeDisabled();
    const alias = screen.getByLabelText('Apelido');
    expect(alias).toHaveValue('Redes');

    await userEvent.clear(alias);
    await userEvent.type(alias, '  Redes II ');
    await userEvent.type(screen.getByLabelText('Local da aula'), 'Lab 3');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const body = api.called('PATCH /api/subjects/4')[0]!.body as Record<string, unknown>;
    expect(body).toMatchObject({ alias: 'Redes II', room: 'Lab 3' });
    expect(body).not.toHaveProperty('name');
    expect(body).not.toHaveProperty('professor');
  });

  it('apelido vazio limpa (manda null); disciplina manual continua editando o nome', async () => {
    const api = stubApi({ 'PATCH /api/subjects/4': lexSubject, 'PATCH /api/subjects/5': fakeSubject({ id: 5 }) });
    const first = renderWithProviders(<SubjectFormModal subject={lexSubject} onClose={() => undefined} />);
    await userEvent.clear(screen.getByLabelText('Apelido'));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.called('PATCH /api/subjects/4')).toHaveLength(1));
    expect(api.called('PATCH /api/subjects/4')[0]!.body).toMatchObject({ alias: null });
    first.unmount();

    renderWithProviders(<SubjectFormModal subject={subjectOf({ id: 5 })} onClose={() => undefined} />);
    expect(screen.getByLabelText('Nome da disciplina')).toHaveValue('Banco de Dados');
    expect(screen.queryByLabelText('Apelido')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Professor / instrutor')).toBeEnabled();
  });
});
