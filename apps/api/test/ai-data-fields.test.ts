import { AI_DATA_FIELDS, appConfigSchema, type AiDataKey, type StudyAnswersInput } from '@edumind/contracts';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configProblems, loadConfig } from '../src/config';
import type { LlmClient, TutorRequest } from '../src/modules/chat/llm';
import { renderTutorPrompt } from '../src/modules/chat/prompt';
import { aiProviderLabel } from '../src/modules/chat/select';
import { searchMaterials } from '../src/modules/materials/search';
import { makeApp, parseSse, signup, sseParser, type TestApp } from './helpers';

vi.mock('../src/modules/materials/search', () => ({ searchMaterials: vi.fn(() => []) }));
const searchMock = vi.mocked(searchMaterials);

/** IA falsa que guarda o pedido que o turno montou. `mode` escolhe se o turno trata a IA como Claude, OpenRouter ou demo. */
class SpyLlm implements LlmClient {
  requests: TutorRequest[] = [];
  constructor(readonly mode: 'demo' | 'openrouter' | 'anthropic') {}
  async *stream(req: TutorRequest) {
    this.requests.push(req);
    yield 'ok';
  }
}

const answers: StudyAnswersInput = {
  weeklyHours: 8, days: [1, 2, 3, 4, 5], period: 'noite', focus: 'medio', strategies: ['reler'], examPrep: 'vespera',
  assignmentStart: 'perto_do_prazo', selfCheck: 'familiar', hardSubjects: [], anxiety: 'nervoso', distraction: 'celular',
  practice: 'questoes', goal: 'passar',
};

/** Um aluno com TUDO o que o contexto do Tutor sabe contar: disciplina, tópico, aula, trabalhos com nota, meta, diagnóstico e materiais. */
async function richStudent(t: TestApp) {
  const { agent, user } = await signup(t.app, { name: 'Gustavo Peixoto' });
  expect((await agent.post('/api/sync')).status).toBe(202);
  await t.services.waitForSyncs();
  const subjects = (await agent.get('/api/subjects')).body.items as { id: number; name: string }[];
  const dm = subjects.find((s) => s.name === 'Desenvolvimento Móvel')!;
  await agent.post(`/api/subjects/${dm.id}/topics`).send({ title: 'Navegação entre telas' });
  await agent.post('/api/goals').send({ subjectId: dm.id, goalDate: '2026-10-24', description: 'Revisar o DER' });
  await agent.put('/api/study-profile').send(answers);
  // uma nota lançada: a Situação passa a ter Projeção de notas
  t.db.prepare("insert into assignments (user_id, subject_id, external_id, title, due_date, status, grade, updated_at) values (?, ?, 'c1-a0', 'Lista 1', '2026-10-10', 'corrigido', 8, 'x')").run(user.id, dm.id);
  const thread = (await agent.post('/api/chats').send({ subjectId: dm.id })).body;
  return { agent, user, thread, subjectId: dm.id };
}
const ask = async (agent: any, threadId: number, content = 'Me explica navegação entre telas') =>
  parseSse((await agent.post(`/api/chats/${threadId}/messages`).send({ content, today: '2026-10-23' }).buffer(true).parse(sseParser)).body as string);

/**
 * Cada seção do pedido ao Tutor (`TutorRequest`) tem de estar coberta por um item de `AI_DATA_FIELDS`. Quem acrescentar uma
 * seção nova ao pedido e não a esta tabela (nem à lista) quebra este teste: o aviso ao aluno não pode ficar para trás.
 */
const COVERAGE: Record<string, AiDataKey | null> = {
  student: 'student',
  subjectName: 'subject',
  'study.today': null, // a data local de hoje: não é dado do aluno
  'study.subject': 'subject',
  'study.topics': 'topics',
  'study.openTopicsBySubject': 'topics',
  'study.lessons': 'lessons',
  'study.assignments': 'assignments',
  'study.staleAssignments': 'assignments',
  'study.grades': 'grades',
  'study.plan': 'plan',
  materials: 'materials',
  history: 'history',
  'refs.today': null,
  'refs.subjects': 'proposals',
  'refs.topics': 'proposals',
  'refs.goals': 'proposals',
  'refs.assignments': 'proposals',
  work: 'brief', // só no modo trabalho (conversa de um trabalho): o enunciado colado e o degrau da Escada de dicas
};

/** Os caminhos que o pedido realmente tem: `student`, `study.topics`, `refs.goals`… (um nível dentro de `study` e `refs`). */
function requestPaths(req: TutorRequest): string[] {
  return Object.entries(req).flatMap(([k, v]) =>
    (k === 'study' || k === 'refs') && v ? Object.keys(v).map((sub) => `${k}.${sub}`) : [k],
  );
}

beforeEach(() => {
  searchMock.mockReset();
  searchMock.mockReturnValue([{ materialId: 1, fileName: 'aula1.pdf', folders: ['Semana 1'], ref: 'p. 3', text: 'Telas e rotas.' }]);
});

describe('AI_DATA_FIELDS contra o pedido que o turno monta', () => {
  it('toda seção do pedido está coberta pela lista, e todo item da lista cobre alguma seção', async () => {
    const t = makeApp({ llm: new SpyLlm('anthropic') });
    const llm = t.llm as SpyLlm;
    const { agent, thread } = await richStudent(t);
    expect((await ask(agent, thread.id)).at(-1)?.event).toBe('done');
    const req = llm.requests[0]!;

    const paths = requestPaths(req);
    // o aluno de teste tem tudo (menos o modo trabalho, testado abaixo): nenhuma seção esperada pode faltar (senão o teste não prova nada)
    expect(paths.sort()).toEqual(Object.keys(COVERAGE).filter((k) => k !== 'work').sort());
    for (const p of paths) expect(Object.keys(COVERAGE), `a seção "${p}" do pedido não está na tabela COVERAGE deste teste`).toContain(p);

    const covered = new Set(Object.values(COVERAGE).filter((k): k is AiDataKey => k !== null));
    for (const f of AI_DATA_FIELDS) expect(covered, `o item "${f.key}" de AI_DATA_FIELDS não corresponde a nenhuma seção do pedido`).toContain(f.key);
    for (const k of covered) expect(AI_DATA_FIELDS.map((f) => f.key), `a seção coberta por "${k}" não tem item em AI_DATA_FIELDS`).toContain(k);
  });

  it('no modo trabalho o pedido leva o trabalho e o enunciado, e não leva a situação de estudos nem os ids de proposta', async () => {
    const t = makeApp({ llm: new SpyLlm('anthropic') });
    const { agent } = await richStudent(t);
    const items = (await agent.get('/api/assignments')).body.items as { id: number; title: string }[];
    const assignmentId = items.find((a) => a.title === 'Projeto G2')!.id;
    await agent.put(`/api/assignments/${assignmentId}/track`).send({ brief: 'Entregue o DER.' });
    const workThread = (await agent.post(`/api/assignments/${assignmentId}/thread`)).body;
    expect((await ask(agent, workThread.id)).at(-1)?.event).toBe('done');
    const req = (t.llm as SpyLlm).requests[0]!;
    const paths = requestPaths(req);
    for (const p of paths) expect(Object.keys(COVERAGE), `a seção "${p}" do pedido não está na tabela COVERAGE deste teste`).toContain(p);
    expect(paths).toContain('work');
    expect(paths.some((p) => p.startsWith('refs'))).toBe(false);
    // `study` fica no pedido (o tipo o exige), mas o prompt do modo trabalho não o envia à IA
    const sent = renderTutorPrompt(req);
    expect(sent.situation).not.toContain('<dados_do_aluno>');
    expect(sent.proposalRefs).toBeNull();
  });

  it('o conteúdo que o aviso promete mesmo vai: diagnóstico, descrição de meta e sala da aula', async () => {
    const t = makeApp({ llm: new SpyLlm('anthropic') });
    const { agent, thread } = await richStudent(t);
    await ask(agent, thread.id);
    const req = (t.llm as SpyLlm).requests[0]!;
    expect(req.study.plan?.headline).toBeTruthy();
    expect(req.refs?.goals.map((g) => g.description)).toContain('Revisar o DER');
    expect(req.study.lessons.some((l) => l.room !== null)).toBe(true);
    expect(req.study.grades).toBeDefined();
  });

  it('só um item da lista é exclusivo do Claude (os ids de propostas), e é o que o OpenRouter não recebe', () => {
    expect(AI_DATA_FIELDS.filter((f) => 'proposalsOnly' in f).map((f) => f.key)).toEqual(['proposals']);
  });
});

describe('aiProvider em /config', () => {
  const provider = async (env: Record<string, string>, mode: 'demo' | 'openrouter' | 'anthropic') => {
    const { anthropicApiKey, openRouterApiKey, llmModel, llmFallbackModels } = loadConfig(env);
    const t = makeApp({ llm: new SpyLlm(mode), config: { anthropicApiKey, openRouterApiKey, llmModel, llmFallbackModels } });
    return appConfigSchema.parse((await request(t.app).get('/api/config')).body);
  };

  it('Claude: "Anthropic (Claude)"', async () => {
    expect(await provider({ TUTOR_ANTHROPIC_API_KEY: 'k' }, 'anthropic')).toMatchObject({ aiMode: 'anthropic', aiProvider: 'Anthropic (Claude)' });
  });

  it('OpenRouter: o nome do modelo configurado', async () => {
    expect(await provider({ OPENROUTER_API_KEY: 'k', LLM_MODEL: 'meta/modelo-x' }, 'openrouter')).toMatchObject({ aiMode: 'openrouter', aiProvider: 'OpenRouter: meta/modelo-x' });
    expect(await provider({ OPENROUTER_API_KEY: 'k' }, 'openrouter')).toMatchObject({ aiProvider: 'OpenRouter: anthropic/claude-haiku-4.5' });
  });

  it('OpenRouter com modelos de reserva: diz quantos', async () => {
    const env = { OPENROUTER_API_KEY: 'k', LLM_MODEL: 'a/x:free', LLM_FALLBACK_MODELS: 'b/y:free, c/z:free' };
    expect(await provider(env, 'openrouter')).toMatchObject({ aiProvider: 'OpenRouter: a/x:free (+2 reservas)' });
    expect(aiProviderLabel('openrouter', loadConfig({ ...env, LLM_FALLBACK_MODELS: 'b/y:free' }))).toBe('OpenRouter: a/x:free (+1 reserva)');
  });

  it('sem chave: "demonstração"', async () => {
    expect(await provider({}, 'demo')).toMatchObject({ aiMode: 'demo', aiProvider: 'demonstração' });
  });

  it('o rótulo é calculado onde o provedor é escolhido (pickLlm), pela mesma precedência', () => {
    expect(aiProviderLabel('anthropic', loadConfig({ TUTOR_ANTHROPIC_API_KEY: 'k', OPENROUTER_API_KEY: 'o' }))).toBe('Anthropic (Claude)');
    expect(aiProviderLabel('openrouter', loadConfig({ OPENROUTER_API_KEY: 'o' }))).toBe('OpenRouter: anthropic/claude-haiku-4.5');
    expect(aiProviderLabel('demo', loadConfig({}))).toBe('demonstração');
  });
});

describe('LLM_FALLBACK_MODELS', () => {
  it('lista separada por vírgula, sem espaços, repetidos nem o próprio LLM_MODEL; vazia por padrão', () => {
    expect(loadConfig({}).llmFallbackModels).toEqual([]);
    const c = loadConfig({ LLM_MODEL: 'a/x:free', LLM_FALLBACK_MODELS: ' b/y:free ,, a/x:free, b/y:free,c/z:free ' });
    expect(c.llmFallbackModels).toEqual(['b/y:free', 'c/z:free']);
  });

  it('reserva paga depois de um modelo :free impede subir: ela cobraria quando o grátis estivesse ocupado', () => {
    expect(configProblems(loadConfig({ LLM_MODEL: 'a/x:free', LLM_FALLBACK_MODELS: 'b/y:free,c/z:free' }))).toEqual([]);
    expect(configProblems(loadConfig({ LLM_MODEL: 'a/x:free', LLM_FALLBACK_MODELS: 'b/y:free,c/pago' })).join()).toMatch(/LLM_FALLBACK_MODELS.*c\/pago/);
    expect(configProblems(loadConfig({ LLM_MODEL: 'a/pago', LLM_FALLBACK_MODELS: 'b/outro-pago' }))).toEqual([]);
  });
});
