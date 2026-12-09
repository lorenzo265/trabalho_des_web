import { scrapeResultSchema } from '@edumind/contracts';
import { describe, expect, it, vi } from 'vitest';
import { collectFromLex, fetchApi, friendlyError, importUrl, NOT_LOGGED_IN } from './lex-collect';
import { ScrapeError } from '../errors';

const NOW = new Date('2026-11-30T15:00:00.000Z');
const BASE = 'https://lex.exemplo.edu.br';

/** `fetch` de mentira com as mesmas rotas que o LEX responde (a mais específica primeiro). */
function fakeFetch(routes: Record<string, { status?: number; body?: unknown }>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const { pathname, search } = new URL(url);
    const key = Object.keys(routes).find((k) => `${pathname}${search}`.startsWith(k));
    const r = key ? routes[key]! : { status: 404, body: {} };
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

const ROUTES = {
  '/learn/api/v1/users/me/memberships': {
    body: { results: [{ courseId: '_11524_1', course: { name: '2026/2 - CIC1P0413N0178 - DISPOSITIVOS MÓVEIS', startDate: '2026-08-03T00:00:00Z', endDate: '2026-12-22T00:00:00Z' } }] },
  },
  '/learn/api/v1/users/me': { body: { id: '_8277_1' } },
  '/learn/api/public/v1/courses/_11524_1/gradebook/columns': {
    body: { results: [{ id: '_1', name: 'Projeto G2', score: { possible: 10 }, grading: { type: 'Attempts', due: '2026-11-28T01:00:00.000Z' } }] },
  },
  '/learn/api/public/v1/courses/_11524_1/gradebook/users/_8277_1': { body: { results: [{ columnId: '_1', status: 'Graded', score: 9.5 }] } },
  '/learn/api/public/v1/courses/_11524_1/users': { body: { results: [{ user: { name: { given: 'Rogério', family: 'Ramos' } } }] } },
};

describe('favorito do LEX: leitura no navegador do aluno', () => {
  it('lê pela própria página do LEX (mesma origem, só GET, sem seguir redirecionamento) no formato do contrato', async () => {
    const { fn, calls } = fakeFetch(ROUTES);
    const progress: string[] = [];
    const reading = await collectFromLex(BASE, fetchApi(fn), (d, t, c) => progress.push(`${d}/${t} ${c ?? ''}`.trim()), () => NOW);
    expect(scrapeResultSchema.parse(reading)).toEqual(reading);
    expect(reading).toEqual({
      source: 'portal',
      fetchedAt: NOW.toISOString(),
      courses: [
        {
          externalId: '_11524_1',
          name: 'DISPOSITIVOS MÓVEIS',
          professor: 'Rogério Ramos',
          room: null,
          lessons: [],
          assignments: [{ externalId: '_1', title: 'Projeto G2', description: null, dueDate: '2026-11-27', status: 'corrigido', grade: 9.5 }],
        },
      ],
    });
    expect(progress).toEqual(['0/1 DISPOSITIVOS MÓVEIS', '1/1']);
    for (const c of calls) {
      expect(c.url.startsWith(BASE)).toBe(true);
      expect(c.init).toMatchObject({ method: 'GET', credentials: 'same-origin', redirect: 'manual' });
    }
  });

  it('sem login no LEX (401 ou redirecionamento para a tela de login) pede para entrar primeiro', async () => {
    for (const reply of [{ status: 401 }, { redirect: true }]) {
      const fn = vi.fn(async () =>
        'redirect' in reply ? Object.defineProperty(new Response(null, { status: 200 }), 'type', { value: 'opaqueredirect' }) : new Response('{}', { status: reply.status }),
      ) as unknown as typeof fetch;
      const err = await collectFromLex(BASE, fetchApi(fn), undefined, () => NOW).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ScrapeError);
      expect(friendlyError(err)).toBe(NOT_LOGGED_IN);
    }
  });

  it('leitura é tudo ou nada: se uma disciplina falha, a leitura inteira falha (a API só marca "saiu do LEX" por causa disso)', async () => {
    const two = {
      ...ROUTES,
      '/learn/api/v1/users/me/memberships': {
        body: {
          results: [
            { courseId: '_11524_1', course: { name: '2026/2 - CIC1P0413N0178 - DISPOSITIVOS MÓVEIS', startDate: '2026-08-03T00:00:00Z', endDate: '2026-12-22T00:00:00Z' } },
            { courseId: '_200_1', course: { name: '2026/2 - CIC1P0413N0179 - BANCO DE DADOS', startDate: '2026-08-03T00:00:00Z', endDate: '2026-12-22T00:00:00Z' } },
          ],
        },
      },
      // A segunda disciplina falha no meio da leitura (o LEX respondeu 500).
      '/learn/api/public/v1/courses/_200_1/gradebook/columns': { status: 500 },
      '/learn/api/public/v1/courses/_200_1/gradebook/users/_8277_1': { body: { results: [] } },
      '/learn/api/public/v1/courses/_200_1/users': { body: { results: [] } },
    };
    const { fn } = fakeFetch(two);
    const onProgress = vi.fn();
    await expect(collectFromLex(BASE, fetchApi(fn), onProgress, () => NOW)).rejects.toBeInstanceOf(ScrapeError);
    // Com as duas respondendo, a mesma leitura traz as duas: o erro acima é mesmo da falha, não do formato.
    const ok = fakeFetch({ ...two, '/learn/api/public/v1/courses/_200_1/gradebook/columns': { body: { results: [] } } });
    expect((await collectFromLex(BASE, fetchApi(ok.fn), undefined, () => NOW)).courses.map((c) => c.externalId)).toEqual(['_11524_1', '_200_1']);
  });

  it('mensagens curtas para LEX fora do ar, formato estranho e erro qualquer', () => {
    expect(friendlyError(new ScrapeError('unreachable'))).toMatch(/não respondeu/);
    expect(friendlyError(new ScrapeError('layout_changed'))).toMatch(/formato/);
    expect(friendlyError(new Error('x'))).toMatch(/Não foi possível ler o LEX/);
  });

  it('manda a leitura no fragmento do endereço (não vai ao servidor) e o EduMind consegue ler de volta', () => {
    const reading = { source: 'portal' as const, fetchedAt: NOW.toISOString(), courses: [] };
    const url = importUrl('https://edumind.exemplo.com/', reading);
    expect(url.startsWith('https://edumind.exemplo.com/importar-lex#dados=')).toBe(true);
    expect(new URL(url).search).toBe('');
    expect(JSON.parse(decodeURIComponent(new URL(url).hash.slice('#dados='.length)))).toEqual(reading);
  });
});
