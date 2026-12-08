import { vi } from 'vitest';
import { streamChat, parseSse, toChatEvent } from './sse';
import { todayLocal } from './dates';

describe('parseSse', () => {
  it('separa eventos completos e guarda o resto', () => {
    const { events, rest } = parseSse('event: token\ndata: {"t":"Olá"}\n\nevent: token\ndata: {"t":" mun');
    expect(events).toEqual([{ event: 'token', data: '{"t":"Olá"}' }]);
    expect(rest).toBe('event: token\ndata: {"t":" mun');
  });

  it('junta o resto com o próximo pedaço', () => {
    const first = parseSse('event: done\ndata: {"a"');
    const second = parseSse(first.rest + ':1}\n\n');
    expect(second.events).toEqual([{ event: 'done', data: '{"a":1}' }]);
  });

  it('ignora comentários e aceita CRLF', () => {
    const { events } = parseSse(': ok\r\n\r\nevent: error\r\ndata: {"code":"x"}\r\n\r\n');
    expect(events).toEqual([{ event: 'error', data: '{"code":"x"}' }]);
  });
});

describe('streamChat', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('envia o texto e a data local do aluno (para o Tutor saber o que é "hoje")', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        const enc = new TextEncoder();
        c.enqueue(enc.encode('event: token\ndata: {"t":"Oi"}\n\n'));
        c.enqueue(enc.encode('event: done\ndata: {"id":1,"threadId":7,"role":"assistant","content":"Oi","createdAt":"2026-10-23T15:00:00.000Z"}\n\n'));
        c.close();
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const tokens: string[] = [];
    let done = '';
    await streamChat(7, 'O que estudo hoje?', {
      onUserMessage: () => undefined,
      onToken: (t) => tokens.push(t),
      onDone: (m) => (done = m.content),
      onError: () => undefined,
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/chats/7/messages');
    expect(JSON.parse(init.body as string)).toEqual({ content: 'O que estudo hoje?', today: todayLocal() });
    expect(tokens).toEqual(['Oi']);
    expect(done).toBe('Oi');
  });
});

describe('toChatEvent (eventos pelo contrato chatEventSchema)', () => {
  const msg = { id: 1, threadId: 7, role: 'assistant', content: 'Oi', createdAt: '2026-10-23T15:00:00.000Z' };

  it('os quatro eventos de hoje continuam valendo, com os mesmos dados', () => {
    expect(toChatEvent({ event: 'user', data: JSON.stringify({ ...msg, role: 'user' }) })).toEqual({ event: 'user', data: { ...msg, role: 'user' } });
    expect(toChatEvent({ event: 'token', data: '{"t":"Oi"}' })).toEqual({ event: 'token', data: { t: 'Oi' } });
    expect(toChatEvent({ event: 'done', data: JSON.stringify(msg) })).toEqual({ event: 'done', data: msg });
    expect(toChatEvent({ event: 'error', data: '{"code":"x","message":"Falhou."}' })).toEqual({ event: 'error', data: { code: 'x', message: 'Falhou.' } });
  });

  it('"changed" traz a lista de domínios alterados', () => {
    expect(toChatEvent({ event: 'changed', data: '{"domains":["goals"]}' })).toEqual({ event: 'changed', data: { domains: ['goals'] } });
  });

  it('"proposal" (a IA propõe, o aluno confirma) já tem formato; o servidor só passa a emiti-lo depois', async () => {
    const proposal = { id: 3, kind: 'goal.create', summary: 'Criar a meta "Revisar joins" para hoje.', expiresAt: '2026-10-24T15:00:00.000Z' };
    expect(toChatEvent({ event: 'proposal', data: JSON.stringify(proposal) })).toEqual({ event: 'proposal', data: proposal });
    expect(toChatEvent({ event: 'proposal', data: '{"id":3}' })).toBeNull();

    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(`event: proposal\ndata: ${JSON.stringify(proposal)}\n\n`));
        c.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    const seen: number[] = [];
    await streamChat(7, 'Cria uma meta?', { onToken: () => {}, onDone: () => {}, onError: () => {}, onProposal: (p) => seen.push(p.id) });
    expect(seen).toEqual([3]);
    vi.unstubAllGlobals();
  });

  it('ignora evento desconhecido, domínio fora da lista e JSON quebrado (front antigo em cache não quebra)', () => {
    expect(toChatEvent({ event: 'action_proposed', data: '{"id":"p1"}' })).toBeNull();
    expect(toChatEvent({ event: 'changed', data: '{"domains":["notas"]}' })).toBeNull();
    expect(toChatEvent({ event: 'changed', data: '{"domains":[]}' })).toBeNull();
    expect(toChatEvent({ event: 'token', data: '{"t":' })).toBeNull();
  });

  it('erro fora do formato ainda vira erro, com a mensagem padrão', () => {
    expect(toChatEvent({ event: 'error', data: '{"oops":1}' })).toEqual({
      event: 'error',
      data: { code: 'ai_unavailable', message: 'O Professor Tutor não está disponível agora.' },
    });
  });

  it('streamChat entrega "changed" a onChanged, na ordem em que chega', async () => {
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode('event: token\ndata: {"t":"Criei a meta."}\n\n'));
        c.enqueue(enc.encode('event: changed\ndata: {"domains":["goals"]}\n\nevent: novo\ndata: {}\n\n'));
        c.enqueue(enc.encode(`event: done\ndata: ${JSON.stringify(msg)}\n\n`));
        c.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    const seen: string[] = [];
    await streamChat(7, 'Cria uma meta?', {
      onToken: () => seen.push('token'),
      onChanged: (d) => seen.push(`changed:${d.join(',')}`),
      onDone: () => seen.push('done'),
      onError: () => seen.push('error'),
    });
    expect(seen).toEqual(['token', 'changed:goals', 'done']);
    vi.unstubAllGlobals();
  });
});
