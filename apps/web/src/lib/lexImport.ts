import { scrapeResultSchema, type ScrapeResult } from '@edumind/contracts';
import bookmarkletCode from 'virtual:lex-bookmarklet';

/**
 * Favorito "EduMind ← LEX": o aluno, logado no LEX, clica no favorito; ele lê o LEX ali mesmo e abre
 * `/importar-lex#dados=…` com o resultado. O fragmento (`#…`) nunca vai ao servidor; aqui ele é guardado na aba
 * (sessionStorage) e tirado do endereço, para sobreviver ao login caso o aluno ainda não tenha entrado no EduMind.
 */
export const LEX_IMPORT_PATH = '/importar-lex';
const KEY = 'edumind-lex-import';

/** Link `javascript:` do favorito, apontando para este EduMind. */
export function bookmarkletHref(origin: string = window.location.origin): string {
  return `javascript:${encodeURIComponent(`(function(EDUMIND){${bookmarkletCode}})(${JSON.stringify(origin)})`)}`;
}

/** Chamado ao abrir o app: guarda a leitura que veio no fragmento e limpa o endereço. */
export function captureLexReading(loc: Pick<Location, 'pathname' | 'hash'> = window.location): void {
  if (loc.pathname !== LEX_IMPORT_PATH || !loc.hash.startsWith('#dados=')) return;
  try {
    sessionStorage.setItem(KEY, decodeURIComponent(loc.hash.slice('#dados='.length)));
  } catch {
    /* sem sessionStorage: a tela avisa que não recebeu dados */
  }
  history.replaceState(history.state, '', LEX_IMPORT_PATH);
}

export type PendingReading = { ok: true; reading: ScrapeResult } | { ok: false; error: string } | null;

/** Leitura pendente (validada com o mesmo schema da API), ou `null` se não houver nenhuma. */
export function pendingLexReading(): PendingReading {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = scrapeResultSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return { ok: true, reading: parsed.data };
  } catch {
    /* cai no erro abaixo */
  }
  return { ok: false, error: 'Os dados que vieram do LEX estão incompletos. Abra o LEX e clique no favorito de novo.' };
}

export function clearLexReading(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nada a limpar */
  }
}
