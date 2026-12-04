import type { APIResponse } from 'playwright-core';
import type { ScrapedCourse } from '@edumind/contracts';
import { createBlackboardAdapter } from '../adapters/blackboard';
import type { ReadOnlyApi } from '../adapters/types';
import { ScrapeError } from '../errors';

/**
 * Leitura do LEX DENTRO do navegador do aluno (favorito "EduMind ← LEX"). Usa o mesmo adaptador do servidor
 * (`createBlackboardAdapter`), mas as chamadas saem da própria página do LEX, com a sessão que o aluno já abriu
 * (senha e MFA no próprio LEX). Nada de senha, cookie ou sessão sai do navegador: só o resultado da leitura.
 */

/** Resultado no formato de `ScrapeResult` (a API do EduMind valida com o schema ao importar). */
export interface LexReading {
  source: 'portal';
  fetchedAt: string;
  courses: ScrapedCourse[];
}

/** Cliente "só GET" sobre o `fetch` da página do LEX (mesma origem: o navegador manda os cookies do LEX). */
export function fetchApi(doFetch: typeof fetch = (...a) => fetch(...a)): ReadOnlyApi {
  const get = async (url: string, opts?: { timeout?: number }): Promise<APIResponse> => {
    const res = await doFetch(url, {
      method: 'GET',
      credentials: 'same-origin',
      redirect: 'manual',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(opts?.timeout ?? 20_000),
    });
    // Redirecionamento (para a tela de login) chega "opaco", com status 0: é sessão ausente.
    const status = res.type === 'opaqueredirect' || res.status === 0 ? 302 : res.status;
    return { status: () => status, ok: () => status >= 200 && status < 300, json: () => res.json() } as unknown as APIResponse;
  };
  return { get } as unknown as ReadOnlyApi;
}

export const NOT_LOGGED_IN =
  'Entre no LEX primeiro (com sua senha e o código do MFA) e, com o LEX aberto, clique de novo no favorito do EduMind.';

/** Mensagem curta para o aluno, a partir de qualquer erro da leitura. */
export function friendlyError(err: unknown): string {
  if ((err as { code?: string } | null)?.code === 'invalid_credentials' && !(err instanceof ScrapeError)) return NOT_LOGGED_IN;
  if (err instanceof ScrapeError) {
    if (err.code === 'invalid_credentials') return NOT_LOGGED_IN;
    if (err.code === 'unreachable') return 'O LEX não respondeu agora. Tente de novo em alguns minutos.';
    if (err.code === 'layout_changed') return 'O LEX respondeu num formato que o EduMind não reconhece. Avise a equipe do EduMind.';
  }
  return 'Não foi possível ler o LEX. Confira se você está na página do LEX, logado, e tente de novo.';
}

/** Lê disciplinas do semestre, professores, trabalhos, situação e notas. `onProgress` alimenta o aviso na tela. */
export async function collectFromLex(
  baseUrl: string,
  api: ReadOnlyApi,
  onProgress?: (done: number, total: number, course?: string) => void,
  now: () => Date = () => new Date(),
): Promise<LexReading> {
  const adapter = createBlackboardAdapter(baseUrl, { now });
  await adapter.login(api);
  const refs = await adapter.listCourses(api);
  const courses: ScrapedCourse[] = [];
  for (const [i, ref] of refs.entries()) {
    onProgress?.(i, refs.length, ref.name);
    courses.push(await adapter.readCourse(api, ref));
  }
  onProgress?.(refs.length, refs.length);
  return { source: 'portal', fetchedAt: now().toISOString(), courses };
}

/** Endereço da tela de importação do EduMind com a leitura no fragmento (`#dados=`), que não vai ao servidor. */
export function importUrl(edumindOrigin: string, reading: LexReading): string {
  return `${edumindOrigin.replace(/\/+$/, '')}/importar-lex#dados=${encodeURIComponent(JSON.stringify(reading))}`;
}
