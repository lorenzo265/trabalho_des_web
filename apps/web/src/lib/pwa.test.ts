import { vi } from 'vitest';

// Cada teste carrega o módulo do zero (o estado do PWA é do módulo e `initPwa` só liga uma vez).
async function load() {
  vi.resetModules();
  return import('./pwa');
}

function installPrompt(outcome: 'accepted' | 'dismissed') {
  const event = Object.assign(new Event('beforeinstallprompt'), {
    prompt: vi.fn(async () => undefined),
    userChoice: Promise.resolve({ outcome }),
  });
  window.dispatchEvent(event);
  return event;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

describe('PWA na página', () => {
  it('guarda o pedido de instalação do navegador e o usa uma vez só', async () => {
    const pwa = await load();
    pwa.initPwa({ registerWorker: false });
    expect(pwa.getPwaState().canInstall).toBe(false);

    const event = installPrompt('accepted');
    expect(pwa.getPwaState().canInstall).toBe(true);

    await expect(pwa.promptInstall()).resolves.toBe(true);
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(pwa.getPwaState().canInstall).toBe(false);
    await expect(pwa.promptInstall()).resolves.toBe(false);
  });

  it('recusar a instalação devolve false', async () => {
    const pwa = await load();
    pwa.initPwa({ registerWorker: false });
    installPrompt('dismissed');
    await expect(pwa.promptInstall()).resolves.toBe(false);
  });

  it('marca como instalado quando o navegador avisa', async () => {
    const pwa = await load();
    pwa.initPwa({ registerWorker: false });
    window.dispatchEvent(new Event('appinstalled'));
    expect(pwa.getPwaState().installed).toBe(true);
  });

  it('acompanha a conexão', async () => {
    const pwa = await load();
    pwa.initPwa({ registerWorker: false });
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(pwa.getPwaState().online).toBe(false);
    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    expect(pwa.getPwaState().online).toBe(true);
  });

  it('reconhece iPhone (sem diálogo de instalação)', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15');
    const pwa = await load();
    expect(pwa.getPwaState().ios).toBe(true);
  });

  it('versão nova esperando: avisa e, ao atualizar, pede para o service worker assumir', async () => {
    const waiting = { postMessage: vi.fn() };
    const reg = Object.assign(new EventTarget(), { waiting, installing: null });
    const container = Object.assign(new EventTarget(), { register: vi.fn(async () => reg), controller: {} });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container });

    const pwa = await load();
    pwa.initPwa({ registerWorker: true });
    expect(container.register).toHaveBeenCalledWith('/sw.js');
    await vi.waitFor(() => expect(pwa.getPwaState().updateReady).toBe(true));

    pwa.applyUpdate();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(pwa.getPwaState().updateReady).toBe(false);
  });

  it('primeira instalação (sem controlador) não é "versão nova"', async () => {
    const reg = Object.assign(new EventTarget(), { waiting: { postMessage: vi.fn() }, installing: null });
    const container = Object.assign(new EventTarget(), { register: vi.fn(async () => reg), controller: null });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container });

    const pwa = await load();
    pwa.initPwa({ registerWorker: true });
    await vi.waitFor(() => expect(container.register).toHaveBeenCalled());
    await Promise.resolve();
    expect(pwa.getPwaState().updateReady).toBe(false);
  });

  it('clearOfflineData apaga o cache de dados da conta', async () => {
    const del = vi.fn(async () => true);
    vi.stubGlobal('caches', { delete: del });
    const pwa = await load();
    await pwa.clearOfflineData();
    expect(del).toHaveBeenCalledWith('edumind-dados-v1');
  });

  it('clearOfflineData não quebra sem Cache Storage', async () => {
    vi.stubGlobal('caches', undefined);
    const pwa = await load();
    await expect(pwa.clearOfflineData()).resolves.toBeUndefined();
  });
});

describe('mensagem de falha de rede', () => {
  it('sem internet, explica a falta de conexão (leitura e escrita); com internet, aponta o servidor', async () => {
    const { networkMessage } = await import('./api');
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(networkMessage('GET')).toMatch(/ainda não está guardado neste aparelho/);
    expect(networkMessage('POST')).toMatch(/para salvar alterações, conecte-se/);
    onLine.mockReturnValue(true);
    expect(networkMessage('GET')).toMatch(/Não foi possível falar com o servidor/);
  });
});
