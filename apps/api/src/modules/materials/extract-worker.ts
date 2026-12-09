import { parentPort } from 'node:worker_threads';
import { extractText } from './extract';

/**
 * Corpo do worker da extração de texto: recebe `{ id, path, mimeType, fileName }`, devolve `{ id, ok, result }` ou
 * `{ id, ok: false, error }`. Roda fora da thread principal para que um PDF pesado não pare a API.
 */
interface Job {
  id: number;
  path: string;
  mimeType: string;
  fileName: string;
}

parentPort?.on('message', (job: Job) => {
  extractText(job.path, job.mimeType, job.fileName).then(
    (result) => parentPort!.postMessage({ id: job.id, ok: true, result }),
    (e: unknown) => parentPort!.postMessage({ id: job.id, ok: false, error: e instanceof Error ? e.message : String(e) }),
  );
});
