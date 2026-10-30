import type { Page } from 'playwright-core';
import { scrapedCourseSchema } from '@edumind/contracts';
import { describe, expect, it } from 'vitest';
import { ScrapeError } from '../errors';
import {
  assignmentColumns,
  buildAssignments,
  cleanCourseName,
  createBlackboardAdapter,
  currentMemberships,
  instructorNames,
  mapGradebookStatus,
  normalizeGrade,
  toLocalDate,
} from './blackboard';

const NOW = new Date('2026-11-30T15:00:00.000Z');

describe('funções puras do LEX', () => {
  it('tira "período - código -" do nome da disciplina', () => {
    expect(cleanCourseName('2026/2 - CIC1P0413N0178 - DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS')).toBe('DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS');
    expect(cleanCourseName('Programação Orientada A Objetos')).toBe('Programação Orientada A Objetos');
  });

  it('converte o prazo (UTC) para o dia de Brasília', () => {
    expect(toLocalDate('2026-09-13T02:59:00.000Z')).toBe('2026-09-12'); // 23:59 de sábado
    expect(toLocalDate('2026-10-17T14:00:00.000Z')).toBe('2026-10-17');
    expect(toLocalDate('lixo')).toBeNull();
  });

  it('mapeia a situação do aluno na coluna', () => {
    expect(mapGradebookStatus({ status: 'Graded' })).toBe('corrigido');
    expect(mapGradebookStatus({ status: 'NeedsGrading' })).toBe('entregue');
    expect(mapGradebookStatus(undefined)).toBe('pendente');
    expect(mapGradebookStatus({ status: 'InProgress' })).toBe('pendente');
  });

  it('normaliza a nota para 0–10 e só depois de corrigida', () => {
    expect(normalizeGrade({ status: 'Graded', score: 6 }, 6)).toBe(10);
    expect(normalizeGrade({ status: 'Graded', score: 4.4 }, 5)).toBe(8.8);
    expect(normalizeGrade({ status: 'Graded', score: 0 }, 3)).toBe(0);
    expect(normalizeGrade({ status: 'Graded', score: 7 }, 0)).toBe(7);
    expect(normalizeGrade({ status: 'NeedsGrading', score: 1 }, 2)).toBeNull();
    expect(normalizeGrade(undefined, 10)).toBeNull();
  });

  it('só considera as disciplinas em andamento', () => {
    const m = (courseId: string, course: object, extra: object = {}) => ({ courseId, course, ...extra });
    const list = [
      m('_atual', { startDate: '2026-08-03T00:00:00Z', endDate: '2026-12-22T00:00:00Z' }),
      m('_passada', { startDate: '2026-02-01T00:00:00Z', endDate: '2026-06-30T00:00:00Z' }),
      m('_futura', { startDate: '2027-02-01T00:00:00Z', endDate: '2027-06-30T00:00:00Z' }),
      m('_so_termo', { term: { startDate: '2026-08-03T00:00:00Z', endDate: '2026-12-22T00:00:00Z' } }),
      m('_fechada', { startDate: '2026-08-03T00:00:00Z', endDate: '2026-12-22T00:00:00Z', isClosed: true }),
      m('_org', { isOrganization: true }),
      m('_oculta', { startDate: '2026-08-03T00:00:00Z' }, { isAvailable: false }),
    ];
    expect(currentMemberships(list, NOW).map((x) => x.courseId)).toEqual(['_atual', '_so_termo']);
  });

  it('só trata como trabalho a coluna com prazo que não é calculada nem oculta', () => {
    const cols = [
      { id: '_1', name: 'Entrega', grading: { type: 'Attempts', due: '2026-10-01T00:00:00Z' } },
      { id: '_2', name: 'Nota Grau 1', grading: { type: 'Calculated' } },
      { id: '_3', name: 'Sem prazo', grading: { type: 'Manual' } },
      { id: '_4', name: 'Oculta', availability: { available: 'No' }, grading: { type: 'Attempts', due: '2026-10-01T00:00:00Z' } },
    ];
    expect(assignmentColumns(cols).map((c) => c.id)).toEqual(['_1']);
  });

  it('monta os trabalhos juntando colunas e a situação do aluno', () => {
    const cols = [
      { id: '_a', name: '  Prova   G1 ', score: { possible: 6 }, grading: { type: 'Attempts', due: '2026-10-17T14:00:00.000Z' } },
      { id: '_b', name: 'Exercício', score: { possible: 2 }, grading: { type: 'Attempts', due: '2026-11-29T02:59:00.000Z' } },
      { id: '_c', name: 'Ainda não fiz', score: { possible: 5 }, grading: { type: 'Attempts', due: '2026-12-06T02:59:00.000Z' } },
    ];
    const entries = [
      { columnId: '_a', status: 'Graded', score: 3 },
      { columnId: '_b', status: 'NeedsGrading' },
    ];
    expect(buildAssignments(cols, entries)).toEqual([
      { externalId: '_a', title: 'Prova G1', description: null, dueDate: '2026-10-17', status: 'corrigido', grade: 5 },
      { externalId: '_b', title: 'Exercício', description: null, dueDate: '2026-11-28', status: 'entregue', grade: null },
      { externalId: '_c', title: 'Ainda não fiz', description: null, dueDate: '2026-12-05', status: 'pendente', grade: null },
    ]);
  });

  it('junta os nomes dos professores', () => {
    expect(instructorNames([{ user: { name: { given: 'Ana', family: 'Souza Lima' } } }, { user: { name: { preferredDisplayName: 'Beto' } } }])).toBe('Ana Souza Lima, Beto');
    expect(instructorNames([])).toBeNull();
  });
});

// --- adaptador completo, com respostas simuladas do LEX ---------------------------------------------------

type Reply = { status?: number; body?: unknown; throws?: Error };

function fakePage(routes: Record<string, Reply>, calls: string[] = []): Page {
  const get = async (url: string) => {
    const { pathname, search } = new URL(url);
    const key = Object.keys(routes).find((k) => `${pathname}${search}`.startsWith(k));
    calls.push(`${pathname}${search}`);
    if (!key) return { status: () => 404, ok: () => false, json: async () => ({}) };
    const r = routes[key]!;
    if (r.throws) throw r.throws;
    const status = r.status ?? 200;
    return { status: () => status, ok: () => status >= 200 && status < 300, json: async () => r.body };
  };
  return { context: () => ({ request: { get } }) } as unknown as Page;
}

const BASE = 'https://lex.exemplo.edu.br';
const ref = { externalId: '_11524_1', name: 'DISPOSITIVOS', url: `${BASE}/ultra/courses/_11524_1/outline` };
const happyRoutes: Record<string, Reply> = {
  '/learn/api/v1/users/me/memberships': {
    body: {
      results: [
        {
          courseId: '_11524_1',
          course: { name: '2026/2 - CIC1P0413N0178 - DISPOSITIVOS', startDate: '2026-08-03T00:00:00Z', endDate: '2026-12-22T00:00:00Z' },
        },
      ],
      paging: { nextPage: '/learn/api/v1/users/me/memberships?offset=1&limit=200&expand=course' },
    },
  },
  '/learn/api/v1/users/me': { body: { id: '_8277_1' } },
  '/learn/api/public/v1/courses/_11524_1/gradebook/columns': {
    body: { results: [{ id: '_1', name: 'Entrega', score: { possible: 100 }, grading: { type: 'Attempts', due: '2026-11-28T01:00:00.000Z' } }] },
  },
  '/learn/api/public/v1/courses/_11524_1/gradebook/users/_8277_1': { body: { results: [{ columnId: '_1', status: 'Graded', score: 90 }] } },
  '/learn/api/public/v1/courses/_11524_1/users': { body: { results: [{ user: { name: { given: 'Rogério', family: 'Ramos' } } }] } },
};

describe('createBlackboardAdapter', () => {
  it('lê disciplinas e trabalhos no formato do contrato (somente GET, sem POST)', async () => {
    const adapter = createBlackboardAdapter(BASE, { now: () => NOW });
    expect(adapter.writePaths).toEqual([]);
    const calls: string[] = [];
    // A 2ª página das disciplinas (offset=1) vem vazia: o adaptador segue o nextPage e para.
    // No fakePage vale a primeira rota que casa, então a mais específica vem antes.
    const page = fakePage({ '/learn/api/v1/users/me/memberships?offset=1': { body: { results: [] } }, ...happyRoutes }, calls);

    await adapter.login(page, { username: '', password: '' });
    const refs = await adapter.listCourses(page);
    expect(refs).toEqual([{ externalId: '_11524_1', name: 'DISPOSITIVOS', url: ref.url }]);

    const course = await adapter.readCourse(page, refs[0]!);
    expect(scrapedCourseSchema.parse(course)).toEqual(course);
    expect(course.professor).toBe('Rogério Ramos');
    expect(course.lessons).toEqual([]);
    expect(course.assignments).toEqual([
      { externalId: '_1', title: 'Entrega', description: null, dueDate: '2026-11-27', status: 'corrigido', grade: 9 },
    ]);
    expect(calls.some((c) => c.includes('role=Instructor'))).toBe(true);
  });

  it('sessão vencida (401 ou redirecionamento) vira pedido de novo login assistido', async () => {
    for (const status of [401, 403, 302]) {
      const adapter = createBlackboardAdapter(BASE, { now: () => NOW });
      const err = await adapter.login(fakePage({ '/learn/api/v1/users/me': { status } }), { username: '', password: '' }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ScrapeError);
      expect((err as ScrapeError).code).toBe('invalid_credentials');
      expect((err as ScrapeError).message).toContain('lex:login');
    }
  });

  it('LEX fora do ar (5xx) é "unreachable"; resposta inesperada é "layout_changed"', async () => {
    const down = await createBlackboardAdapter(BASE).login(fakePage({ '/learn/api/v1/users/me': { status: 503 } }), { username: '', password: '' }).catch((e: unknown) => e);
    expect((down as ScrapeError).code).toBe('unreachable');
    const odd = await createBlackboardAdapter(BASE).login(fakePage({ '/learn/api/v1/users/me': { body: {} } }), { username: '', password: '' }).catch((e: unknown) => e);
    expect((odd as ScrapeError).code).toBe('layout_changed');
  });

  it('não lê disciplina sem ter feito login', async () => {
    const err = await createBlackboardAdapter(BASE).readCourse(fakePage({}), ref).catch((e: unknown) => e);
    expect((err as ScrapeError).code).toBe('layout_changed');
  });
});
