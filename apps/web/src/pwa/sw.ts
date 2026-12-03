// Service worker do EduMind (vira /sw.js no build; ver o plugin em vite.config.ts).
// - Guarda os arquivos do app na instalação: o app abre mesmo sem internet.
// - Guarda as respostas GET da API quando há conexão e as usa quando não há (dados só para leitura).
// - Uma versão nova espera o app pedir para assumir (o aviso "Nova versão" chama SKIP_WAITING).
import { DATA_CACHE, SHELL_CACHE_PREFIX, shouldStoreData, strategyFor } from './routing';

declare const self: ServiceWorkerGlobalScope;
// Trocados no build pelo plugin (lista dos arquivos do build e um hash deles).
declare const __SW_VERSION__: string;
declare const __SW_PRECACHE__: string[];

const SHELL_CACHE = `${SHELL_CACHE_PREFIX}${__SW_VERSION__}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(__SW_PRECACHE__)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(SHELL_CACHE_PREFIX) && key !== SHELL_CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const strategy = strategyFor(req.method, new URL(req.url), self.location.origin, req.mode);
  if (strategy === 'page') event.respondWith(page(req));
  else if (strategy === 'static') event.respondWith(fromCacheFirst(req));
  else if (strategy === 'data') event.respondWith(data(req));
});

async function page(req: Request): Promise<Response> {
  try {
    return await fetch(req);
  } catch {
    return (await caches.match('/', { cacheName: SHELL_CACHE })) ?? Response.error();
  }
}

async function fromCacheFirst(req: Request): Promise<Response> {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && new URL(req.url).pathname.startsWith('/assets/')) {
    const cache = await caches.open(SHELL_CACHE);
    await cache.put(req, res.clone());
  }
  return res;
}

async function data(req: Request): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(req);
  } catch {
    return (await caches.match(req, { cacheName: DATA_CACHE })) ?? Response.error();
  }
  if (res.status === 401) {
    await caches.delete(DATA_CACHE); // sessão acabou: nada da conta fica no aparelho
  } else if (shouldStoreData(res.status, res.headers.get('content-type'))) {
    const cache = await caches.open(DATA_CACHE);
    await cache.put(req, res.clone());
  }
  return res;
}
