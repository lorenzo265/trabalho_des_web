import { Worker } from 'node:worker_threads';
import type { Extracted } from './extract';

/** Quem extrai o texto de um arquivo (o padrão é um worker; os testes injetam uma função). */
export type ExtractFn = (path: string, mimeType: string, fileName: string) => Promise<Extracted>;

export const EXTRACT_TIMEOUT_MESSAGE = 'tempo esgotado ao extrair o texto';

export class ExtractTimeoutError extends Error {
  constructor() {
    super(EXTRACT_TIMEOUT_MESSAGE);
  }
}

export interface ExtractRunner {
  run: ExtractFn;
  /** Encerra o worker (se houver); o próximo `run` cria outro. */
  close(): Promise<void>;
}

/** Endereço do `tsx` para o worker (o worker não herda o `--import tsx` do processo principal). */
function tsxLoader(): string {
  try {
    return import.meta.resolve('tsx');
  } catch {
    return 'tsx';
  }
}

function spawnWorker(): Worker {
  const isTs = import.meta.url.endsWith('.ts');
  const worker = new Worker(new URL(isTs ? './extract-worker.ts' : './extract-worker.js', import.meta.url), {
    execArgv: isTs ? ['--import', tsxLoader()] : [],
  });
  worker.unref(); // um worker ocioso não segura o processo aberto
  return worker;
}

/**
 * Executa as extrações uma por vez, com limite de tempo. Sem `extract`, usa um worker (worker_threads) que fica
 * vivo entre os materiais; ao estourar o tempo, o worker é encerrado (`terminate()`) e o próximo cria outro.
 * Com `extract` (testes), roda a função no próprio processo, só com o limite de tempo.
 */
export function createExtractRunner(opts: { timeoutMs: number; extract?: ExtractFn }): ExtractRunner {
  const { timeoutMs, extract } = opts;
  let worker: Worker | null = null;
  let nextId = 0;

  const close = async (): Promise<void> => {
    const w = worker;
    worker = null;
    if (w) await w.terminate();
  };

  const withTimeout = <T>(work: Promise<T>, onTimeout: () => void): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        onTimeout();
        reject(new ExtractTimeoutError());
      }, timeoutMs);
      work.then(
        (v) => (clearTimeout(timer), resolve(v)),
        (e) => (clearTimeout(timer), reject(e)),
      );
    });

  const run: ExtractFn = (path, mimeType, fileName) => {
    if (extract) return withTimeout(extract(path, mimeType, fileName), () => {});
    const w = (worker ??= spawnWorker());
    const id = nextId++;
    const answer = new Promise<Extracted>((resolve, reject) => {
      const cleanup = () => {
        w.off('message', onMessage);
        w.off('error', onError);
        w.off('exit', onExit);
      };
      const onMessage = (m: { id: number; ok: boolean; result?: Extracted; error?: string }) => {
        if (m.id !== id) return;
        cleanup();
        if (m.ok) resolve(m.result!);
        else reject(new Error(m.error || 'falha ao ler o arquivo'));
      };
      const onError = (e: Error) => {
        cleanup();
        if (worker === w) worker = null;
        reject(e);
      };
      const onExit = () => {
        cleanup();
        if (worker === w) worker = null;
        reject(new Error('o leitor de texto foi encerrado'));
      };
      w.on('message', onMessage);
      w.on('error', onError);
      w.on('exit', onExit);
      w.postMessage({ id, path, mimeType, fileName });
    });
    return withTimeout(answer, () => {
      if (worker === w) worker = null;
      void w.terminate();
    });
  };

  return { run, close };
}
