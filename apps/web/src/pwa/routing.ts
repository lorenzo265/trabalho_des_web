// Regras do service worker (sw.ts), separadas para serem testadas sem navegador.
// Este arquivo é compilado DENTRO do sw.js: não importe nada do app aqui (o sw.js não pode importar outros arquivos).

/** Cache dos arquivos do app de uma versão (`edumind-app-<versão>`); versões antigas são apagadas ao ativar. */
export const SHELL_CACHE_PREFIX = 'edumind-app-';

/**
 * Cache dos dados da conta (respostas GET de /api) para consultar sem conexão. É apagado no login, no logout e quando
 * a API responde 401, para os dados de uma pessoa nunca aparecerem para outra no mesmo aparelho.
 * O app usa o mesmo nome em `lib/pwa.ts` (um teste garante que os dois batem).
 */
export const DATA_CACHE = 'edumind-dados-v1';

/**
 * - `network`: o service worker não interfere (o navegador busca normalmente).
 * - `page`: abrir uma tela do app. Rede primeiro; sem conexão, o index.html guardado (o React Router cuida da rota).
 * - `static`: arquivos do app (JS/CSS com hash, ícones, manifesto). Do cache; se faltar, da rede.
 * - `data`: GET de /api. Rede primeiro (dado sempre fresco quando há conexão); sem conexão, a última resposta guardada.
 */
export type Strategy = 'network' | 'page' | 'static' | 'data';

/**
 * Rotas da API que nunca ficam guardadas no aparelho: área do admin (dados de outras pessoas), sessão do LEX, estado da
 * sincronização (mostraria "sincronizando" velho), saúde, arquivos baixados (.ics, .csv, a exportação da conta) e login (o login com Google
 * é uma navegação que sai para o Google e volta: o navegador cuida dela sozinho).
 */
const NEVER_STORE = [
  /^\/api\/admin(\/|$)/,
  /^\/api\/lex(\/|$)/,
  /^\/api\/sync(\/|$)/,
  /^\/api\/auth(\/|$)/,
  /^\/api\/me\/export$/, // "Baixar meus dados": é tudo da conta, nunca fica guardado no aparelho
  /^\/api\/health$/,
  /\.(ics|csv)$/,
];

export function strategyFor(method: string, url: URL, origin: string, mode: string): Strategy {
  if (method !== 'GET' || url.origin !== origin) return 'network';
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    return NEVER_STORE.some((re) => re.test(url.pathname)) ? 'network' : 'data';
  }
  if (mode === 'navigate') return 'page';
  // O próprio sw.js é sempre buscado na rede (é assim que o navegador descobre uma versão nova).
  if (url.pathname === '/sw.js') return 'network';
  return 'static';
}

/** Só respostas completas e em JSON entram no cache de dados (nada de erro, redirecionamento ou stream). */
export function shouldStoreData(status: number, contentType: string | null): boolean {
  return status === 200 && /^application\/json\b/i.test(contentType ?? '');
}
