import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { fakeAssignment, fakeMessage, fakeThread, fakeTrack, jsonError, renderWithProviders, sseResponse, stubApi } from '../test/utils';
import { WorkPage } from './Work';

vi.mock('../app/auth', () => ({ useUser: () => ({ id: 1, name: 'Gustavo Peixoto' }) }));

const ISO = '2026-11-06T12:00:00.000Z';
const routes = (extra: Record<string, unknown> = {}) => ({
  'GET /api/assignments': { items: [fakeAssignment({ id: 1, title: 'Projeto G2', dueDate: '2026-11-10' })] },
  'GET /api/assignments/1/track': fakeTrack(),
  ...extra,
});
const open = () => renderWithProviders(<WorkPage />, { route: '/trabalhos/1', path: '/trabalhos/:id' });

describe('WorkPage (a trilha do trabalho)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-06T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('mostra o trabalho, o prazo e as sete etapas, com a primeira pendente em destaque', async () => {
    stubApi(routes());
    open();
    expect(await screen.findByRole('heading', { name: 'Projeto G2' })).toBeInTheDocument();
    expect(screen.getByText(/prazo 10\/11 \(em 4 dias\)/)).toBeInTheDocument();
    const stages = await screen.findAllByRole('heading', { level: 3 });
    expect(stages.map((h) => h.textContent)).toEqual([
      'Entender o enunciado', 'Descobrir o que falta saber', 'Aprender o que falta', 'Planejar', 'Fazer', 'Conferir antes de entregar', 'Entregar e fechar',
    ]);
    const current = document.querySelector('[aria-current="step"]')!;
    expect(current).toHaveTextContent('Entender o enunciado');
  });

  it('a etapa em andamento acompanha o progresso: com duas feitas, a terceira é a atual', async () => {
    stubApi(routes({ 'GET /api/assignments/1/track': fakeTrack({ done: 2 }) }));
    open();
    await screen.findByRole('heading', { name: 'Projeto G2' });
    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Aprender o que falta');
    expect(screen.getAllByText('Feita')).toHaveLength(2);
  });

  it('marcar como feita, pular e reabrir mandam o estado da etapa ao servidor', async () => {
    let track = fakeTrack();
    const api = stubApi(
      routes({
        'GET /api/assignments/1/track': () => track,
        'PUT /api/assignments/1/track/stages/1': (c: { body: { status: string } }) => ((track = fakeTrack({ done: c.body.status === 'feita' ? 1 : 0 })), track),
        'PUT /api/assignments/1/track/stages/2': () => track,
      }),
    );
    open();
    const first = within(await screen.findByRole('heading', { name: 'Entender o enunciado' }).then((h) => h.closest('li')!));
    await userEvent.click(first.getByRole('button', { name: /Marcar como feita/ }));
    await waitFor(() => expect(api.called('PUT /api/assignments/1/track/stages/1')).toHaveLength(1));
    expect(api.called('PUT /api/assignments/1/track/stages/1')[0]!.body).toEqual({ status: 'feita' });
    expect(await first.findByRole('button', { name: /Reabrir/ })).toBeInTheDocument();

    const second = within(screen.getByRole('heading', { name: 'Descobrir o que falta saber' }).closest('li')!);
    await userEvent.click(second.getByRole('button', { name: /Pular/ }));
    await waitFor(() => expect(api.called('PUT /api/assignments/1/track/stages/2')).toHaveLength(1));
    expect(api.called('PUT /api/assignments/1/track/stages/2')[0]!.body).toEqual({ status: 'pulada' });

    await userEvent.click(first.getByRole('button', { name: /Reabrir/ }));
    await waitFor(() => expect(api.called('PUT /api/assignments/1/track/stages/1')).toHaveLength(2));
    expect(api.called('PUT /api/assignments/1/track/stages/1')[1]!.body).toEqual({ status: 'pendente' });
  });

  it('fechar a etapa 7 antes das outras mostra o motivo que o servidor deu', async () => {
    stubApi(routes({ 'PUT /api/assignments/1/track/stages/7': jsonError(422, 'validation_error', 'Resolva (ou pule) as etapas anteriores antes de fechar a trilha.') }));
    open();
    const last = within((await screen.findByRole('heading', { name: 'Entregar e fechar' })).closest('li')!);
    await userEvent.click(last.getByRole('button', { name: /Marcar como feita/ }));
    expect(await screen.findByText('Resolva (ou pule) as etapas anteriores antes de fechar a trilha.')).toBeInTheDocument();
  });

  it('o enunciado só salva quando muda, e vai como está', async () => {
    const api = stubApi(routes({ 'PUT /api/assignments/1/track': fakeTrack({ brief: 'Entregue o DER.' }) }));
    open();
    const save = await screen.findByRole('button', { name: 'Salvar enunciado' });
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Enunciado'), 'Entregue o DER.');
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() => expect(api.called('PUT /api/assignments/1/track')).toHaveLength(1));
    expect(api.called('PUT /api/assignments/1/track')[0]!.body).toEqual({ brief: 'Entregue o DER.' });
    expect(await screen.findByText('Enunciado salvo.')).toBeInTheDocument();
  });

  it('a política da atividade: Orientar é a padrão e a troca vai ao servidor', async () => {
    const api = stubApi(routes({ 'PUT /api/assignments/1/track': fakeTrack({ policy: 'entender' }) }));
    open();
    const group = within(await screen.findByRole('group', { name: /O que o Tutor pode fazer/ }));
    expect(group.getByRole('radio', { name: /Orientar/ })).toBeChecked();
    await userEvent.click(group.getByRole('radio', { name: /Entender/ }));
    await waitFor(() => expect(api.called('PUT /api/assignments/1/track')).toHaveLength(1));
    expect(api.called('PUT /api/assignments/1/track')[0]!.body).toEqual({ policy: 'entender' });
  });

  it('o Registro do processo mostra só contagens e diz que é do aluno', async () => {
    stubApi(routes({ 'GET /api/assignments/1/track': fakeTrack({ record: { attempts: 2, hints: [1, 2, 0, 0, 0], refused: 1 } }) }));
    open();
    const box = within(await screen.findByRole('region', { name: 'Registro do processo' }));
    expect(box.getByText('2 tentativas mostradas')).toBeInTheDocument();
    expect(box.getByText('3 respostas do Tutor em modo trabalho')).toBeInTheDocument();
    expect(box.getByText(/1 pedido recusado/)).toBeInTheDocument();
    expect(box.getByText(/Este registro é seu\. Ninguém na faculdade o vê/)).toBeInTheDocument();
  });

  it('as etapas que acontecem na conversa levam o aluno até a caixa do Tutor ("Ir para a conversa")', async () => {
    stubApi(routes());
    open();
    const second = within(await screen.findByRole('heading', { name: 'Descobrir o que falta saber' }).then((h) => h.closest('li')!));
    expect(second.getByText(/acontece na conversa com o Tutor/)).toBeInTheDocument();
    await userEvent.click(second.getByRole('button', { name: 'Ir para a conversa' }));
    expect(screen.getByPlaceholderText(/Pergunte, ou cole o que você já fez/)).toHaveFocus();
    // as etapas que o aluno faz por conta própria não têm o atalho
    const first = within(screen.getByRole('heading', { name: 'Entender o enunciado' }).closest('li')!);
    expect(first.queryByRole('button', { name: 'Ir para a conversa' })).toBeNull();
  });

  it('o tipo da atividade: o app deduz pelo nome, o aluno corrige no seletor e "Pelo nome" desfaz', async () => {
    const api = stubApi(
      routes({
        'GET /api/assignments': { items: [fakeAssignment({ id: 1, title: 'Projeto G2', dueDate: '2026-11-10', kind: 'trabalho', kindInformed: false })] },
        'PATCH /api/assignments/1': (c: { body: { kind: string | null } }) => fakeAssignment({ id: 1, title: 'Projeto G2', kind: c.body.kind, kindInformed: c.body.kind !== null }),
      }),
    );
    open();
    const select = await screen.findByLabelText('Tipo da atividade');
    expect(select).toHaveValue('');
    expect(within(select).getByRole('option', { name: 'Pelo nome (Trabalho)' })).toBeInTheDocument();
    await userEvent.selectOptions(select, 'exercicio');
    await waitFor(() => expect(api.called('PATCH /api/assignments/1')).toHaveLength(1));
    expect(api.called('PATCH /api/assignments/1')[0]!.body).toEqual({ kind: 'exercicio' });
    await userEvent.selectOptions(select, '');
    await waitFor(() => expect(api.called('PATCH /api/assignments/1')).toHaveLength(2));
    expect(api.called('PATCH /api/assignments/1')[1]!.body).toEqual({ kind: null });
    expect(screen.queryByText('Isto é uma prova.')).not.toBeInTheDocument();
  });

  it('numa prova, avisa que a trilha é para trabalhos, leva ao Tutor com o pedido pronto e deixa corrigir ("Não é prova")', async () => {
    const api = stubApi(
      routes({
        'GET /api/assignments': { items: [fakeAssignment({ id: 1, title: 'Prova G1', dueDate: '2026-11-10', kind: 'prova' })] },
        'PATCH /api/assignments/1': () => fakeAssignment({ id: 1, title: 'Prova G1', kind: 'trabalho', kindInformed: true }),
      }),
    );
    open();
    expect(await screen.findByText('Isto é uma prova.')).toBeInTheDocument();
    const study = screen.getByRole('link', { name: 'Estudar para a prova com o Tutor' });
    const q = new URL(study.getAttribute('href')!, 'http://x').searchParams.get('q');
    expect(q).toContain('"Prova G1" de Banco de Dados');
    // a trilha continua aberta: o nome pode enganar
    expect(screen.getByRole('heading', { name: 'Entender o enunciado' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Não é prova' }));
    await waitFor(() => expect(api.called('PATCH /api/assignments/1')).toHaveLength(1));
    expect(api.called('PATCH /api/assignments/1')[0]!.body).toEqual({ kind: 'trabalho' });
  });

  it('trabalho que não existe: orienta a voltar para a lista', async () => {
    stubApi(routes({ 'GET /api/assignments': { items: [] } }));
    open();
    expect(await screen.findByText('Trabalho não encontrado')).toBeInTheDocument();
  });

  it('trabalho que já foi entregue avisa que a trilha é só para consulta', async () => {
    stubApi(routes({ 'GET /api/assignments': { items: [fakeAssignment({ id: 1, title: 'Projeto G2', status: 'entregue' })] } }));
    open();
    expect(await screen.findByText(/não está mais a fazer/)).toBeInTheDocument();
  });
});

describe('WorkChat (o Tutor em modo trabalho, junto da trilha)', () => {
  const turn = (answer: string) => (): Response =>
    sseResponse([
      { event: 'user', data: fakeMessage({ id: 10, threadId: 7, role: 'user', content: 'x', createdAt: ISO }) },
      { event: 'token', data: { t: answer } },
      { event: 'done', data: fakeMessage({ id: 11, threadId: 7, role: 'assistant', content: answer, createdAt: ISO }) },
    ]);

  it('a conversa abre no primeiro envio: cria a conversa do trabalho e manda a mensagem como "conversar"', async () => {
    let saved: unknown[] = [];
    const api = stubApi(
      routes({
        'POST /api/assignments/1/thread': fakeThread({ id: 7, assignmentId: 1 }),
        'POST /api/chats/7/messages': () => {
          saved = [
            fakeMessage({ id: 10, threadId: 7, role: 'user', content: 'Por onde começo?', createdAt: ISO }),
            fakeMessage({ id: 11, threadId: 7, role: 'assistant', content: 'Pense no conceito central.', createdAt: ISO }),
          ];
          return turn('Pense no conceito central.')();
        },
        'GET /api/chats/7/messages': () => ({ thread: fakeThread({ id: 7, assignmentId: 1 }), items: saved }),
      }),
    );
    open();
    await userEvent.type(await screen.findByLabelText('Sua mensagem sobre o trabalho'), 'Por onde começo?');
    await userEvent.click(screen.getByRole('button', { name: 'Perguntar' }));
    expect(await screen.findByText('Pense no conceito central.')).toBeInTheDocument();
    expect(api.called('POST /api/assignments/1/thread')).toHaveLength(1);
    expect(api.called('POST /api/chats/7/messages')[0]!.body).toMatchObject({ content: 'Por onde começo?', intent: 'conversar' });
  });

  it('"Mostrar minha tentativa" e "Preciso de mais ajuda" mandam a intenção certa', async () => {
    const api = stubApi(
      routes({
        'GET /api/assignments/1/track': fakeTrack({ threadId: 7 }),
        'GET /api/chats/7/messages': { thread: fakeThread({ id: 7, assignmentId: 1 }), items: [] },
        'POST /api/chats/7/messages': turn('Comentei.'),
      }),
    );
    open();
    const box = await screen.findByLabelText('Sua mensagem sobre o trabalho');
    await userEvent.type(box, 'Meu rascunho da introdução');
    await userEvent.click(screen.getByRole('button', { name: /Mostrar minha tentativa/ }));
    await waitFor(() => expect(api.called('POST /api/chats/7/messages')).toHaveLength(1));
    expect(api.called('POST /api/chats/7/messages')[0]!.body).toMatchObject({ content: 'Meu rascunho da introdução', intent: 'tentativa' });

    await userEvent.click(await screen.findByRole('button', { name: /Preciso de mais ajuda/ }));
    await waitFor(() => expect(api.called('POST /api/chats/7/messages')).toHaveLength(2));
    expect(api.called('POST /api/chats/7/messages')[1]!.body).toMatchObject({ content: 'Preciso de mais ajuda.', intent: 'mais_ajuda' });
    expect(api.called('POST /api/assignments/1/thread')).toHaveLength(0); // a conversa já existia
  });

  it('mostra o degrau da Escada de dicas em que o Tutor está, e no último degrau bloqueia pedir mais', async () => {
    stubApi(routes({ 'GET /api/assignments/1/track': fakeTrack({ hintLevel: 2 }) }));
    const { unmount } = open();
    const ladder = await screen.findByRole('status', { name: /Escada de dicas: degrau 3 de 5, Passo parcial/ });
    expect(ladder).toHaveTextContent('Passo parcial');
    unmount();

    stubApi(routes({ 'GET /api/assignments/1/track': fakeTrack({ hintLevel: 4 }) }));
    open();
    expect(await screen.findByRole('button', { name: /Preciso de mais ajuda/ })).toBeDisabled();
  });

  it('política Sem IA: sem caixa de mensagem, só o aviso', async () => {
    stubApi(routes({ 'GET /api/assignments/1/track': fakeTrack({ policy: 'sem_ia' }) }));
    open();
    const chat = within(await screen.findByRole('region', { name: 'Conversa com o Tutor sobre este trabalho' }));
    expect(await chat.findByText(/O Tutor não responde sobre esta atividade/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Sua mensagem sobre o trabalho')).not.toBeInTheDocument();
  });

  it('erro do Tutor aparece na conversa, com "Tentar de novo"', async () => {
    stubApi(
      routes({
        'GET /api/assignments/1/track': fakeTrack({ threadId: 7 }),
        'GET /api/chats/7/messages': { thread: fakeThread({ id: 7, assignmentId: 1 }), items: [] },
        'POST /api/chats/7/messages': () => sseResponse([{ event: 'error', data: { code: 'ai_unavailable', message: 'O Tutor não conseguiu responder agora.' } }]),
      }),
    );
    open();
    await userEvent.type(await screen.findByLabelText('Sua mensagem sobre o trabalho'), 'Oi');
    await userEvent.click(screen.getByRole('button', { name: 'Perguntar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('O Tutor não conseguiu responder agora.');
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });
});
