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

type CourseSpec = { id: string; name: string; professor?: string | null; assignments?: { id: string; title: string; due?: string; status?: 'pendente' | 'entregue' | 'corrigido'; grade?: number | null }[] };

const reading = (courses: CourseSpec[], fetchedAt = T0): ScrapeResult => ({
  source: 'portal',
  fetchedAt,
  courses: courses.map((c) => ({
    externalId: c.id,
    name: c.name,
    professor: c.professor ?? null,
    room: null,
    lessons: [],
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
