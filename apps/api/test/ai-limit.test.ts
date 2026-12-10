import { aiQuotaSchema } from '@edumind/contracts';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { DAY, HOUR } from '../src/clock';
import { configProblems, loadConfig, type ApiConfig } from '../src/config';
import { SqliteRateLimiter } from '../src/lib/rate-limit';
import { LlmError, type LlmClient, type TutorRequest } from '../src/modules/chat/llm';
import { makeApp, parseSse, signup, sseParser, UA, device, type TestApp } from './helpers';

class SpyLlm implements LlmClient {
  requests: TutorRequest[] = [];
  constructor(readonly mode: 'demo' | 'openrouter' | 'anthropic') {}
  async *stream(req: TutorRequest) {
    this.requests.push(req);
    yield 'ok';
  }
}

/** IA real (OpenRouter) que manda `pieces` e depois falha com `error`. */
class FailingLlm implements LlmClient {
  readonly mode = 'openrouter' as const;
  constructor(private readonly pieces: string[], private readonly error: Error) {}
  async *stream() {
    for (const p of this.pieces) yield p;
    throw this.error;
  }
}

const realApp = (config: Partial<ApiConfig> = {}, mode: 'openrouter' | 'anthropic' = 'anthropic') =>
  makeApp({ llm: new SpyLlm(mode), config });

async function chatWith(t: TestApp) {
  const { agent, user } = await signup(t.app, { name: 'Gustavo Peixoto' });
  const thread = (await agent.post('/api/chats').send({})).body;
  return { agent, user, thread };
}

/** Uma pergunta; avança 5 s antes para o limite de 20 por minuto (outro mecanismo) nunca ser o que responde. */
async function ask(t: TestApp, agent: ReturnType<typeof device>, threadId: number, content = 'Explique') {
  t.clock.advance(5_000);
  return agent.post(`/api/chats/${threadId}/messages`).send({ content }).buffer(true).parse(sseParser);
}
const events = (res: { body: unknown }) => parseSse(res.body as string);
const quota = async (agent: ReturnType<typeof device>) => aiQuotaSchema.parse((await agent.get('/api/chats/quota')).body);

describe('teto diário de perguntas à IA (AI_DAILY_LIMIT)', () => {
  it('o padrão é 30: a 30ª pergunta passa e a 31ª recebe 429 com Retry-After e mensagem amigável', async () => {
    const t = realApp();
    expect(t.config.aiDailyLimit).toBe(30);
    const { agent, thread } = await chatWith(t);
    for (let i = 1; i <= 30; i++) {
      const res = await ask(t, agent, thread.id, `pergunta ${i}`);
      expect(res.status, `pergunta ${i}`).toBe(200);
      expect(events(res).at(-1)?.event).toBe('done');
    }
    const blocked = await agent.post(`/api/chats/${thread.id}/messages`).send({ content: 'a 31ª' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('ai_daily_limit');
    expect(blocked.body.error.message).toBe('Você usou as 30 perguntas de hoje ao Professor Tutor. Ele volta a responder em cerca de 24 h.');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(23 * 3600);
    expect(Number(blocked.headers['retry-after'])).toBeLessThanOrEqual(24 * 3600);
    // a pergunta barrada não foi gravada nem gasta IA
    expect((t.llm as SpyLlm).requests).toHaveLength(30);
    const saved = (await agent.get(`/api/chats/${thread.id}/messages`)).body.items as { content: string }[];
    expect(saved.map((m) => m.content)).not.toContain('a 31ª');
  });

  it('libera de novo 24 h depois da pergunta mais velha (relógio injetável)', async () => {
    const t = realApp({ aiDailyLimit: 2 });
    const { agent, thread } = await chatWith(t);
    expect((await ask(t, agent, thread.id)).status).toBe(200);
    t.clock.advance(HOUR);
    expect((await ask(t, agent, thread.id)).status).toBe(200);
    expect((await ask(t, agent, thread.id)).status).toBe(429);
    t.clock.advance(23 * HOUR - 30_000); // a primeira ainda não fez 24 h
    expect((await ask(t, agent, thread.id)).status).toBe(429);
    t.clock.advance(20_000);
    expect((await ask(t, agent, thread.id)).status).toBe(200);
    expect(await quota(agent)).toEqual({ limit: 2, remaining: 0 });
  });

  it('sobrevive a um limitador novo sobre o mesmo banco (deploy) e a uma conversa apagada', async () => {
    const t = realApp({ aiDailyLimit: 2 });
    const { agent, user, thread } = await chatWith(t);
    await ask(t, agent, thread.id);
    await ask(t, agent, thread.id);
    // "deploy": um limitador novo e uma aplicação nova sobre o mesmo banco
    expect(new SqliteRateLimiter(t.db, 2, DAY, t.clock.now).retryAfter(`ai:${user.id}`)).not.toBeNull();
    const restarted = createApp({ db: t.db, config: t.config, clock: t.clock.now, llm: new SpyLlm('anthropic'), scrape: t.scrape });
    const again = request.agent(restarted).set('User-Agent', UA.chromeWin);
    await again.post('/api/auth/login').send({ email: (await agent.get('/api/me')).body.user.email, password: 'senha-forte-1' });
    t.clock.advance(5_000);
    const blocked = await again.post(`/api/chats/${thread.id}/messages`).send({ content: 'depois do deploy' });
    expect(blocked.status).toBe(429);
    // apagar a conversa não devolve as perguntas
    expect((await again.delete(`/api/chats/${thread.id}`)).status).toBe(204);
    const fresh = (await again.post('/api/chats').send({})).body;
    expect((await again.post(`/api/chats/${fresh.id}/messages`).send({ content: 'em conversa nova' })).status).toBe(429);
    expect(await quota(again)).toEqual({ limit: 2, remaining: 0 });
  });

  it('cada aluno tem o seu teto', async () => {
    const t = realApp({ aiDailyLimit: 1 });
    const a = await chatWith(t);
    const b = await chatWith(t);
    expect((await ask(t, a.agent, a.thread.id)).status).toBe(200);
    expect((await ask(t, a.agent, a.thread.id)).status).toBe(429);
    expect((await ask(t, b.agent, b.thread.id)).status).toBe(200);
  });

  it('vale também para o OpenRouter', async () => {
    const t = realApp({ aiDailyLimit: 1 }, 'openrouter');
    const { agent, thread } = await chatWith(t);
    expect((await ask(t, agent, thread.id)).status).toBe(200);
    expect((await ask(t, agent, thread.id)).status).toBe(429);
  });

  it('no modo demonstração não vale: nada é gasto, nada é contado', async () => {
    const t = makeApp({ llm: new SpyLlm('demo'), config: { aiDailyLimit: 2 } });
    const { agent, thread } = await chatWith(t);
    for (let i = 0; i < 6; i++) expect((await ask(t, agent, thread.id)).status).toBe(200);
    expect(await quota(agent)).toEqual({ limit: null, remaining: null });
    // O limite por minuto do chat também grava na tabela (escopo `chat:`); o teto diário (`ai:`) não conta nada.
    expect((t.db.prepare("select count(*) n from rate_limit_hits where key like 'ai:%'").get() as { n: number }).n).toBe(0);
  });

  it('o limite de 20 por minuto continua valendo por cima e não gasta o teto diário', async () => {
    const t = realApp({ aiDailyLimit: 50 });
    const { agent, thread } = await chatWith(t);
    for (let i = 0; i < 20; i++) expect((await agent.post(`/api/chats/${thread.id}/messages`).send({ content: `p${i}` }).buffer(true).parse(sseParser)).status).toBe(200);
    const fast = await agent.post(`/api/chats/${thread.id}/messages`).send({ content: 'rápido demais' });
    expect(fast.status).toBe(429);
    expect(fast.body.error.code).toBe('rate_limited');
    expect(await quota(agent)).toEqual({ limit: 50, remaining: 30 });
  });
});

describe('GET /api/chats/quota (quantas perguntas restam hoje)', () => {
  it('exige login', async () => {
    const t = realApp();
    expect((await request(t.app).get('/api/chats/quota')).status).toBe(401);
  });

  it('começa no teto e cai a cada pergunta; mensagem barrada por outro motivo não gasta', async () => {
    const t = realApp();
    const { agent, thread } = await chatWith(t);
    expect(await quota(agent)).toEqual({ limit: 30, remaining: 30 });
    await ask(t, agent, thread.id);
    expect(await quota(agent)).toEqual({ limit: 30, remaining: 29 });
    expect((await agent.post(`/api/chats/${thread.id}/messages`).send({ content: '   ' })).status).toBe(422);
    expect(await quota(agent)).toEqual({ limit: 30, remaining: 29 });
  });

  it('pergunta que a IA não respondeu (erro antes de qualquer texto) não gasta', async () => {
    const t = makeApp({ llm: new FailingLlm([], new LlmError('ai_busy', 'A IA está muito ocupada agora.')) });
    const { agent, thread } = await chatWith(t);
    const res = await ask(t, agent, thread.id);
    expect(events(res).at(-1)).toMatchObject({ event: 'error', data: { code: 'ai_busy' } });
    expect(await quota(agent)).toEqual({ limit: 30, remaining: 30 });
  });

  it('falha inesperada no turno (fora do LlmError) também não gasta', async () => {
    const t = makeApp({ llm: new FailingLlm([], new Error('bug')) });
    const { agent, thread } = await chatWith(t);
    const res = await ask(t, agent, thread.id);
    expect(events(res).at(-1)?.event).toBe('error');
    expect(await quota(agent)).toEqual({ limit: 30, remaining: 30 });
  });

  it('se a IA chegou a responder parte do texto antes de falhar, a pergunta conta', async () => {
    const t = makeApp({ llm: new FailingLlm(['Começo da resposta'], new LlmError('ai_busy', 'A IA está muito ocupada agora.')) });
    const { agent, thread } = await chatWith(t);
    const res = await ask(t, agent, thread.id);
    expect(events(res).some((e) => e.event === 'token')).toBe(true);
    expect(await quota(agent)).toEqual({ limit: 30, remaining: 29 });
  });

  it('o teto de um aluno não aparece para outro', async () => {
    const t = realApp({ aiDailyLimit: 5 });
    const a = await chatWith(t);
    const b = await chatWith(t);
    await ask(t, a.agent, a.thread.id);
    expect(await quota(b.agent)).toEqual({ limit: 5, remaining: 5 });
  });
});

describe('AI_DAILY_LIMIT na configuração', () => {
  it('padrão 30; lê o valor do ambiente', () => {
    expect(loadConfig({}).aiDailyLimit).toBe(30);
    expect(loadConfig({ AI_DAILY_LIMIT: '12' }).aiDailyLimit).toBe(12);
    expect(configProblems(loadConfig({ AI_DAILY_LIMIT: '12' }))).toEqual([]);
  });

  it('valor que não é um inteiro de 1 em diante impede subir, dizendo qual variável', () => {
    for (const bad of ['0', '-3', 'muitas', '2.5']) {
      const problems = configProblems(loadConfig({ AI_DAILY_LIMIT: bad }));
      expect(problems, bad).toHaveLength(1);
      expect(problems[0]).toMatch(/AI_DAILY_LIMIT/);
    }
  });
});
