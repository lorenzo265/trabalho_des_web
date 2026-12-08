import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeAnswers, fakeProfile, fakeSubject, renderWithProviders, stubApi } from '../test/utils';
import { StudyDiagnosticPage } from './StudyDiagnostic';

const SUBJECTS = { items: [fakeSubject({ id: 1, name: 'Banco de Dados' }), fakeSubject({ id: 2, name: 'Redes' })] };
const open = () => renderWithProviders(<StudyDiagnosticPage />, { route: '/plano/diagnostico', path: '/plano/diagnostico' });
const next = () => screen.getByRole('button', { name: /Próximo/ });
const pick = (group: string, option: string) => userEvent.click(screen.getByRole('group', { name: group }).querySelector(`input[value="${option}"]`)!);

describe('StudyDiagnosticPage', () => {
  it('percorre as 4 etapas, só avança com as respostas e salva o diagnóstico', async () => {
    const api = stubApi({
      'GET /api/study-profile': { answers: null, profile: null, updatedAt: null },
      'GET /api/subjects': SUBJECTS,
      'PUT /api/study-profile': (c) => ({ answers: c.body, profile: fakeProfile(), updatedAt: '2026-11-06T12:00:00.000Z' }),
    });
    open();
    expect(await screen.findByText(/não medem/)).toBeInTheDocument();
    expect(screen.getByText(/Etapa 1 de 4/)).toBeInTheDocument();
    expect(next()).toBeDisabled();

    // Etapa 1: rotina
    await userEvent.click(screen.getByLabelText('Cerca de 8 horas'));
    await userEvent.click(screen.getByLabelText('Ter'));
    await userEvent.click(screen.getByLabelText('Qui'));
    await userEvent.click(screen.getByLabelText('Noite'));
    expect(next()).toBeDisabled();
    await userEvent.click(screen.getByLabelText('Uns 45 minutos'));
    await userEvent.click(next());

    // Etapa 2: hábitos (estratégias são opcionais)
    expect(screen.getByText(/Etapa 2 de 4/)).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Releio o caderno ou o livro'));
    await userEvent.click(screen.getByLabelText('Faço resumos'));
    await userEvent.click(screen.getByLabelText('Faço resumos')); // desmarca
    await userEvent.click(screen.getByLabelText('Na véspera'));
    await userEvent.click(screen.getByLabelText('Quando, ao reler, tudo parece familiar'));
    await userEvent.click(next());

    // Etapa 3: trabalhos e provas
    await pick('Quando você costuma começar os trabalhos?', 'perto_do_prazo');
    await pick('Como você costuma ficar nas provas?', 'muito_ansioso');
    await pick('O que mais atrapalha seus estudos?', 'celular');
    await userEvent.click(next());

    // Etapa 4: matérias e objetivo (difíceis são as disciplinas do aluno)
    await userEvent.click(screen.getByLabelText('Redes'));
    await pick('De que jeito você prefere praticar?', 'flashcards');
    await pick('Qual é o seu principal objetivo neste semestre?', 'subir_media');
    await userEvent.click(screen.getByRole('button', { name: /Ver meu plano/ }));

    await waitFor(() => expect(api.called('PUT /api/study-profile')).toHaveLength(1));
    expect(api.called('PUT /api/study-profile')[0]!.body).toEqual({
      weeklyHours: 8,
      days: [2, 4],
      period: 'noite',
      focus: 'longo',
      strategies: ['reler'],
      examPrep: 'vespera',
      selfCheck: 'familiar',
      assignmentStart: 'perto_do_prazo',
      anxiety: 'muito_ansioso',
      distraction: 'celular',
      hardSubjects: [2],
      practice: 'flashcards',
      goal: 'subir_media',
    });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/plano$/));
  });

  it('refazer: começa com as respostas anteriores e permite avançar direto', async () => {
    stubApi({
      'GET /api/study-profile': { answers: fakeAnswers({ days: [1, 3] }), profile: fakeProfile(), updatedAt: '2026-11-06T12:00:00.000Z' },
      'GET /api/subjects': SUBJECTS,
    });
    open();
    expect(await screen.findByLabelText('Cerca de 8 horas')).toBeChecked();
    expect(screen.getByLabelText('Seg')).toBeChecked();
    expect(screen.getByLabelText('Ter')).not.toBeChecked();
    expect(next()).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: /Cancelar/ }));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/plano$/);
  });
});
