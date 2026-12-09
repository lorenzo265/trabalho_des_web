import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LlmClient, TutorRequest } from '../src/modules/chat/llm';
import { searchMaterials } from '../src/modules/materials/search';
import { makeApp, parseSse, signup, sseParser, type TestApp } from './helpers';

vi.mock('../src/modules/materials/search', () => ({ searchMaterials: vi.fn(() => []) }));
const searchMock = vi.mocked(searchMaterials);

class SpyLlm implements LlmClient {
  requests: TutorRequest[] = [];
  constructor(readonly mode: 'demo' | 'openrouter' | 'anthropic') {}
  async *stream(req: TutorRequest) {
    this.requests.push(req);
    yield 'ok';
  }
}

async function chatWith(t: TestApp) {
  const { agent, user } = await signup(t.app, { name: 'Gustavo Peixoto' });
  const subjectId = (await agent.post('/api/subjects').send({ name: 'Móvel', color: '#2563EB' })).body.id as number;
  const thread = (await agent.post('/api/chats').send({ subjectId })).body;
  return { agent, user, thread, subjectId };
}
const ask = async (agent: any, threadId: number) =>
  parseSse((await agent.post(`/api/chats/${threadId}/messages`).send({ content: 'Explique telas' }).buffer(true).parse(sseParser)).body as string);

beforeEach(() => {
  searchMock.mockReset();
  searchMock.mockReturnValue([{ materialId: 1, fileName: 'aula1.pdf', folders: [], ref: 'p. 3', text: 'Telas e rotas.' }]);
});

describe('trechos dos materiais: o aluno pode desligar', () => {
  it('por padrão os trechos vão; PATCH /me desliga e liga de novo', async () => {
    const t = makeApp({ llm: new SpyLlm('anthropic') });
    const { agent, thread } = await chatWith(t);
    expect((await agent.get('/api/me')).body.user.aiShareMaterials).toBe(true);

    await ask(agent, thread.id);
    expect((t.llm as SpyLlm).requests[0]!.materials).toHaveLength(1);

    const off = await agent.patch('/api/me').send({ aiShareMaterials: false });
    expect(off.status).toBe(200);
    expect(off.body.user.aiShareMaterials).toBe(false);
    searchMock.mockClear();
    await ask(agent, thread.id);
    expect((t.llm as SpyLlm).requests[1]!.materials).toEqual([]);
    expect(searchMock).not.toHaveBeenCalled(); // nem busca: o texto dos materiais nem é lido

    expect((await agent.patch('/api/me').send({ aiShareMaterials: true })).body.user.aiShareMaterials).toBe(true);
    await ask(agent, thread.id);
    expect((t.llm as SpyLlm).requests[2]!.materials).toHaveLength(1);
  });

  it('outros campos do PATCH /me não mexem no interruptor, e ele não aceita lixo', async () => {
    const t = makeApp();
    const { agent } = await signup(t.app);
    await agent.patch('/api/me').send({ aiShareMaterials: false });
    expect((await agent.patch('/api/me').send({ name: 'Novo Nome' })).body.user).toMatchObject({ name: 'Novo Nome', aiShareMaterials: false });
    expect((await agent.patch('/api/me').send({ aiShareMaterials: 'não' })).status).toBe(422);
  });

  it('o interruptor é de cada aluno', async () => {
    const t = makeApp({ llm: new SpyLlm('anthropic') });
    const a = await chatWith(t);
    const b = await chatWith(t);
    await a.agent.patch('/api/me').send({ aiShareMaterials: false });
    await ask(b.agent, b.thread.id);
    expect((t.llm as SpyLlm).requests[0]!.materials).toHaveLength(1);
  });
});

describe('dado mínimo: os ids das propostas só vão quando o modo aceita propostas', () => {
  it.each([
    ['anthropic', true],
    ['demo', true],
    ['openrouter', false],
  ] as const)('modo %s: refs %s', async (mode, sent) => {
    const t = makeApp({ llm: new SpyLlm(mode) });
    const { agent, thread } = await chatWith(t);
    await ask(agent, thread.id);
    const req = (t.llm as SpyLlm).requests[0]!;
    if (sent) expect(req.refs?.subjects.map((s) => s.name)).toEqual(['Móvel']);
    else expect(req.refs).toBeUndefined();
  });
});
