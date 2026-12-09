import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useGoals, useLessons, useStudyPlan, useWeekStats } from '../lib/queries';
import { fakeGoal, fakeUser, fakeLesson, fakeMessage, fakePlan, fakeProposal, fakeSubject, fakeThread, fakeWeekStats, jsonError, renderWithProviders, sseResponse, stubApi } from '../test/utils';
import { TutorPage } from './Tutor';

let currentUser = fakeUser();
vi.mock('../app/auth', () => ({ useUser: () => currentUser }));
beforeEach(() => {
  currentUser = fakeUser();
});

const CONFIG = { appName: 'EduMind', aiMode: 'demo', aiProvider: 'demonstração', googleEnabled: false, scraperSource: 'mock' };
const base = (extra: Record<string, unknown> = {}) => ({
  'GET /api/config': CONFIG,
  'GET /api/subjects': { items: [fakeSubject({ id: 1, name: 'Banco de Dados' }), fakeSubject({ id: 2, name: 'Redes' })] },
  'GET /api/chats': { items: [] },
  ...extra,
});
const open = (route = '/tutor') => renderWithProviders(<TutorPage />, { route, path: '/tutor/:threadId?' });
const composer = () => screen.getByLabelText('Sua dúvida');

describe('TutorPage — conversa nova', () => {
  it('mostra as boas-vindas, o aviso de modo demonstração e preenche a sugestão ao clicar', async () => {
    stubApi(base());
    open();
    expect(await screen.findByText('Olá! Sou o seu Professor Tutor')).toBeInTheDocument();
    const banner = await screen.findByText(/Modo demonstração/);
    expect(banner).toBeInTheDocument();
    // o aviso cita as variáveis certas (a chave do Claude tem nome próprio) e, em demonstração, nada sai do servidor
    expect(banner.closest('.demo-banner')).toHaveTextContent('TUTOR_ANTHROPIC_API_KEY');
    expect(banner.closest('.demo-banner')).toHaveTextContent('OPENROUTER_API_KEY');
    expect(banner.closest('.demo-banner')).not.toHaveTextContent(/(^|[^_])ANTHROPIC_API_KEY/);
    expect(screen.queryByText('O que o Tutor envia ao serviço de IA')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Explique com um exemplo simples' }));
    expect(composer()).toHaveValue('Explique com um exemplo simples');
  });

  it('vindo do Plano de estudos (?q=), o pedido já aparece escrito para o aluno revisar e enviar', async () => {
    stubApi(base());
    open(`/tutor?subject=2&q=${encodeURIComponent('Me faça 3 perguntas sobre "TCP", uma de cada vez.')}`);
    expect(composer()).toHaveValue('Me faça 3 perguntas sobre "TCP", uma de cada vez.');
    await waitFor(() => expect(screen.getByLabelText('Disciplina da conversa')).toHaveValue('2'));
  });

  it('sem texto, o botão de enviar fica desabilitado', async () => {
    stubApi(base());
    open();
    const send = await screen.findByRole('button', { name: 'Enviar pergunta' });
    expect(send).toBeDisabled();
    await userEvent.type(composer(), '   ');
    expect(send).toBeDisabled();
    await userEvent.type(composer(), 'Oi');
    expect(send).toBeEnabled();
  });

  it('o seletor oferece conversa geral e as disciplinas; ?subject= já vem escolhido', async () => {
    stubApi(base());
    open('/tutor?subject=2');
    const select = await screen.findByLabelText('Disciplina da conversa');
    await waitFor(() => expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Conversa geral', 'Banco de Dados', 'Redes']));
    await waitFor(() => expect(select).toHaveValue('2'));
    expect(screen.getByText(/Vamos estudar Redes/)).toBeInTheDocument();
  });

  it('primeira pergunta: cria a conversa, vai para /tutor/:id e mostra a resposta em streaming', async () => {
    let sent = false;
    const api = stubApi(
      base({
        'POST /api/chats': fakeThread({ id: 5, subjectId: 2, subjectName: 'Redes', title: null }),
        'GET /api/chats/5/messages': () => ({
          thread: fakeThread({ id: 5, subjectId: 2, subjectName: 'Redes', title: 'Como funciona o TCP?' }),
          items: sent
            ? [fakeMessage({ id: 10, threadId: 5, role: 'user', content: 'Como funciona o TCP?' }), fakeMessage({ id: 11, threadId: 5, role: 'assistant', content: 'O TCP abre a conexão com **três passos**.' })]
            : [],
        }),
        'POST /api/chats/5/messages': () => {
          sent = true;
          return sseResponse([
            { event: 'user', data: fakeMessage({ id: 10, threadId: 5, role: 'user', content: 'Como funciona o TCP?' }) },
            { event: 'token', data: { t: 'O TCP abre a conexão ' } },
            { event: 'token', data: { t: 'com **três passos**.' } },
            { event: 'done', data: fakeMessage({ id: 11, threadId: 5, role: 'assistant', content: 'O TCP abre a conexão com **três passos**.' }) },
          ]);
        },
      }),
    );
    open('/tutor?subject=2');
    await waitFor(() => expect(screen.getByLabelText('Disciplina da conversa')).toHaveValue('2'));
    await userEvent.type(composer(), 'Como funciona o TCP?');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar pergunta' }));

    // cria a conversa com a disciplina escolhida e navega para ela
    await waitFor(() => expect(api.called('POST /api/chats')).toHaveLength(1));
    expect(api.called('POST /api/chats')[0]!.body).toEqual({ subjectId: 2, title: null });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tutor/5'));

    // envia a pergunta (com a data local, para o Tutor saber o que é "hoje")
    await waitFor(() => expect(api.called('POST /api/chats/5/messages')).toHaveLength(1));
    expect(api.called('POST /api/chats/5/messages')[0]!.body).toMatchObject({ content: 'Como funciona o TCP?' });
    expect((api.called('POST /api/chats/5/messages')[0]!.body as { today: string }).today).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // resposta renderizada como Markdown (negrito vira <strong>) e a caixa de texto esvazia
    const strong = await screen.findByText('três passos');
    expect(strong.tagName).toBe('STRONG');
    expect(screen.getAllByText('Como funciona o TCP?').length).toBeGreaterThan(0);
    expect(composer()).toHaveValue('');
  });

  it('Enter envia; Shift+Enter só quebra a linha', async () => {
    const api = stubApi(
      base({
        'POST /api/chats': fakeThread({ id: 6, title: null }),
        'GET /api/chats/6/messages': { thread: fakeThread({ id: 6 }), items: [] },
        'POST /api/chats/6/messages': () => sseResponse([{ event: 'done', data: fakeMessage({ id: 2, threadId: 6, role: 'assistant', content: 'ok' }) }]),
      }),
    );
    open();
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'linha 1{Shift>}{Enter}{/Shift}linha 2');
    expect(composer()).toHaveValue('linha 1\nlinha 2');
    expect(api.called('POST /api/chats')).toHaveLength(0);
    await userEvent.type(composer(), '{Enter}');
    await waitFor(() => expect(api.called('POST /api/chats/6/messages')).toHaveLength(1));
    expect(api.called('POST /api/chats/6/messages')[0]!.body).toMatchObject({ content: 'linha 1\nlinha 2' });
  });
});

describe('TutorPage — falhas e interrupção', () => {
  const failing = (events: Parameters<typeof sseResponse>[0]) =>
    base({
      'GET /api/chats/3/messages': { thread: fakeThread({ id: 3 }), items: [] },
      'POST /api/chats/3/messages': () => sseResponse(events),
    });

  it('erro da IA aparece como alerta; "Tentar de novo" reenvia e "Dispensar" some com a mensagem', async () => {
    const api = stubApi(failing([{ event: 'error', data: { code: 'ai_unavailable', message: 'O Professor Tutor não conseguiu responder agora.' } }]));
    open('/tutor/3');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'Oi{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('O Professor Tutor não conseguiu responder agora.');

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(api.called('POST /api/chats/3/messages')).toHaveLength(2));
    expect(api.called('POST /api/chats/3/messages')[1]!.body).toMatchObject({ content: 'Oi' });

    await userEvent.click(await screen.findByRole('button', { name: 'Dispensar' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('recusa no meio da resposta: o texto parcial sai da tela e fica só o aviso (nada que pareça resposta completa)', async () => {
    const api = stubApi(
      failing([
        { event: 'user', data: fakeMessage({ id: 40, threadId: 3, role: 'user', content: 'Oi' }) },
        { event: 'token', data: { t: 'Começo da explicação que será descartada' } },
        { event: 'error', data: { code: 'ai_refused', message: 'O Professor Tutor não pode ajudar com esse pedido.' } },
      ]),
    );
    open('/tutor/3');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'Oi{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('O Professor Tutor não pode ajudar com esse pedido.');
    expect(screen.queryByText(/Começo da explicação/)).not.toBeInTheDocument();
    // sem resposta em andamento: o campo volta a aceitar uma nova pergunta
    expect(screen.getByRole('button', { name: 'Enviar pergunta' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Parar resposta' })).not.toBeInTheDocument();
    expect(api.called('POST /api/chats/3/messages')).toHaveLength(1);
  });

  it('o texto parcial também não volta se o aluno tenta de novo e a resposta falha de novo', async () => {
    stubApi(
      failing([
        { event: 'token', data: { t: 'Parte da resposta' } },
        { event: 'error', data: { code: 'ai_truncated', message: 'A resposta ficou longa demais e foi cortada.' } },
      ]),
    );
    open('/tutor/3');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'Oi{Enter}');
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A resposta ficou longa demais e foi cortada.');
    expect(screen.queryByText('Parte da resposta')).not.toBeInTheDocument();
  });

  it('conexão que acaba no meio da resposta, sem "done" nem "error", também vira aviso (não deixa texto pela metade)', async () => {
    stubApi(failing([{ event: 'token', data: { t: 'Metade de uma resposta' } }]));
    open('/tutor/3');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'Oi{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('A resposta foi interrompida antes do fim.');
    expect(screen.queryByText('Metade de uma resposta')).not.toBeInTheDocument();
  });

  it('limite do servidor (429) antes de abrir o stream também vira mensagem amigável', async () => {
    stubApi(
      base({
        'GET /api/chats/3/messages': { thread: fakeThread({ id: 3 }), items: [] },
        'POST /api/chats/3/messages': jsonError(429, 'stream_busy', 'Aguarde o Professor Tutor terminar a resposta anterior.'),
      }),
    );
    open('/tutor/3');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'Oi{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Aguarde o Professor Tutor terminar a resposta anterior.');
  });

  it('"Parar" interrompe a resposta e libera o campo para uma nova pergunta', async () => {
    const api = stubApi(
      base({
        'GET /api/chats/3/messages': { thread: fakeThread({ id: 3 }), items: [] },
        'POST /api/chats/3/messages': () => sseResponse([{ event: 'token', data: { t: 'Vou explicar…' } }], { hang: true }),
      }),
    );
    open('/tutor/3');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'Explique{Enter}');
    const stop = await screen.findByRole('button', { name: 'Parar resposta' });
    expect(await screen.findByText('Vou explicar…')).toBeInTheDocument();
    await userEvent.click(stop);
    expect(await screen.findByRole('button', { name: 'Enviar pergunta' }, { timeout: 2000 })).toBeInTheDocument();
    expect(api.called('POST /api/chats/3/messages')).toHaveLength(1);
  });
});

describe('TutorPage — aviso do que vai ao serviço de IA', () => {
  it.each([
    ['anthropic', 'Anthropic (Claude)'],
    ['openrouter', 'OpenRouter: meta/modelo-x'],
  ])('com a IA real (%s) o aviso cita o provedor pelo nome e lista o que é enviado', async (aiMode, aiProvider) => {
    stubApi(base({ 'GET /api/config': { ...CONFIG, aiMode, aiProvider } }));
    open();
    const summary = await screen.findByText('O que o Tutor envia ao serviço de IA');
    const notice = summary.closest('details')!;
    expect(notice).toHaveTextContent(`envia ao serviço de IA (${aiProvider})`);
    expect(notice).toHaveTextContent(/seus trabalhos com prazos e notas/);
    expect(notice).toHaveTextContent(/o resultado do seu diagnóstico de estudo/);
    expect(notice).toHaveTextContent(/trechos dos materiais/);
    expect(notice).toHaveTextContent(/e-mail, seu sobrenome e sua senha não são enviados/);
    expect(screen.queryByText(/Modo demonstração/)).not.toBeInTheDocument();
  });

  it('só o Claude recebe a lista de ids das propostas; o OpenRouter não', async () => {
    stubApi(base({ 'GET /api/config': { ...CONFIG, aiMode: 'openrouter', aiProvider: 'OpenRouter: meta/modelo-x' } }));
    open();
    const notice = (await screen.findByText('O que o Tutor envia ao serviço de IA')).closest('details')!;
    expect(notice).not.toHaveTextContent(/metas dos próximos dias/);
  });
});

describe('TutorPage — trechos dos materiais no aviso', () => {
  it('o interruptor está no aviso e, ligado, a lista inclui os trechos', async () => {
    stubApi(base({ 'GET /api/config': { ...CONFIG, aiMode: 'anthropic', aiProvider: 'Anthropic (Claude)' } }));
    open();
    const notice = (await screen.findByText('O que o Tutor envia ao serviço de IA')).closest('details')!;
    expect(within(notice).getByRole('checkbox', { name: /trechos dos meus materiais/i })).toBeChecked();
    expect(notice).toHaveTextContent(/trechos dos materiais da disciplina/);
  });

  it('com os trechos desligados o aviso não os lista', async () => {
    currentUser = fakeUser({ aiShareMaterials: false });
    stubApi(base({ 'GET /api/config': { ...CONFIG, aiMode: 'anthropic', aiProvider: 'Anthropic (Claude)' } }));
    open();
    const notice = (await screen.findByText('O que o Tutor envia ao serviço de IA')).closest('details')!;
    expect(within(notice).getByRole('checkbox', { name: /trechos dos meus materiais/i })).not.toBeChecked();
    expect(notice).not.toHaveTextContent(/trechos dos materiais da disciplina/);
  });

  it('desligar o interruptor manda o PATCH /me', async () => {
    const api = stubApi(base({ 'GET /api/config': { ...CONFIG, aiMode: 'anthropic', aiProvider: 'Anthropic (Claude)' }, 'PATCH /api/me': () => ({ user: fakeUser({ aiShareMaterials: false }) }) }));
    open();
    const notice = (await screen.findByText('O que o Tutor envia ao serviço de IA')).closest('details')!;
    await userEvent.click(within(notice).getByRole('checkbox'));
    await waitFor(() => expect(api.called('PATCH /api/me')).toHaveLength(1));
    expect(api.called('PATCH /api/me')[0]!.body).toEqual({ aiShareMaterials: false });
  });

  it('em demonstração não há aviso nem interruptor no Tutor (nada sai do servidor)', async () => {
    stubApi(base());
    open();
    await screen.findByText(/Modo demonstração/);
    expect(screen.queryByRole('checkbox', { name: /trechos dos meus materiais/i })).not.toBeInTheDocument();
  });
});

describe('TutorPage — teto diário (restam N perguntas hoje)', () => {
  const REAL = { 'GET /api/config': { ...CONFIG, aiMode: 'anthropic', aiProvider: 'Anthropic (Claude)' } };

  it('com IA real mostra quantas perguntas restam hoje', async () => {
    stubApi(base({ ...REAL, 'GET /api/chats/quota': { limit: 30, remaining: 28 } }));
    open();
    expect(await screen.findByText('Restam 28 perguntas hoje.')).toBeInTheDocument();
  });

  it('no singular, e sem alarme enquanto sobra', async () => {
    stubApi(base({ ...REAL, 'GET /api/chats/quota': { limit: 30, remaining: 1 } }));
    open();
    expect(await screen.findByText('Resta 1 pergunta hoje.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar pergunta' })).toBeDisabled(); // sem texto
  });

  it('esgotado: diz que acabou e não deixa enviar', async () => {
    stubApi(base({ ...REAL, 'GET /api/chats/quota': { limit: 30, remaining: 0 } }));
    open();
    expect(await screen.findByText(/Você usou as 30 perguntas de hoje/)).toBeInTheDocument();
    await userEvent.type(composer(), 'Oi');
    expect(screen.getByRole('button', { name: 'Enviar pergunta' })).toBeDisabled();
  });

  it('em demonstração não há teto: não mostra nada e nem pergunta ao servidor', async () => {
    const api = stubApi(base());
    open();
    await screen.findByText(/Modo demonstração/);
    expect(screen.queryByText(/perguntas? hoje/)).not.toBeInTheDocument();
    expect(api.called('GET /api/chats/quota')).toHaveLength(0);
  });

  it('depois de cada pergunta o número é recarregado', async () => {
    let remaining = 12;
    const api = stubApi(
      base({
        ...REAL,
        'GET /api/chats/quota': () => ({ limit: 30, remaining }),
        'GET /api/chats/3/messages': { thread: fakeThread({ id: 3 }), items: [] },
        'POST /api/chats/3/messages': () => {
          remaining = 11;
          return sseResponse([
            { event: 'token', data: { t: 'Claro.' } },
            { event: 'done', data: fakeMessage({ id: 11, threadId: 3, role: 'assistant', content: 'Claro.' }) },
          ]);
        },
      }),
    );
    open('/tutor/3');
    expect(await screen.findByText('Restam 12 perguntas hoje.')).toBeInTheDocument();
    await userEvent.type(composer(), 'Explique{Enter}');
    expect(await screen.findByText('Restam 11 perguntas hoje.')).toBeInTheDocument();
    expect(api.called('POST /api/chats/3/messages')).toHaveLength(1);
  });

  it('se o servidor barrar (429), a mensagem amigável aparece e o número é recarregado', async () => {
    let remaining = 1;
    stubApi(
      base({
        ...REAL,
        'GET /api/chats/quota': () => ({ limit: 30, remaining }),
        'GET /api/chats/3/messages': { thread: fakeThread({ id: 3 }), items: [] },
        'POST /api/chats/3/messages': () => {
          remaining = 0;
          return jsonError(429, 'ai_daily_limit', 'Você usou as 30 perguntas de hoje ao Professor Tutor. Ele volta a responder em cerca de 24 h.');
        },
      }),
    );
    open('/tutor/3');
    await screen.findByText('Resta 1 pergunta hoje.');
    await userEvent.type(composer(), 'Explique{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Você usou as 30 perguntas de hoje ao Professor Tutor. Ele volta a responder em cerca de 24 h.');
    await waitFor(() => expect(screen.getAllByText(/Você usou as 30 perguntas de hoje/).length).toBeGreaterThan(1));
  });
});

describe('TutorPage — conversa existente e histórico', () => {
  const threads = {
    items: [
      fakeThread({ id: 3, title: 'O que é normalização?', subjectName: 'Banco de Dados' }),
      fakeThread({ id: 4, title: 'Dúvida geral', subjectId: null, subjectName: null, subjectColor: null }),
    ],
  };

  it('abre a conversa: mensagens do aluno em texto, do Tutor em Markdown, e o contexto da disciplina', async () => {
    stubApi(
      base({
        'GET /api/chats': threads,
        'GET /api/chats/3/messages': {
          thread: threads.items[0],
          items: [fakeMessage({ id: 1, role: 'user', content: 'O que é normalização?' }), fakeMessage({ id: 2, role: 'assistant', content: 'Normalizar é **organizar** as tabelas.\n\n- 1FN\n- 2FN' })],
        },
      }),
    );
    open('/tutor/3');
    expect(await screen.findByText('Contexto: Banco de Dados')).toBeInTheDocument();
    expect((await screen.findByText('organizar')).tagName).toBe('STRONG');
    expect(screen.getAllByRole('listitem').some((li) => li.textContent === '1FN')).toBe(true);
    expect(screen.getByText('Prof. Tutor IA')).toBeInTheDocument();
    expect(screen.queryByText('Olá! Sou o seu Professor Tutor')).not.toBeInTheDocument();
  });

  it('conversa de outra pessoa ou inexistente (404) mostra erro com tentar de novo', async () => {
    stubApi(base({ 'GET /api/chats/99/messages': jsonError(404, 'not_found', 'Conversa não encontrada.') }));
    open('/tutor/99');
    expect(await screen.findByRole('alert')).toHaveTextContent('Conversa não encontrada.');
  });

  it('o histórico lista conversas gerais e por disciplina; abrir leva para a conversa', async () => {
    stubApi(base({ 'GET /api/chats': threads, 'GET /api/chats/4/messages': { thread: threads.items[1], items: [] } }));
    open('/tutor');
    const aside = within(await screen.findByRole('complementary', { name: 'Histórico de conversas' }));
    expect(await aside.findByText('O que é normalização?')).toBeInTheDocument();
    expect(aside.getByText('Banco de Dados')).toBeInTheDocument();
    expect(aside.getByText('Conversa geral')).toBeInTheDocument();
    await userEvent.click(aside.getByRole('button', { name: /^Dúvida geral/ }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tutor/4'));
  });

  it('excluir pede confirmação; confirmar apaga e, se era a conversa aberta, volta para /tutor', async () => {
    let items = [...threads.items];
    const api = stubApi(
      base({
        'GET /api/chats': () => ({ items }),
        'GET /api/chats/3/messages': { thread: threads.items[0], items: [] },
        'DELETE /api/chats/3': () => ((items = items.filter((t) => t.id !== 3)), null),
      }),
    );
    open('/tutor/3');
    const del = await screen.findByRole('button', { name: 'Excluir conversa: O que é normalização?' });

    await userEvent.click(del);
    expect(screen.getByRole('dialog')).toHaveTextContent('O histórico desta conversa será apagado.');
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(api.called('DELETE /api/chats/3')).toHaveLength(0);

    await userEvent.click(del);
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(api.called('DELETE /api/chats/3')).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/tutor$/));
  });
});

describe('TutorPage — o turno alterou dados do aluno (evento "changed")', () => {
  /** O que o Início mostra (metas do dia, progresso da semana, aulas), montado junto com o Tutor. */
  function InicioProbe() {
    useGoals('2026-11-06');
    useWeekStats('2026-11-02', '2026-11-06');
    useLessons('2026-11-06', '2026-11-12');
    return null;
  }

  it('changed ["goals"] recarrega as metas e o progresso da semana do Início, e não as aulas', async () => {
    const api = stubApi(
      base({
        'GET /api/goals': { items: [fakeGoal()] },
        'GET /api/stats/week': fakeWeekStats(),
        'GET /api/lessons': { items: [fakeLesson()] },
        'GET /api/chats/3/messages': { thread: fakeThread({ id: 3 }), items: [] },
        'POST /api/chats/3/messages': () =>
          sseResponse([
            { event: 'token', data: { t: 'Criei a meta "Revisar joins" para hoje.' } },
            { event: 'changed', data: { domains: ['goals'] } },
            { event: 'done', data: fakeMessage({ id: 2, threadId: 3, role: 'assistant', content: 'Criei a meta "Revisar joins" para hoje.' }) },
          ]),
      }),
    );
    renderWithProviders(
      <>
        <TutorPage />
        <InicioProbe />
      </>,
      { route: '/tutor/3', path: '/tutor/:threadId?' },
    );
    await waitFor(() => expect(api.called('GET /api/goals')).toHaveLength(1));
    await waitFor(() => expect(api.called('GET /api/stats/week')).toHaveLength(1));

    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'Cria uma meta de revisar joins hoje{Enter}');
    await waitFor(() => expect(api.called('GET /api/goals')).toHaveLength(2));
    await waitFor(() => expect(api.called('GET /api/stats/week')).toHaveLength(2));
    expect(api.called('GET /api/lessons')).toHaveLength(1);
  });
});

describe('TutorPage — streaming, interrupção e troca de conversa (rede de proteção para extrair o stream da página)', () => {
  /** O `AbortSignal` que a página passou ao `fetch` do POST da pergunta. */
  const postSignal = (api: ReturnType<typeof stubApi>, threadId: number) => {
    const call = api.fn.mock.calls.find(([url, init]) => String(url) === `/api/chats/${threadId}/messages` && init?.method === 'POST');
    return call?.[1]?.signal as AbortSignal | undefined;
  };

  it('"Parar" cancela a requisição do stream (o servidor grava a parte que já saiu)', async () => {
    const api = stubApi(
      base({
        'GET /api/chats/3/messages': { thread: fakeThread({ id: 3 }), items: [] },
        'POST /api/chats/3/messages': () => sseResponse([{ event: 'token', data: { t: 'Vou explicar…' } }], { hang: true }),
      }),
    );
    open('/tutor/3');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'Explique{Enter}');
    await screen.findByText('Vou explicar…');
    expect(postSignal(api, 3)?.aborted).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Parar resposta' }));
    expect(postSignal(api, 3)?.aborted).toBe(true);
  });

  it('trocar de conversa no meio da resposta cancela o stream e não leva a resposta para a outra conversa', async () => {
    const api = stubApi(
      base({
        'GET /api/chats': { items: [fakeThread({ id: 3, title: 'Normalização' }), fakeThread({ id: 4, title: 'Dúvida geral' })] },
        'GET /api/chats/3/messages': { thread: fakeThread({ id: 3 }), items: [] },
        'GET /api/chats/4/messages': { thread: fakeThread({ id: 4 }), items: [] },
        'POST /api/chats/3/messages': () => sseResponse([{ event: 'token', data: { t: 'Vou explicar…' } }], { hang: true }),
      }),
    );
    open('/tutor/3');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'Explique{Enter}');
    await screen.findByText('Vou explicar…');
    const aside = within(screen.getByRole('complementary', { name: 'Histórico de conversas' }));
    await userEvent.click(aside.getByRole('button', { name: /^Dúvida geral/ }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tutor/4'));
    expect(postSignal(api, 3)?.aborted).toBe(true);
    expect(screen.queryByText('Vou explicar…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar pergunta' })).toBeInTheDocument();
  });

  it('conversa nova: a resposta aparece em pedaços mesmo depois de navegar para /tutor/:id', async () => {
    stubApi(
      base({
        'POST /api/chats': fakeThread({ id: 8, title: null }),
        'GET /api/chats/8/messages': { thread: fakeThread({ id: 8 }), items: [] },
        'POST /api/chats/8/messages': () => sseResponse([{ event: 'token', data: { t: 'Primeiro pedaço…' } }], { hang: true }),
      }),
    );
    open('/tutor');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'Oi{Enter}');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tutor/8'));
    expect(await screen.findByText('Primeiro pedaço…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Parar resposta' })).toBeInTheDocument();
  });

  it('ao terminar, a conversa é recarregada do servidor e a resposta gravada continua na tela', async () => {
    let sent = false;
    const api = stubApi(
      base({
        'GET /api/chats/3/messages': () => ({
          thread: fakeThread({ id: 3 }),
          items: sent
            ? [fakeMessage({ id: 20, threadId: 3, role: 'user', content: 'Explique' }), fakeMessage({ id: 21, threadId: 3, role: 'assistant', content: 'Resposta gravada.' })]
            : [],
        }),
        'POST /api/chats/3/messages': () => {
          sent = true;
          return sseResponse([
            { event: 'user', data: fakeMessage({ id: 20, threadId: 3, role: 'user', content: 'Explique' }) },
            { event: 'token', data: { t: 'Resposta gravada.' } },
            { event: 'done', data: fakeMessage({ id: 21, threadId: 3, role: 'assistant', content: 'Resposta gravada.' }) },
          ]);
        },
      }),
    );
    open('/tutor/3');
    await screen.findByText('Olá! Sou o seu Professor Tutor');
    await userEvent.type(screen.getByLabelText('Sua dúvida'), 'Explique{Enter}');
    await waitFor(() => expect(api.called('GET /api/chats/3/messages')).toHaveLength(2));
    await screen.findByRole('button', { name: 'Enviar pergunta' }); // stream terminou
    const chat = within(screen.getByRole('region', { name: 'Conversa com o Professor Tutor' }));
    expect(chat.getAllByText('Resposta gravada.')).toHaveLength(1);
    expect(chat.getAllByText('Explique')).toHaveLength(1);
    expect(api.called('GET /api/chats').length).toBeGreaterThanOrEqual(2); // título novo no histórico
  });
});

describe('TutorPage — propostas do Tutor (cartão de confirmação)', () => {
  const messages = {
    thread: fakeThread({ id: 3, subjectId: 1 }),
    items: [
      fakeMessage({ id: 1, role: 'user', content: 'terminei Normalização', createdAt: '2026-11-06T12:00:00.000Z' }),
      fakeMessage({ id: 2, role: 'assistant', content: 'Certo! Preparei uma proposta.', createdAt: '2026-11-06T12:00:02.000Z' }),
      fakeMessage({ id: 3, role: 'user', content: 'Obrigado', createdAt: '2026-11-06T12:05:00.000Z' }),
    ],
  };
  const withProposals = (list: unknown[] | (() => unknown[]), extra: Record<string, unknown> = {}) =>
    base({
      'GET /api/chats/3/messages': messages,
      'GET /api/chats/3/proposals': () => ({ items: typeof list === 'function' ? list() : list }),
      ...extra,
    });
  const card = () => screen.getByRole('article', { name: /Normalização/ });

  it('a proposta pendente aparece logo depois da resposta que a gerou, com as linhas do que muda, o prazo e os botões', async () => {
    const api = stubApi(withProposals([fakeProposal()]));
    open('/tutor/3');
    const c = await screen.findByRole('article', { name: 'Marcar o tópico "Normalização" como concluído.' });
    expect(api.called('GET /api/chats/3/proposals')[0]!.query).toMatch(/today=\d{4}-\d{2}-\d{2}/);
    expect(within(c).getByRole('list', { name: 'O que vai mudar' })).toHaveTextContent('Marcar o tópico "Normalização" como concluído.');
    expect(c).toHaveTextContent(/Nada muda até você confirmar\. Vale até .*, às \d{2}:\d{2}/);
    expect(within(c).getByRole('button', { name: 'Confirmar' })).toBeEnabled();
    expect(within(c).getByRole('button', { name: 'Agora não' })).toBeEnabled();
    // ordem na conversa: pergunta, resposta do Tutor, cartão, mensagem seguinte do aluno
    const order = [screen.getByText('terminei Normalização'), screen.getByText('Certo! Preparei uma proposta.'), c, screen.getByText('Obrigado')];
    order.slice(1).forEach((el, i) => expect(order[i]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
  });

  it('a proposta de uma conversa nova chega pelo stream: o cartão aparece na hora, pendente, e ganha as linhas ao recarregar a lista', async () => {
    let sent = false;
    const api = stubApi(
      base({
        'GET /api/chats/3/messages': () => ({ thread: messages.thread, items: sent ? messages.items.slice(0, 2) : [] }),
        'GET /api/chats/3/proposals': () => ({ items: sent ? [fakeProposal()] : [] }),
        'POST /api/chats/3/messages': () => {
          sent = true;
          return sseResponse(
            [
              { event: 'user', data: messages.items[0] },
              { event: 'token', data: { t: 'Certo! Preparei uma proposta.' } },
              { event: 'proposal', data: { id: 7, kind: 'study_actions', summary: 'Marcar o tópico "Normalização" como concluído.', expiresAt: '2026-11-07T12:00:01.000Z' } },
              { event: 'done', data: messages.items[1] },
            ],
            {},
          );
        },
      }),
    );
    open('/tutor/3');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'terminei Normalização{Enter}');
    const c = await screen.findByRole('article', { name: /Normalização/ });
    expect(within(c).getByRole('button', { name: 'Confirmar' })).toBeInTheDocument();
    await waitFor(() => expect(within(c).getByRole('list', { name: 'O que vai mudar' })).toBeInTheDocument());
    expect(api.called('GET /api/chats/3/proposals').length).toBeGreaterThan(1);
    // um cartão só, mesmo com o stream e a lista trazendo a mesma proposta
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('o cartão do stream aparece mesmo antes de a lista do servidor trazer a proposta (só com o resumo)', async () => {
    stubApi(
      base({
        'GET /api/chats/3/messages': { thread: messages.thread, items: [] },
        'GET /api/chats/3/proposals': { items: [] },
        'POST /api/chats/3/messages': () =>
          sseResponse([
            { event: 'token', data: { t: 'Certo!' } },
            { event: 'proposal', data: { id: 7, kind: 'plan_adjustment', summary: 'Avisar o plano da prova de Redes.', expiresAt: '2026-11-07T12:00:01.000Z' } },
            { event: 'done', data: messages.items[1] },
          ]),
      }),
    );
    open('/tutor/3');
    await userEvent.type(await screen.findByLabelText('Sua dúvida'), 'tenho prova de Redes sexta{Enter}');
    const c = await screen.findByRole('article', { name: 'Avisar o plano da prova de Redes.' });
    expect(within(c).getByRole('button', { name: 'Confirmar' })).toBeEnabled();
    expect(within(c).queryByRole('list', { name: 'O que vai mudar' })).not.toBeInTheDocument();
  });

  it('confirmar chama a rota, recarrega o que lê os domínios alterados e mostra "Feito" com o link para a disciplina', async () => {
    let status = 'pending';
    const api = stubApi(
      withProposals(() => [fakeProposal({ status, changed: status === 'applied' ? ['topics'] : [] })], {
        'GET /api/study-plan': fakePlan(),
        'POST /api/proposals/7/confirm': () => {
          status = 'applied';
          return { proposal: fakeProposal({ status: 'applied', changed: ['topics'] }), changed: ['topics'] };
        },
      }),
    );
    open('/tutor/3');
    await userEvent.click(await within(await screen.findByRole('article')).findByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(api.called('POST /api/proposals/7/confirm')).toHaveLength(1));
    expect(api.called('POST /api/proposals/7/confirm')[0]!.body).toEqual({ today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });

    const c = card();
    await waitFor(() => expect(within(c).getByText('Feito')).toBeInTheDocument());
    expect(within(c).queryByRole('button', { name: 'Confirmar' })).not.toBeInTheDocument();
    expect(within(c).getByRole('link', { name: 'Ver na disciplina' })).toHaveAttribute('href', '/disciplinas/1');
    // 'topics' recarrega disciplinas (contagem de tópicos) e a lista de propostas; o foco vai para o resultado
    await waitFor(() => expect(api.called('GET /api/subjects').length).toBeGreaterThan(1));
    expect(api.called('GET /api/chats/3/proposals').length).toBeGreaterThan(1);
    await waitFor(() => expect(within(c).getByRole('status')).toHaveFocus());
  });

  it('o ajuste do plano confirmado recarrega o Plano de estudos e leva até ele', async () => {
    let status = 'pending';
    const adjustment = () => fakeProposal({ id: 8, kind: 'plan_adjustment', summary: 'Avisar o plano da prova de Redes.', details: ['Ajuste do plano: Prova de Redes na sexta 13/11.'], status, changed: status === 'applied' ? ['plan_adjustments'] : [] });
    const api = stubApi(
      withProposals(() => [adjustment()], {
        'GET /api/study-plan': fakePlan(),
        'POST /api/proposals/8/confirm': () => {
          status = 'applied';
          return { proposal: adjustment(), changed: ['plan_adjustments'] };
        },
      }),
    );
    function PlanProbe() {
      useStudyPlan('2026-11-06');
      return null;
    }
    renderWithProviders(
      <>
        <TutorPage />
        <PlanProbe />
      </>,
      { route: '/tutor/3', path: '/tutor/:threadId?' },
    );
    await waitFor(() => expect(api.called('GET /api/study-plan')).toHaveLength(1));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(api.called('GET /api/study-plan')).toHaveLength(2));
    expect(await screen.findByRole('link', { name: 'Ver no Plano de estudos' })).toHaveAttribute('href', '/plano');
  });

  it('enquanto a confirmação está a caminho, os dois botões ficam desabilitados', async () => {
    let release: (v: unknown) => void = () => {};
    stubApi(
      withProposals([fakeProposal()], {
        'POST /api/proposals/7/confirm': () => new Promise((r) => (release = r)),
      }),
    );
    open('/tutor/3');
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirmar' })).toBeDisabled());
    expect(screen.getByRole('button', { name: 'Agora não' })).toBeDisabled();
    release({ proposal: fakeProposal({ status: 'applied' }), changed: [] });
  });

  it('"Agora não" chama a rota de recusar e mostra que nada mudou', async () => {
    let status = 'pending';
    const api = stubApi(
      withProposals(() => [fakeProposal({ status })], {
        'POST /api/proposals/7/reject': () => {
          status = 'rejected';
          return { proposal: fakeProposal({ status }) };
        },
      }),
    );
    open('/tutor/3');
    await userEvent.click(await screen.findByRole('button', { name: 'Agora não' }));
    await waitFor(() => expect(api.called('POST /api/proposals/7/reject')).toHaveLength(1));
    expect(await screen.findByText('Sem mudanças')).toBeInTheDocument();
    expect(card()).toHaveTextContent('Você escolheu não fazer isso agora.');
    expect(api.called('POST /api/proposals/7/confirm')).toHaveLength(0);
  });

  it('proposta expirada e proposta que falhou não têm botões; a que falhou mostra o motivo', async () => {
    stubApi(
      withProposals([
        fakeProposal({ id: 7, status: 'expired', summary: 'Proposta velha de Normalização.' }),
        fakeProposal({ id: 9, status: 'failed', summary: 'Proposta com falha de Normalização.', error: 'O tópico não existe mais.' }),
      ]),
    );
    open('/tutor/3');
    const expired = await screen.findByRole('article', { name: /velha/ });
    expect(expired).toHaveTextContent('Esta proposta expirou');
    const failed = screen.getByRole('article', { name: /com falha/ });
    expect(failed).toHaveTextContent('Não foi possível fazer');
    expect(failed).toHaveTextContent('O tópico não existe mais. Nada foi alterado.');
    expect(screen.queryByRole('button', { name: 'Confirmar' })).not.toBeInTheDocument();
  });

  it.each([
    [409, 'conflict', 'Esta proposta já foi decidida.', 'rejected'],
    [410, 'proposal_expired', 'Esta proposta expirou.', 'expired'],
    [422, 'proposal_failed', 'O tópico não existe mais.', 'failed'],
  ])('erro %i ao confirmar: avisa com a mensagem do servidor e recarrega a lista, que mostra o estado certo', async (status, code, message, final) => {
    let state = 'pending';
    const api = stubApi(
      withProposals(() => [fakeProposal({ status: state, error: state === 'failed' ? message : null })], {
        'POST /api/proposals/7/confirm': () => {
          state = final;
          return jsonError(status, code, message);
        },
      }),
    );
    open('/tutor/3');
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar' }));
    expect(await screen.findAllByText(message)).not.toHaveLength(0);
    await waitFor(() => expect(api.called('GET /api/chats/3/proposals').length).toBeGreaterThan(1));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirmar' })).not.toBeInTheDocument());
  });
});
