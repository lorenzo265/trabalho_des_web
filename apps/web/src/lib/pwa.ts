// App instalável (PWA) do lado da página: registra o service worker, guarda o pedido de instalação do navegador,
// acompanha a conexão e avisa quando há uma versão nova. Os componentes leem tudo por `usePwa()`.
import { useSyncExternalStore } from 'react';

/** Mesmo nome do cache de dados do service worker (`pwa/routing.ts`; um teste garante que os dois batem). */
export const OFFLINE_DATA_CACHE = 'edumind-dados-v1';

/** Evento do Chrome/Edge/Android que permite abrir o diálogo "Instalar app" a partir de um botão nosso. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface PwaState {
  /** O navegador acha que há conexão. Sem ela, o app mostra os dados guardados no aparelho. */
  online: boolean;
  /** Há um pedido de instalação guardado: o botão "Instalar app" pode abrir o diálogo do navegador. */
  canInstall: boolean;
  /** O app está aberto como instalado (tela cheia, pelo ícone) ou acabou de ser instalado. */
  installed: boolean;
  /** iPhone/iPad: não há diálogo de instalação; o caminho é Compartilhar → Adicionar à Tela de Início. */
  ios: boolean;
  /** Uma versão nova do app foi baixada e espera para assumir. */
  updateReady: boolean;
}

let installEvent: BeforeInstallPromptEvent | null = null;
let justInstalled = false;
let waitingWorker: ServiceWorker | null = null;
let reloadOnControllerChange = false;
let initialized = false;
const listeners = new Set<() => void>();

function isStandalone(): boolean {
  const standaloneMedia = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  return standaloneMedia || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  // iPadOS se apresenta como Mac; o toque o denuncia.
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

function read(): PwaState {
  return {
    online: navigator.onLine,
    canInstall: installEvent !== null,
    installed: justInstalled || isStandalone(),
    ios: isIos(),
    updateReady: waitingWorker !== null,
  };
}

let snapshot: PwaState = read();

function changed() {
  snapshot = read();
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPwaState(): PwaState {
  return snapshot;
}

export function usePwa(): PwaState {
  return useSyncExternalStore(subscribe, getPwaState);
}

/**
 * Liga os ouvintes da página (uma vez só, antes de renderizar: o pedido de instalação pode chegar cedo).
 * O service worker só é registrado no build de produção; em `npm run dev` ele atrapalharia o recarregamento do Vite.
 */
export function initPwa({ registerWorker = import.meta.env.PROD }: { registerWorker?: boolean } = {}) {
  if (initialized) return;
  initialized = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    installEvent = e as BeforeInstallPromptEvent;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    justInstalled = true;
    changed();
  });
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  if (registerWorker && 'serviceWorker' in navigator) void registerServiceWorker();
  changed();
}

async function registerServiceWorker() {
  const sw = navigator.serviceWorker;
  // Só recarrega quando a pessoa pediu a versão nova (a primeira instalação também troca o controlador).
  sw.addEventListener('controllerchange', () => {
    if (!reloadOnControllerChange) return;
    reloadOnControllerChange = false;
    window.location.reload();
  });
  try {
    const reg = await sw.register('/sw.js');
    const offer = (worker: ServiceWorker | null) => {
      // Sem controlador = primeira instalação: não é "versão nova", não há o que avisar.
      if (worker && sw.controller) {
        waitingWorker = worker;
        changed();
      }
    };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') offer(worker);
      });
    });
  } catch (e) {
    console.warn('Não foi possível registrar o service worker (o app segue funcionando online).', e);
  }
}

/** Abre o diálogo de instalação do navegador. Devolve se a pessoa aceitou. */
export async function promptInstall(): Promise<boolean> {
  const event = installEvent;
  if (!event) return false;
  installEvent = null; // o mesmo pedido só pode ser usado uma vez
  changed();
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === 'accepted';
}

/** Troca para a versão nova: o service worker que espera assume e a página recarrega. */
export function applyUpdate() {
  if (!waitingWorker) return;
  reloadOnControllerChange = true;
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  waitingWorker = null;
  changed();
}

/** Apaga os dados da conta guardados para uso sem conexão (login, logout e sessão expirada). */
export async function clearOfflineData(): Promise<void> {
  try {
    if (typeof caches !== 'undefined') await caches.delete(OFFLINE_DATA_CACHE);
  } catch {
    /* sem Cache Storage (navegador antigo ou página sem HTTPS): não há o que apagar */
  }
}

/** Só para testes: volta ao estado inicial (os ouvintes de `window` continuam ligados). */
export function resetPwaForTests() {
  installEvent = null;
  justInstalled = false;
  waitingWorker = null;
  reloadOnControllerChange = false;
  changed();
}
