import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { LlmError, type TutorRequest } from '../src/modules/chat/llm';
import { TUTOR_RULES } from '../src/modules/chat/prompt';
import { OpenRouterLlm, type OpenRouterOptions } from '../src/modules/chat/openrouter';

let server: Server | undefined;
afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

async function fake(handler: (req: IncomingMessage, body: any, res: import('node:http').ServerResponse) => void) {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => handler(req, raw ? JSON.parse(raw) : null, res));
  });
  await new Promise<void>((r) => server!.listen(0, r));
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
}

const request: TutorRequest = {
  student: { firstName: 'Ana', level: 'superior' },
  subjectName: null,
  study: { today: '2026-11-06', subject: null, topics: [], lessons: [], assignments: [], staleAssignments: 0, openTopicsBySubject: [] },
  materials: [],
  history: [{ role: 'user', content: 'oi' }],
};
/** Cliente sem espera real nem log no console; `extra` troca qualquer opção. */
const llm = (baseUrl: string, extra: Partial<OpenRouterOptions> = {}) =>
  new OpenRouterLlm({ apiKey: 'k', model: 'm', baseUrl, sleep: async () => undefined, log: () => undefined, ...extra });
const collect = async (llm: OpenRouterLlm, signal?: AbortSignal) => {
  const out: string[] = [];
  for await (const p of llm.stream(request, signal)) out.push(p);
  return out;
};

describe('OpenRouterLlm', () => {
  it('envia o pedido no formato esperado e lê o stream SSE (ignora comentários e linhas inválidas)', async () => {
    let seen: { auth?: string; url?: string; body?: any } = {};
    const baseUrl = await fake((req, body, res) => {
      seen = { auth: req.headers.authorization, url: req.url, body };
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(': OPENROUTER PROCESSING\n\n');
      res.write('data: {"choices":[{"delta":{"content":"Olá"}}]}\n\n');
      res.write('data: não é json\n\n');
      // quebra no meio de um evento: precisa remontar entre chunks
      res.write('data: {"choices":[{"delta":{"content":", mu');
      res.write('ndo"}}]}\n\n');
      res.write('data: {"choices":[{"delta":{}}]}\n\n');
      res.write('data: [DONE]\n\n');
      res.end();
    });
    const out = await collect(new OpenRouterLlm({ apiKey: 'sk-teste', model: 'modelo/x', baseUrl }));
    expect(out.join('')).toBe('Olá, mundo');
    expect(seen.url).toBe('/chat/completions');
    expect(seen.auth).toBe('Bearer sk-teste');
    expect(seen.body).toMatchObject({ model: 'modelo/x', stream: true, temperature: 0.4, max_tokens: 700 });
    const system = `${TUTOR_RULES}\n\nAluno: Ana. Nível: ensino superior.\nConversa geral (sem disciplina definida).`;
    expect(seen.body.messages).toEqual([{ role: 'system', content: system }, { role: 'user', content: 'oi' }]);
  });

  it.each([
    [401, 'ai_not_configured'],
    [402, 'ai_no_credit'],
    [429, 'ai_busy'],
    [500, 'ai_unavailable'],
  ])('HTTP %i vira LlmError %s com mensagem amigável', async (status, code) => {
    const baseUrl = await fake((_req, _b, res) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end('{"error":{"message":"detalhe interno"}}');
    });
    const err = await collect(llm(baseUrl)).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.code).toBe(code);
    expect(err.message).not.toMatch(/detalhe interno/);
  });

  it('erro dentro do stream e falha de rede viram ai_unavailable', async () => {
    const baseUrl = await fake((_r, _b, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('data: {"choices":[{"delta":{"content":"ok "}}]}\n\n');
      res.write('data: {"error":{"message":"provider caiu"}}\n\n');
      res.end();
    });
    const err = await collect(llm(baseUrl)).catch((e) => e);
    expect(err.code).toBe('ai_unavailable');
    const down = await collect(llm('http://127.0.0.1:1')).catch((e) => e);
    expect(down).toBeInstanceOf(LlmError);
    expect(down.code).toBe('ai_unavailable');
  });

  it('com modelos de reserva, o pedido leva a lista `models` em ordem e não leva `model`', async () => {
    const bodies: any[] = [];
    const baseUrl = await fake((_req, body, res) => {
      bodies.push(body);
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end('data: {"choices":[{"delta":{"content":"oi"}}]}\n\ndata: [DONE]\n\n');
    });
    await collect(llm(baseUrl, { model: 'a/x:free', fallbackModels: ['b/y:free', 'c/z:free'] }));
    expect(bodies[0].models).toEqual(['a/x:free', 'b/y:free', 'c/z:free']);
    expect(bodies[0]).not.toHaveProperty('model');
    await collect(llm(baseUrl, { model: 'a/x:free', fallbackModels: [] }));
    expect(bodies[1].model).toBe('a/x:free');
    expect(bodies[1]).not.toHaveProperty('models');
  });

  it('429 antes do texto: espera o Retry-After (até 3 s) e tenta mais uma vez', async () => {
    let calls = 0;
    const baseUrl = await fake((_req, _b, res) => {
      calls++;
      if (calls === 1) {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' });
        res.end('{"error":{"code":429,"message":"Provider returned error"}}');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end('data: {"choices":[{"delta":{"content":"voltei"}}]}\n\ndata: [DONE]\n\n');
    });
    const waits: number[] = [];
    const out = await collect(llm(baseUrl, { sleep: async (ms) => void waits.push(ms) }));
    expect(out.join('')).toBe('voltei');
    expect(calls).toBe(2);
    expect(waits).toEqual([3000]);
  });

  it('429 duas vezes vira ai_busy; o log diz status, modelos, provedor e o motivo, sem a chave', async () => {
    let calls = 0;
    const baseUrl = await fake((_req, _b, res) => {
      calls++;
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            code: 429,
            message: 'Provider returned error',
            metadata: { provider_name: 'Google AI Studio', raw: 'google/gemma:free is temporarily rate-limited upstream.\nPlease retry shortly' },
          },
        }),
      );
    });
    const lines: string[] = [];
    const waits: number[] = [];
    const err = await collect(
      llm(baseUrl, { apiKey: 'sk-segredo', model: 'google/gemma:free', fallbackModels: ['outro/m:free'], log: (l) => lines.push(l), sleep: async (ms) => void waits.push(ms) }),
    ).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.code).toBe('ai_busy');
    expect(calls).toBe(2);
    expect(waits).toEqual([1500]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^\[tutor\] OpenRouter 429 google\/gemma:free, outro\/m:free: /);
    expect(lines[0]).toContain('Provider returned error');
    expect(lines[0]).toContain('provider=Google AI Studio');
    expect(lines[0]).toContain('temporarily rate-limited upstream. Please retry shortly');
    expect(lines.join('\n')).not.toContain('sk-segredo');
  });

  it('cota diária da conta esgotada vira ai_daily_quota com a hora de Brasília em que volta, sem repetir', async () => {
    const now = Date.UTC(2026, 11, 9, 15, 0); // 12:00 em Brasília
    let calls = 0;
    const baseUrl = await fake((_req, _b, res) => {
      calls++;
      res.writeHead(429, {
        'Content-Type': 'application/json',
        'X-RateLimit-Limit': '50',
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(Date.UTC(2026, 11, 10, 0, 0)),
      });
      res.end('{"error":{"code":429,"message":"Rate limit exceeded"}}');
    });
    const lines: string[] = [];
    const err = await collect(llm(baseUrl, { now: () => now, log: (l) => lines.push(l) })).catch((e) => e);
    expect(err.code).toBe('ai_daily_quota');
    expect(err.message).toBe('O limite diário gratuito do serviço de IA acabou. Ele volta às 21:00.');
    expect(calls).toBe(1);
    expect(lines[0]).toContain('remaining=0');
  });

  it('a mensagem "free-models-per-day" sem cabeçalhos também é cota diária (volta à 00:00 UTC)', async () => {
    const baseUrl = await fake((_req, _b, res) => {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end('{"error":{"code":429,"message":"Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day"}}');
    });
    const err = await collect(llm(baseUrl, { now: () => Date.UTC(2026, 11, 9, 3, 30) })).catch((e) => e);
    expect(err.code).toBe('ai_daily_quota');
    expect(err.message).toBe('O limite diário gratuito do serviço de IA acabou. Ele volta às 21:00.');
  });

  it('429 dentro do stream vira ai_busy e vai para o log', async () => {
    const baseUrl = await fake((_r, _b, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('data: {"choices":[{"delta":{"content":"ok "}}]}\n\n');
      res.write('data: {"error":{"code":429,"message":"Rate limit exceeded upstream"},"choices":[{"finish_reason":"error"}]}\n\n');
      res.end();
    });
    const lines: string[] = [];
    const err = await collect(llm(baseUrl, { log: (l) => lines.push(l) })).catch((e) => e);
    expect(err.code).toBe('ai_busy');
    expect(lines.join('\n')).toMatch(/\[tutor\] OpenRouter erro no stream m: 429 Rate limit exceeded upstream/);
  });

  it('cancelar durante a espera do 429 encerra sem erro e sem novo pedido', async () => {
    let calls = 0;
    const baseUrl = await fake((_req, _b, res) => {
      calls++;
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end('{"error":{"code":429,"message":"ocupado"}}');
    });
    const ctl = new AbortController();
    const out = await collect(llm(baseUrl, { sleep: async () => ctl.abort() }), ctl.signal);
    expect(out).toEqual([]);
    expect(calls).toBe(1);
  });

  it('cancelar pelo signal encerra sem erro', async () => {
    const baseUrl = await fake((_r, _b, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('data: {"choices":[{"delta":{"content":"a"}}]}\n\n');
      setTimeout(() => res.end(), 2000);
    });
    const ctl = new AbortController();
    const out: string[] = [];
    for await (const p of new OpenRouterLlm({ apiKey: 'k', model: 'm', baseUrl }).stream(request, ctl.signal)) {
      out.push(p);
      ctl.abort();
    }
    expect(out).toEqual(['a']);
  });
});
