import { describe, expect, it } from 'vitest';
import type { ScrapeResult } from '@edumind/contracts';
import { MINUTE } from '../src/clock';
import { proposalRefs } from '../src/modules/proposals/refs';
import { loadStudentSituation } from '../src/modules/situation';
import { T0, makeApp, signup, type TestApp } from './helpers';

/**
 * Dono de cada dado (ADR 0001): o LEX manda no que lê, o aluno anota por cima. Todas as leituras entram pelo mesmo
 * caminho do favorito (`POST /api/lex/import`).
 */

const TODAY = '2026-10-23';

type CourseSpec = { id: string; name: string; professor?: string | null; lessons?: { id: string; date: string }[]; assignments?: { id: string; title: string; due?: string; status?: 'pendente' | 'entregue' | 'corrigido'; grade?: number | null }[] };

const reading = (courses: CourseSpec[], fetchedAt = T0): ScrapeResult => ({
  source: 'portal',
  fetchedAt,
  courses: courses.map((c) => ({
    externalId: c.id,
    name: c.name,
    professor: c.professor ?? null,
    room: null,
    lessons: (c.lessons ?? []).map((l) => ({ externalId: l.id, date: l.date, start: '19:00', end: '20:30', topic: null, room: null })),
    assignments: (c.assignments ?? []).map((a) => ({
      externalId: a.id,
      title: a.title,
      description: null,
      dueDate: a.due ?? '2026-10-25',
      status: a.status ?? 'pendente',
      grade: a.grade ?? null,
    })),
  })),
});

const REDES: CourseSpec = {
  id: 'c-redes',
  name: 'Redes de Computadores II',
  professor: 'Prof. Ana',
  assignments: [
    { id: 'a-lista', title: 'Lista 1' },
    { id: 'a-projeto', title: 'Projeto final', due: '2026-10-28' },
  ],
};
const BANCO: CourseSpec = { id: 'c-bd', name: 'Banco de Dados', assignments: [{ id: 'a-er', title: 'Modelo ER', due: '2026-10-27' }] };

async function student(t: TestApp, first: ScrapeResult = reading([REDES, BANCO])) {
  const s = await signup(t.app);
  const res = await s.agent.post('/api/lex/import').send(first);
  expect(res.status).toBe(201);
  return s;
}
type Agent = Awaited<ReturnType<typeof student>>['agent'];

const importing = (agent: Agent, r: ScrapeResult) => agent.post('/api/lex/import').send(r);
const assignmentsOf = async (agent: Agent) => (await agent.get('/api/assignments')).body.items as { id: number; title: string; leftLexAt: string | null; deliveredOutsideAt: string | null; weight: number; status: string }[];
const subjectsOf = async (agent: Agent) => (await agent.get('/api/subjects')).body.items as { id: number; name: string; officialName: string | null; alias: string | null; leftLexAt: string | null; hiddenAt: string | null; professor: string | null; room: string | null }[];
const planItems = async (agent: Agent) => (await agent.get(`/api/study-plan?today=${TODAY}`)).body.days.flatMap((d: { items: { title: string; assignmentId: number | null }[] }) => d.items) as { title: string; assignmentId: number | null }[];

describe('trabalho que some do LEX', () => {
  it('ganha a marca "saiu do LEX", sai das contas e volta quando o LEX o traz de novo', async () => {
    const t = makeApp();
    const { agent, user } = await student(t);
    const lista = (await assignmentsOf(agent)).find((a) => a.title === 'Lista 1')!;
    const redes = (await subjectsOf(agent)).find((s) => s.name === 'Redes de Computadores II')!;
    expect(lista.leftLexAt).toBeNull();
    expect((await agent.get(`/api/subjects/${redes.id}/grades?today=${TODAY}`)).body.remainingCount).toBe(2);
    expect((await planItems(agent)).some((i) => i.assignmentId === lista.id)).toBe(true);
    const refs = () => proposalRefs(t.db, user.id, loadStudentSituation(t.db, user.id, TODAY), null).assignments.map((a) => a.id);
    expect(refs()).toContain(lista.id);

    // O LEX deixou de trazer "Lista 1" (a disciplina continua lá).
    t.clock.advance(5 * MINUTE);
    const gone = await importing(agent, reading([{ ...REDES, assignments: REDES.assignments!.slice(1) }, BANCO], new Date(t.clock.now()).toISOString()));
    expect(gone.status).toBe(201);
    expect(gone.body.stats).toMatchObject({ leftLex: 1 });

    const after = (await assignmentsOf(agent)).find((a) => a.id === lista.id)!;
    expect(after.leftLexAt).toBe('2026-10-23T15:05:00.000Z'); // nada foi apagado: só marcado
    expect((await agent.get(`/api/subjects/${redes.id}/grades?today=${TODAY}`)).body).toMatchObject({
      remainingCount: 1,
      items: expect.arrayContaining([expect.objectContaining({ id: lista.id, leftLexAt: '2026-10-23T15:05:00.000Z', share: 0 })]),
    });
    expect((await planItems(agent)).some((i) => i.assignmentId === lista.id)).toBe(false);
    expect(refs()).not.toContain(lista.id);
    expect((await agent.get('/api/calendar.ics')).text).not.toContain('Lista 1');

    // Importar de novo sem ele não muda a data da marca.
    t.clock.advance(5 * MINUTE);
    const again = await importing(agent, reading([{ ...REDES, assignments: REDES.assignments!.slice(1) }, BANCO], new Date(t.clock.now()).toISOString()));
    expect(again.body.stats).toMatchObject({ leftLex: 0 });
    expect((await assignmentsOf(agent)).find((a) => a.id === lista.id)!.leftLexAt).toBe('2026-10-23T15:05:00.000Z');

    // O LEX voltou a trazer: a marca some e ele volta para as contas.
    t.clock.advance(5 * MINUTE);
    await importing(agent, reading([REDES, BANCO], new Date(t.clock.now()).toISOString()));
    expect((await assignmentsOf(agent)).find((a) => a.id === lista.id)!.leftLexAt).toBeNull();
    expect((await agent.get(`/api/subjects/${redes.id}/grades?today=${TODAY}`)).body.remainingCount).toBe(2);
    expect((await planItems(agent)).some((i) => i.assignmentId === lista.id)).toBe(true);
  });

  it('só marca nas disciplinas que vieram na leitura; trabalho com nota também é só marcado, nunca apagado', async () => {
    const t = makeApp();
    const { agent } = await student(t, reading([{ ...REDES, assignments: [{ id: 'a-nota', title: 'Prova 1', status: 'corrigido', grade: 8 }, ...REDES.assignments!] }, BANCO]));
    // Só Redes veio; Banco de Dados (fora da leitura) não perde os trabalhos.
    t.clock.advance(MINUTE);
    await importing(agent, reading([{ ...REDES, assignments: [] }], new Date(t.clock.now()).toISOString()));
    const list = await assignmentsOf(agent);
    expect(list.filter((a) => a.leftLexAt !== null).map((a) => a.title).sort()).toEqual(['Lista 1', 'Projeto final', 'Prova 1']);
    expect(list.find((a) => a.title === 'Modelo ER')!.leftLexAt).toBeNull();
    expect(list).toHaveLength(4); // nada apagado
  });
});

describe('disciplina que some do LEX', () => {
  it('é marcada (período anterior), nada é apagado e os trabalhos dela ficam sem marca', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    t.clock.advance(MINUTE);
    await importing(agent, reading([REDES], new Date(t.clock.now()).toISOString()));
    const subjects = await subjectsOf(agent);
    expect(subjects.map((s) => [s.name, s.leftLexAt])).toEqual([
      ['Banco de Dados', '2026-10-23T15:01:00.000Z'],
      ['Redes de Computadores II', null],
    ]);
    const modelo = (await assignmentsOf(agent)).find((a) => a.title === 'Modelo ER')!;
    expect(modelo.leftLexAt).toBeNull(); // o período anterior mantém as notas e os trabalhos

    // Se o LEX voltar a trazer a disciplina, ela volta do período anterior.
    t.clock.advance(MINUTE);
    await importing(agent, reading([REDES, BANCO], new Date(t.clock.now()).toISOString()));
    expect((await subjectsOf(agent)).every((s) => s.leftLexAt === null)).toBe(true);
  });

  it('uma leitura sem nenhuma disciplina não marca nada', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    t.clock.advance(MINUTE);
    const empty = await importing(agent, reading([], new Date(t.clock.now()).toISOString()));
    expect(empty.status).toBe(201);
    expect((await subjectsOf(agent)).every((s) => s.leftLexAt === null)).toBe(true);
    expect((await assignmentsOf(agent)).every((a) => a.leftLexAt === null)).toBe(true);
  });

  it('disciplina manual nunca é marcada, e o aluno só marca as dele', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    await agent.post('/api/subjects').send({ name: 'Inglês', color: '#059669' });
    const other = await signup(t.app);
    await importing(other.agent, reading([REDES]));
    t.clock.advance(MINUTE);
    await importing(agent, reading([REDES], new Date(t.clock.now()).toISOString()));
    expect((await subjectsOf(agent)).find((s) => s.name === 'Inglês')!.leftLexAt).toBeNull();
    expect((await subjectsOf(other.agent)).every((s) => s.leftLexAt === null)).toBe(true);
  });
});

describe('leitura velha', () => {
  const at = (t: TestApp, minutes: number) => new Date(Date.parse(T0) + minutes * MINUTE).toISOString();
  const runs = (t: TestApp) => (t.db.prepare('select count(*) c from sync_runs').get() as { c: number }).c;

  it('recusa com 409 stale_reading, sem criar registro de sincronização nem mexer nos dados', async () => {
    const t = makeApp();
    const { agent } = await signup(t.app);
    t.clock.advance(60 * MINUTE);
    expect((await importing(agent, reading([REDES, BANCO], at(t, 60)))).status).toBe(201);
    const before = runs(t);

    const stale = await importing(agent, reading([{ ...REDES, name: 'Nome velho', assignments: [] }], at(t, 30)));
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: 'stale_reading' });
    expect(stale.body.error.message).toMatch(/mais antiga que a última/);
    expect(runs(t)).toBe(before); // nem um registro de erro
    expect((await subjectsOf(agent)).map((s) => s.name)).toContain('Redes de Computadores II'); // nada foi sobrescrito
    expect((await assignmentsOf(agent)).every((a) => a.leftLexAt === null)).toBe(true);
  });

  it('aceita a mesma leitura, uma mais nova e uma até 10 minutos mais velha (relógio desajustado)', async () => {
    const t = makeApp();
    const { agent } = await signup(t.app);
    t.clock.advance(60 * MINUTE);
    await importing(agent, reading([REDES], at(t, 60)));
    expect((await importing(agent, reading([REDES], at(t, 60)))).status).toBe(201); // a mesma leitura
    expect((await importing(agent, reading([REDES], at(t, 55)))).status).toBe(201); // 5 min mais velha
    expect((await importing(agent, reading([REDES], at(t, 50)))).status).toBe(201); // exatamente 10 min
    expect((await importing(agent, reading([REDES], at(t, 49)))).status).toBe(409); // 11 min
    expect((await importing(agent, reading([REDES], at(t, 61)))).status).toBe(201); // mais nova (adiantada: vale "agora")
  });

  it('grava o instante da leitura (no máximo "agora") e cada aluno tem a sua última leitura', async () => {
    const t = makeApp();
    const a = await signup(t.app);
    const b = await signup(t.app);
    const run = await importing(a.agent, reading([REDES], at(t, 0)));
    expect(run.body.fetchedAt).toBe(T0);
    const future = await importing(a.agent, reading([REDES], at(t, 24 * 60)));
    expect(future.body.fetchedAt).toBe(T0); // relógio do navegador adiantado: vale o do servidor
    expect((await a.agent.get('/api/sync')).body.last.fetchedAt).toBe(T0);
    // A leitura do outro aluno não é comparada com a deste.
    t.clock.advance(60 * MINUTE);
    await importing(a.agent, reading([REDES], at(t, 60)));
    expect((await importing(b.agent, reading([REDES], at(t, 0)))).status).toBe(201);
  });

  it('sincronização do servidor com leitura velha vira erro no registro, sem importar', async () => {
    const t = makeApp(); // o leitor de mentira devolve uma leitura de T0
    const { agent } = await signup(t.app);
    t.clock.advance(60 * MINUTE);
    await importing(agent, reading([REDES], at(t, 60)));
    expect((await agent.post('/api/sync')).status).toBe(202);
    await t.services.waitForSyncs();
    const last = (await agent.get('/api/sync')).body.last;
    expect(last).toMatchObject({ status: 'error', stats: null });
    expect(last.error).toMatch(/mais antiga que a última/);
    expect((await subjectsOf(agent)).map((s) => s.name)).toEqual(['Redes de Computadores II']); // a leitura de demonstração não entrou
  });
});

describe('apelido e campos do LEX', () => {
  const patch = (agent: Agent, id: number, body: object) => agent.patch(`/api/subjects/${id}`).send(body);
  const redesOf = async (agent: Agent) => (await subjectsOf(agent)).find((s) => s.officialName?.startsWith('Redes'))!;

  it('o apelido sobrevive à importação; renomear no LEX muda só o nome oficial', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const redes = await redesOf(agent);
    expect(redes).toMatchObject({ name: 'Redes de Computadores II', officialName: 'Redes de Computadores II', alias: null });

    const aliased = await patch(agent, redes.id, { alias: '  Redes  ' });
    expect(aliased.status).toBe(200);
    expect(aliased.body).toMatchObject({ name: 'Redes', alias: 'Redes', officialName: 'Redes de Computadores II' });

    t.clock.advance(MINUTE);
    const renamed = await importing(agent, reading([{ ...REDES, name: 'Redes de Computadores III' }, BANCO], new Date(t.clock.now()).toISOString()));
    expect(renamed.body.stats.updated).toBeGreaterThanOrEqual(1);
    expect(await redesOf(agent)).toMatchObject({ id: redes.id, name: 'Redes', alias: 'Redes', officialName: 'Redes de Computadores III' });
    expect(await subjectsOf(agent)).toHaveLength(2); // nada duplicado

    // Importar de novo igual não conta mudança nenhuma.
    t.clock.advance(MINUTE);
    const same = await importing(agent, reading([{ ...REDES, name: 'Redes de Computadores III' }, BANCO], new Date(t.clock.now()).toISOString()));
    expect(same.body.stats).toMatchObject({ created: 0, updated: 0 });

    // Limpar o apelido (texto vazio) volta ao nome do LEX.
    const cleared = await patch(agent, redes.id, { alias: '' });
    expect(cleared.body).toMatchObject({ name: 'Redes de Computadores III', alias: null });
  });

  it('sem apelido, o nome exibido acompanha o nome do LEX', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    t.clock.advance(MINUTE);
    await importing(agent, reading([{ ...REDES, name: 'Redes II (2026)' }, BANCO], new Date(t.clock.now()).toISOString()));
    expect((await redesOf(agent))).toMatchObject({ name: 'Redes II (2026)', officialName: 'Redes II (2026)' });
  });

  it('apelido repetido de outra disciplina dá 409; o igual ao nome do LEX só limpa o apelido', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const redes = await redesOf(agent);
    const taken = await patch(agent, redes.id, { alias: 'banco de dados' });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatchObject({ code: 'name_taken', message: 'Você já tem uma disciplina com esse nome.' });
    await patch(agent, redes.id, { alias: 'Redes' });
    const same = await patch(agent, redes.id, { alias: 'redes de computadores ii' });
    expect(same.body).toMatchObject({ alias: null, name: 'Redes de Computadores II' });
  });

  it('422 lex_owned para nome e professor de disciplina do LEX; valores iguais passam; sala, cor e média são do aluno', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const redes = await redesOf(agent);
    for (const body of [{ name: 'Outro nome' }, { professor: 'Outra pessoa' }, { professor: null }]) {
      const res = await patch(agent, redes.id, body);
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('lex_owned');
      expect(res.body.error.message).toMatch(/vem do LEX/);
    }
    // O modal atual manda tudo junto, com os valores que já estão gravados: passa.
    const ok = await patch(agent, redes.id, { name: 'Redes de Computadores II', professor: 'Prof. Ana', room: 'Lab 3', color: '#D97706', targetAverage: 8 });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ room: 'Lab 3', color: '#D97706', targetAverage: 8, professor: 'Prof. Ana' });
    // Com apelido, o modal manda o nome exibido (o apelido): também é "igual ao gravado".
    await patch(agent, redes.id, { alias: 'Redes' });
    expect((await patch(agent, redes.id, { name: 'Redes', professor: 'Prof. Ana' })).status).toBe(200);
    // A sala que o LEX informar depois ganha; a que o aluno pôs fica quando o LEX não informa.
    t.clock.advance(MINUTE);
    await importing(agent, reading([REDES, BANCO], new Date(t.clock.now()).toISOString()));
    expect((await redesOf(agent)).room).toBe('Lab 3');
  });

  it('disciplina manual é editável por inteiro e não tem apelido (422)', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const mine = (await agent.post('/api/subjects').send({ name: 'Inglês', color: '#059669' })).body as { id: number; source: string; officialName: string | null };
    expect(mine).toMatchObject({ source: 'manual', officialName: null, alias: null });
    const renamed = await patch(agent, mine.id, { name: 'Inglês Técnico', professor: 'Mr. Smith' });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: 'Inglês Técnico', professor: 'Mr. Smith' });
    const alias = await patch(agent, mine.id, { alias: 'English' });
    expect(alias.status).toBe(422);
    expect(alias.body.error.message).toMatch(/apelido/);
  });

  it('vincular pelo nome a uma disciplina manual passa a ser do LEX (nome oficial, source scraper)', async () => {
    const t = makeApp();
    const { agent } = await signup(t.app);
    const mine = (await agent.post('/api/subjects').send({ name: 'banco de dados', color: '#059669' })).body as { id: number };
    await agent.post('/api/subjects/' + mine.id + '/topics').send({ title: 'Normalização' });
    await importing(agent, reading([BANCO]));
    const [linked] = await subjectsOf(agent);
    expect(linked).toMatchObject({ id: mine.id, name: 'Banco de Dados', officialName: 'Banco de Dados', alias: null });
    expect((await agent.get(`/api/subjects/${mine.id}`)).body.source).toBe('scraper');
    expect((await agent.get(`/api/subjects/${mine.id}/topics`)).body.items).toHaveLength(1); // o que o aluno anotou fica
  });

  it('nome oficial igual ao nome de outra disciplina é desambiguado; o nome oficial fica como veio', async () => {
    const t = makeApp();
    const { agent } = await signup(t.app);
    await agent.post('/api/subjects').send({ name: 'Banco de Dados', color: '#059669' });
    await importing(agent, reading([{ id: 'c-outra', name: 'Banco de Dados', assignments: [] }]));
    const subjects = await subjectsOf(agent);
    expect(subjects).toHaveLength(1); // vinculou pelo nome, nada duplicado
    t.clock.advance(MINUTE);
    await importing(agent, reading([{ id: 'c-outra', name: 'Banco de Dados' }, { id: 'c-novo', name: 'banco de dados' }], new Date(t.clock.now()).toISOString()));
    const after = await subjectsOf(agent);
    expect(after.map((s) => s.name).sort()).toEqual(['Banco de Dados', 'banco de dados (c-novo)']);
    expect(after.find((s) => s.name === 'banco de dados (c-novo)')!.officialName).toBe('banco de dados');
  });
});

describe('o Tutor vê o apelido e o nome do LEX', () => {
  it('"Redes (no LEX: Redes de Computadores II)" no contexto da conversa; sem apelido, só o nome', async () => {
    const { renderTutorPrompt, toPlainChat } = await import('../src/modules/chat/prompt');
    const { demoAnswer } = await import('../src/modules/chat/demo');
    const requests: import('../src/modules/chat/llm').TutorRequest[] = [];
    const llm: import('../src/modules/chat/llm').LlmClient = {
      mode: 'demo',
      async *stream(req) {
        requests.push(req);
        yield 'ok';
      },
    };
    const t = makeApp({ llm });
    const { agent } = await student(t);
    const redes = (await subjectsOf(agent)).find((s) => s.name === 'Redes de Computadores II')!;
    const ask = async () => {
      const thread = (await agent.post('/api/chats').send({ subjectId: redes.id })).body;
      await agent.post(`/api/chats/${thread.id}/messages`).send({ content: 'oi', today: TODAY }).buffer(true).parse((res, cb) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => (data += c));
        res.on('end', () => cb(null, data));
      });
      return requests.at(-1)!;
    };
    expect(toPlainChat(renderTutorPrompt(await ask())).system).not.toContain('no LEX:');

    await agent.patch(`/api/subjects/${redes.id}`).send({ alias: 'Redes' });
    const req = await ask();
    const system = toPlainChat(renderTutorPrompt(req)).system;
    expect(system).toContain('disciplina "Redes" (no LEX: "Redes de Computadores II")');
    expect(system).toContain('Disciplina em foco: Redes (no LEX: Redes de Computadores II)');
    expect(demoAnswer(req)).toContain('**Redes (no LEX: Redes de Computadores II)**');
  });
});

describe('ocultar em vez de apagar', () => {
  const hide = (agent: Agent, id: number, hidden = true) => agent.patch(`/api/subjects/${id}`).send({ hidden });
  const withLessons = (): CourseSpec[] => [{ ...REDES, lessons: [{ id: 'l-redes', date: '2026-10-26' }] }, { ...BANCO, lessons: [{ id: 'l-bd', date: '2026-10-27' }] }];

  it('disciplina do LEX ainda presente não se apaga (409 lex_subject); manual e de período anterior, sim', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const [banco, redes] = await subjectsOf(agent);
    const refused = await agent.delete(`/api/subjects/${redes!.id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({ code: 'lex_subject' });
    expect(refused.body.error.message).toMatch(/Oculte/);
    expect(await subjectsOf(agent)).toHaveLength(2);

    const mine = (await agent.post('/api/subjects').send({ name: 'Inglês', color: '#059669' })).body as { id: number };
    expect((await agent.delete(`/api/subjects/${mine.id}`)).status).toBe(204);

    // O LEX deixou de trazer "Banco de Dados": agora é período anterior e pode sair (com os trabalhos dela).
    t.clock.advance(MINUTE);
    await importing(agent, reading([REDES], new Date(t.clock.now()).toISOString()));
    expect((await agent.delete(`/api/subjects/${banco!.id}`)).status).toBe(204);
    expect((await subjectsOf(agent)).map((s) => s.name)).toEqual(['Redes de Computadores II']);
    expect((await assignmentsOf(agent)).map((a) => a.title).sort()).toEqual(['Lista 1', 'Projeto final']);
  });

  it('PATCH { hidden } liga e desliga; a oculta some das listas, mas continua acessível pelo id e nas notas', async () => {
    const t = makeApp();
    const { agent, user } = await student(t, reading(withLessons()));
    const redes = (await subjectsOf(agent)).find((s) => s.name === 'Redes de Computadores II')!;
    await agent.post('/api/goals').send({ subjectId: redes.id, goalDate: TODAY, description: 'Estudar roteamento' });
    expect((await agent.get(`/api/goals?date=${TODAY}`)).body.items).toHaveLength(1);

    t.clock.advance(MINUTE);
    const hidden = await hide(agent, redes.id);
    expect(hidden.status).toBe(200);
    expect(hidden.body.hiddenAt).toBe('2026-10-23T15:01:00.000Z');

    expect((await subjectsOf(agent)).map((s) => s.name)).toEqual(['Banco de Dados']);
    expect((await agent.get('/api/subjects?hidden=1')).body.items.map((s: { name: string }) => s.name)).toEqual(['Redes de Computadores II']);
    expect((await agent.get(`/api/subjects/${redes.id}`)).body.hiddenAt).not.toBeNull();
    expect((await agent.get(`/api/subjects/${redes.id}/grades?today=${TODAY}`)).status).toBe(200);
    expect((await assignmentsOf(agent)).map((a) => a.title)).toEqual(['Modelo ER']);
    expect((await agent.get('/api/lessons')).body.items.map((l: { subjectName: string }) => l.subjectName)).toEqual(['Banco de Dados']);
    expect((await agent.get(`/api/lessons?subjectId=${redes.id}`)).body.items).toHaveLength(1); // pela própria disciplina, ainda dá para ver
    expect((await agent.get(`/api/goals?date=${TODAY}`)).body.items).toHaveLength(0);
    const ics = (await agent.get('/api/calendar.ics')).text;
    expect(ics).toContain('Modelo ER');
    expect(ics).not.toContain('Lista 1');
    expect((await planItems(agent)).every((i) => !i.title.includes('Lista 1') && !i.title.includes('Projeto final'))).toBe(true);
    expect((await agent.get(`/api/study-plan?today=${TODAY}`)).body.priorities.map((p: { name: string }) => p.name)).toEqual(['Banco de Dados']);
    const refs = proposalRefs(t.db, user.id, loadStudentSituation(t.db, user.id, TODAY), null);
    expect(refs.subjects.map((s) => s.name)).toEqual(['Banco de Dados']);
    expect(refs.assignments.every((a) => a.title === 'Modelo ER')).toBe(true);

    // Mostrar de novo restaura tudo.
    const shown = await hide(agent, redes.id, false);
    expect(shown.body.hiddenAt).toBeNull();
    expect((await subjectsOf(agent)).map((s) => s.name)).toEqual(['Banco de Dados', 'Redes de Computadores II']);
    expect((await assignmentsOf(agent))).toHaveLength(3);
    expect((await agent.get(`/api/goals?date=${TODAY}`)).body.items).toHaveLength(1);
  });

  it('a oculta continua atualizada pela importação, mas não gera novidades, e a importação não desfaz a ocultação nem o apelido', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const redes = (await subjectsOf(agent)).find((s) => s.name === 'Redes de Computadores II')!;
    await agent.patch(`/api/subjects/${redes.id}`).send({ alias: 'Redes' });
    await hide(agent, redes.id);

    t.clock.advance(MINUTE);
    const moved: CourseSpec[] = [
      { ...REDES, name: 'Redes III', assignments: [{ id: 'a-lista', title: 'Lista 1', due: '2026-10-30' }, { id: 'a-projeto', title: 'Projeto final', due: '2026-10-28' }] },
      { ...BANCO, assignments: [{ id: 'a-er', title: 'Modelo ER', due: '2026-10-29' }] },
    ];
    const res = await importing(agent, reading(moved, new Date(t.clock.now()).toISOString()));
    expect(res.status).toBe(201);
    expect(res.body.stats.changes).toBe(1); // só o prazo do Modelo ER (Banco de Dados), nada da disciplina oculta
    const kinds = (await agent.get('/api/changes')).body;
    expect(kinds.items.map((c: { title: string }) => c.title)).toEqual(['Modelo ER']);
    expect(kinds.unseen).toBe(1);

    // Os dados da oculta foram atualizados mesmo assim.
    const after = (await agent.get('/api/subjects?hidden=1')).body.items[0];
    expect(after).toMatchObject({ id: redes.id, name: 'Redes', alias: 'Redes', officialName: 'Redes III' });
    expect(after.hiddenAt).not.toBeNull();
    await hide(agent, redes.id, false);
    expect((await assignmentsOf(agent)).find((a) => a.title === 'Lista 1')).toBeDefined();
  });

  it('novidades já registradas de uma disciplina que depois foi ocultada saem da lista e do contador', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    t.clock.advance(MINUTE);
    await importing(agent, reading([{ ...REDES, assignments: [{ id: 'a-lista', title: 'Lista 1', due: '2026-10-30' }, { id: 'a-projeto', title: 'Projeto final', due: '2026-10-28' }] }, BANCO], new Date(t.clock.now()).toISOString()));
    expect((await agent.get('/api/changes')).body).toMatchObject({ unseen: 1 });
    const redes = (await subjectsOf(agent)).find((s) => s.name === 'Redes de Computadores II')!;
    await hide(agent, redes.id);
    expect((await agent.get('/api/changes')).body).toMatchObject({ items: [], unseen: 0 });
  });

  it('a busca nos materiais sem disciplina deixa de fora as ocultas; pela própria disciplina ainda acha', async () => {
    const { searchMaterials } = await import('../src/modules/materials/search');
    const t = makeApp();
    const { agent, user } = await student(t);
    const [banco, redes] = await subjectsOf(agent);
    for (const [sid, name] of [[banco!.id, 'bd.txt'], [redes!.id, 'redes.txt']] as const) {
      const m = t.db.prepare("insert into materials (user_id, subject_id, file_name, mime_type, size, sha256, status, created_at) values (?, ?, ?, 'text/plain', 1, 'x', 'ok', ?)").run(user.id, sid, name, T0);
      t.db.prepare("insert into material_chunks (text, ref, material_id, subject_id, user_id) values ('protocolo de roteamento', '', ?, ?, ?)").run(m.lastInsertRowid, sid, user.id);
    }
    const files = (subjectId: number | null) => searchMaterials(t.db, { userId: user.id, subjectId, query: 'roteamento', limit: 10 }).map((h) => h.fileName).sort();
    expect(files(null)).toEqual(['bd.txt', 'redes.txt']);
    await hide(agent, redes!.id);
    expect(files(null)).toEqual(['bd.txt']);
    expect(files(redes!.id)).toEqual(['redes.txt']);
  });

  it('nome repetido de uma disciplina oculta dá 409 dizendo que ela está oculta', async () => {
    const t = makeApp();
    const { agent } = await student(t);
    const redes = (await subjectsOf(agent)).find((s) => s.name === 'Redes de Computadores II')!;
    await hide(agent, redes.id);
    const taken = await agent.post('/api/subjects').send({ name: 'redes de computadores ii', color: '#059669' });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatchObject({ code: 'name_taken', message: expect.stringMatching(/oculta/) });
  });
});
