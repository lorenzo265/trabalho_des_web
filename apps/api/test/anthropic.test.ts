import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaMessage,
  BetaMessageStreamParams,
  BetaRawMessageStreamEvent,
  BetaTextBlockParam,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config';
import { ClaudeLlm, createClaudeLlm, type ClaudeMessages } from '../src/modules/chat/anthropic';
import { DemoLlm } from '../src/modules/chat/demo';
import { OpenRouterLlm } from '../src/modules/chat/openrouter';
import { pickLlm } from '../src/modules/chat/select';
import { LlmError, type TutorRequest } from '../src/modules/chat/llm';
import { TUTOR_RULES } from '../src/modules/chat/prompt';

/**
 * Adapter do Claude (SDK oficial @anthropic-ai/sdk). NENHUMA chamada real: um cliente falso injetado e,
 * no último teste, o SDK de verdade falando com um servidor falso em 127.0.0.1.
 */

const request = (over: Partial<TutorRequest> = {}): TutorRequest => ({
  student: { firstName: 'Ana', level: 'superior' },
  subjectName: 'Banco de Dados',
  study: {
    today: '2026-11-09',
    subject: { name: 'Banco de Dados', topicTotal: 2, topicDone: 1 },
    topics: [{ title: 'Normalização', status: 'pendente', dueDate: '2026-11-10' }],
    lessons: [],
    assignments: [],
    staleAssignments: 0,
    openTopicsBySubject: [],
  },
  materials: [{ materialId: 1, fileName: 'aula1.pdf', folders: ['Semana 1'], ref: 'p. 3', text: 'Normalizar reduz redundância.' }],
  history: [
    { role: 'assistant', content: 'resposta antiga (início da janela)' },
    { role: 'user', content: 'pergunta anterior' },
    { role: 'assistant', content: 'resposta anterior' },
    { role: 'user', content: 'O que é normalização?' },
  ],
  ...over,
});

const delta = (text: string) => ({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text } }) as BetaRawMessageStreamEvent;
const thinking = { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: '' } } as BetaRawMessageStreamEvent;

/** Cliente falso: grava os parâmetros e devolve eventos do roteiro. */
class FakeMessages implements ClaudeMessages {
  calls: { params: BetaMessageStreamParams; signal?: AbortSignal }[] = [];
  constructor(private script: { events?: BetaRawMessageStreamEvent[]; stop?: BetaMessage['stop_reason']; error?: unknown } = {}) {}
  stream(params: BetaMessageStreamParams, options: { signal?: AbortSignal } = {}) {
    this.calls.push({ params, signal: options.signal });
    const s = this.script;
    async function* events() {
      for (const e of s.events ?? []) {
        if (options.signal?.aborted) throw new Anthropic.APIUserAbortError();
        yield e;
      }
      if (s.error) throw s.error;
    }
    return Object.assign(events(), { finalMessage: async () => ({ stop_reason: s.stop ?? 'end_turn' }) as BetaMessage });
  }
}

const collect = async (llm: ClaudeLlm, req = request(), signal?: AbortSignal) => {
  const out: string[] = [];
  for await (const p of llm.stream(req, signal)) out.push(p);
  return out;
};
const textOf = (blocks: unknown) => (blocks as BetaTextBlockParam[]).map((b) => b.text).join('\n');

describe('ClaudeLlm: o pedido', () => {
  it('modelo, raciocínio adaptativo, effort, reserva em recusa; regras e situação em blocos de cache', async () => {
    const fake = new FakeMessages({ events: [delta('ok')] });
    await collect(new ClaudeLlm({ messages: fake, model: 'claude-opus-5-5' }));
    const p = fake.calls[0]!.params;
    expect(p).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: 8192,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    expect(p).not.toHaveProperty('temperature');
    const system = p.system as BetaTextBlockParam[];
    expect(system).toHaveLength(2);
    expect(system[0]).toEqual({ type: 'text', text: TUTOR_RULES, cache_control: { type: 'ephemeral' } });
    expect(system[1]!.cache_control).toEqual({ type: 'ephemeral' });
    expect(system[1]!.text).toMatch(/^Aluno: Ana\. Nível: ensino superior\./);
    expect(system[1]!.text).toContain('Hoje é 2026-11-09 (segunda-feira).');
    expect(system[1]!.text).toContain('- Normalização (pendente) — prazo 2026-11-10');
  });

  it('effort e max_tokens vêm das opções (o padrão do app é low e 8192)', async () => {
    const fake = new FakeMessages({ events: [delta('ok')] });
    await collect(new ClaudeLlm({ messages: fake, model: 'claude-opus-5-5', effort: 'high', maxTokens: 2000 }));
    expect(fake.calls[0]!.params).toMatchObject({ max_tokens: 2000, output_config: { effort: 'high' } });
  });

  it('o bloco de regras é idêntico para alunos diferentes (o cache serve a todos)', async () => {
    const fake = new FakeMessages({ events: [delta('ok')] });
    const llm = new ClaudeLlm({ messages: fake, model: 'claude-opus-5-5' });
    await collect(llm, request());
    await collect(llm, request({ student: { firstName: 'Bruno', level: 'medio' }, subjectName: null, materials: [] }));
    const [a, b] = fake.calls.map((c) => (c.params.system as BetaTextBlockParam[])[0]!.text);
    expect(a).toBe(b);
    expect(a).not.toMatch(/Ana|Bruno|Banco de Dados|2026/);
  });

  it('conversa começa no aluno; trechos dos materiais vão junto da pergunta, não no system', async () => {
    const fake = new FakeMessages({ events: [delta('ok')] });
    await collect(new ClaudeLlm({ messages: fake, model: 'claude-opus-5-5' }));
    const { messages, system } = fake.calls[0]!.params;
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    const last = messages.at(-1)!.content as BetaTextBlockParam[];
    expect(last[0]!.text).toMatch(/^<materiais_da_disciplina>\n\[1\] Semana 1 \/ aula1\.pdf \(p\. 3\): Normalizar/);
    expect(last[1]!.text).toBe('O que é normalização?');
    expect(textOf(system)).not.toContain('Normalizar reduz');
  });

  it('não manda e-mail nem sobrenome (o pedido nem tem campo para isso)', async () => {
    const fake = new FakeMessages({ events: [delta('ok')] });
    await collect(new ClaudeLlm({ messages: fake, model: 'claude-opus-5-5' }));
    const wire = JSON.stringify(fake.calls[0]!.params);
    expect(wire).not.toMatch(/@|Peixoto|user_id/);
  });

  it('as regras de integridade acadêmica vão em todo pedido', async () => {
    const fake = new FakeMessages({ events: [delta('ok')] });
    await collect(new ClaudeLlm({ messages: fake, model: 'claude-opus-5-5' }));
    expect(textOf(fake.calls[0]!.params.system)).toContain('Nos trabalhos, ajude a planejar, pesquisar e revisar, mas não escreva o trabalho por ele.');
  });
});

describe('ClaudeLlm: a resposta', () => {
  it('repassa só os pedaços de texto (ignora o raciocínio)', async () => {
    const fake = new FakeMessages({ events: [thinking, delta('Olá, '), delta('Ana!')] });
    expect(await collect(new ClaudeLlm({ messages: fake, model: 'm' }))).toEqual(['Olá, ', 'Ana!']);
  });

  it('stop_reason refusal → LlmError ai_refused que descarta o parcial', async () => {
    const fake = new FakeMessages({ events: [delta('Começo ')], stop: 'refusal' });
    const err = await collect(new ClaudeLlm({ messages: fake, model: 'm' })).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err).toMatchObject({ code: 'ai_refused', discardPartial: true });
  });

  it('stop_reason max_tokens → ai_truncated (o parcial fica, marcado como interrompido)', async () => {
    const fake = new FakeMessages({ events: [delta('texto longo')], stop: 'max_tokens' });
    const err = await collect(new ClaudeLlm({ messages: fake, model: 'm' })).catch((e) => e);
    expect(err).toMatchObject({ code: 'ai_truncated', discardPartial: false });
  });

  it.each([
    [new Anthropic.AuthenticationError(401, { type: 'error' }, 'chave ruim', new Headers()), 'ai_not_configured'],
    [new Anthropic.PaymentRequiredError(402, { type: 'error' }, 'sem crédito', new Headers()), 'ai_no_credit'],
    [new Anthropic.RateLimitError(429, { type: 'error' }, 'devagar', new Headers()), 'ai_busy'],
    [new Anthropic.APIError(529, { type: 'error' }, 'overloaded', new Headers()), 'ai_busy'],
    [new Anthropic.InternalServerError(500, { type: 'error' }, 'detalhe interno', new Headers()), 'ai_unavailable'],
    [new Anthropic.APIConnectionError({ message: 'rede caiu' }), 'ai_unavailable'],
  ])('erro do SDK %# vira %s sem vazar detalhes', async (error, code) => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = await collect(new ClaudeLlm({ messages: new FakeMessages({ events: [delta('a')], error }), model: 'm' })).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.code).toBe(code);
    expect(err.message).not.toMatch(/detalhe interno|rede caiu/);
    spy.mockRestore();
  });

  it('cancelar pelo signal encerra sem erro e repassa o signal ao SDK', async () => {
    const fake = new FakeMessages({ events: [delta('a'), delta('b'), delta('c')] });
    const ctl = new AbortController();
    const out: string[] = [];
    for await (const p of new ClaudeLlm({ messages: fake, model: 'm' }).stream(request(), ctl.signal)) {
      out.push(p);
      ctl.abort();
    }
    expect(out).toEqual(['a']);
    expect(fake.calls[0]!.signal).toBe(ctl.signal);
  });

  it('createClaudeLlm monta o cliente real sem chamar a rede', () => {
    expect(createClaudeLlm({ apiKey: 'sk-ant-teste', model: 'claude-opus-5-5' }).mode).toBe('anthropic');
  });
});

describe('SDK real contra um servidor falso local (sem chamar a Anthropic)', () => {
  let server: Server | undefined;
  afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

  const sse = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  async function fakeApi(stopReason: string) {
    const seen: { url?: string; headers?: Record<string, unknown>; body?: any } = {};
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        Object.assign(seen, { url: req.url, headers: req.headers, body: JSON.parse(raw) });
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(sse('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, stop_details: null, usage: { input_tokens: 10, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } }));
        res.write(sse('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }));
        res.write(sse('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Olá' } }));
        res.write(sse('content_block_delta', { index: 0, delta: { type: 'text_delta', text: ', Ana!' } }));
        res.write(sse('content_block_stop', { index: 0 }));
        res.write(sse('message_delta', { delta: { stop_reason: stopReason, stop_sequence: null, stop_details: null }, usage: { output_tokens: 5 } }));
        res.write(sse('message_stop', {}));
        res.end();
      });
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const baseURL = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
    const client = new Anthropic({ apiKey: 'sk-ant-teste', baseURL, maxRetries: 0 });
    return { seen, llm: new ClaudeLlm({ messages: client.beta.messages, model: 'claude-opus-5-5' }) };
  }

  it('o SDK manda o cabeçalho beta e o corpo esperados, e o adapter lê o stream', async () => {
    const { seen, llm } = await fakeApi('end_turn');
    expect((await collect(llm)).join('')).toBe('Olá, Ana!');
    expect(seen.url).toMatch(/^\/v1\/messages/);
    expect(String(seen.headers!['anthropic-beta'])).toContain('server-side-fallback-2026-07-01');
    expect(seen.body).toMatchObject({ model: 'claude-opus-5-5', stream: true, fallbacks: 'default', thinking: { type: 'adaptive' } });
    expect(seen.body.system[0].cache_control).toEqual({ type: 'ephemeral' });
  });

  it('recusa vista pelo SDK real vira ai_refused', async () => {
    const { llm } = await fakeApi('refusal');
    const err = await collect(llm).catch((e) => e);
    expect(err).toMatchObject({ code: 'ai_refused', discardPartial: true });
  });
});

describe('escolha do modelo do Tutor (pickLlm)', () => {
  const cfg = (env: Record<string, string>) => loadConfig({ DB_PATH: ':memory:', ...env });

  it('sem chave nenhuma: demonstração (o padrão)', () => {
    expect(pickLlm(cfg({}), () => {})).toBeInstanceOf(DemoLlm);
  });

  it('só OpenRouter: OpenRouter', () => {
    const warn = vi.fn();
    expect(pickLlm(cfg({ OPENROUTER_API_KEY: 'or-1' }), warn)).toBeInstanceOf(OpenRouterLlm);
    expect(warn).not.toHaveBeenCalled();
  });

  it('só TUTOR_ANTHROPIC_API_KEY: Claude, sem aviso', () => {
    const warn = vi.fn();
    const llm = pickLlm(cfg({ TUTOR_ANTHROPIC_API_KEY: 'sk-ant-1' }), warn);
    expect(llm).toBeInstanceOf(ClaudeLlm);
    expect(llm.mode).toBe('anthropic');
    expect(warn).not.toHaveBeenCalled();
  });

  it('as duas chaves: a da Anthropic vence e o log avisa', () => {
    const warn = vi.fn();
    const llm = pickLlm(cfg({ TUTOR_ANTHROPIC_API_KEY: 'sk-ant-1', OPENROUTER_API_KEY: 'or-1' }), warn);
    expect(llm.mode).toBe('anthropic');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatch(/usa a Anthropic/);
  });

  it('ANTHROPIC_API_KEY solta no terminal NÃO liga o Claude pago (o nome da variável é outro)', () => {
    expect(pickLlm(cfg({ ANTHROPIC_API_KEY: 'sk-ant-do-terminal' }), () => {})).toBeInstanceOf(DemoLlm);
  });
});
