import { LlmError, type LlmClient, type TutorRequest } from './llm';
import { renderTutorPrompt, toPlainChat } from './prompt';

export interface OpenRouterOptions {
  apiKey: string;
  model: string;
  /**
   * Modelos que o próprio OpenRouter tenta, na ordem, quando o principal está sem capacidade, falha ou fora do ar
   * (`LLM_FALLBACK_MODELS`). Vazio ou ausente = só o principal.
   */
  fallbackModels?: string[];
  baseUrl: string;
  /** Tempo máximo total de uma resposta. */
  timeoutMs?: number;
  /** Espera antes de repetir um 429; deve acordar cedo se o sinal for abortado. Os testes trocam por uma que não espera. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  /** Onde vai a linha com o motivo de uma falha (nunca a chave). Padrão: `console.warn`, que aparece no log do servidor. */
  log?: (line: string) => void;
  /** Relógio em milissegundos, para calcular a hora em que a cota diária volta. */
  now?: () => number;
}

const FRIENDLY: Record<number, [string, string]> = {
  401: ['ai_not_configured', 'A chave da IA parece inválida. Avise o administrador.'],
  402: ['ai_no_credit', 'A conta da IA está sem créditos no momento.'],
  403: ['ai_not_configured', 'A chave da IA não tem permissão para este modelo.'],
  429: ['ai_busy', 'A IA está muito ocupada agora. Tente de novo em instantes.'],
};
const UNAVAILABLE = 'O Professor Tutor não conseguiu responder agora. Tente novamente em instantes.';

/** Espera sem `Retry-After`, e o teto da espera: o aluno está olhando a tela. */
const RETRY_DEFAULT_MS = 1500;
const RETRY_MAX_MS = 3000;
/** Um 429 com a cota zerada e volta a mais de 10 min é a cota do dia, não o limite por minuto. */
const DAILY_RESET_MIN_MS = 10 * 60_000;
/** Do corpo de um erro, só o começo interessa ao log. */
const ERROR_BODY_MAX = 8192;

const defaultSleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });

/**
 * Cliente da OpenRouter (API compatível com OpenAI) com streaming SSE. Só texto: sem ferramentas, então o Tutor por aqui
 * nunca PROPÕE mudanças (só o Claude e a demonstração propõem); as regras mandam dizer ao aluno onde fazer a mudança.
 *
 * Um 429 tem duas origens: o provedor do modelo sem capacidade (comum nos modelos `:free`) ou a cota da conta. O primeiro
 * é absorvido pelos modelos de reserva e por UMA nova tentativa curta; o segundo vira `ai_daily_quota`, com a hora de volta.
 * Toda falha deixa uma linha `[tutor] OpenRouter …` no log com o motivo que o OpenRouter deu.
 */
export class OpenRouterLlm implements LlmClient {
  readonly mode = 'openrouter' as const;
  constructor(private readonly o: OpenRouterOptions) {}

  private get models(): string[] {
    return [this.o.model, ...(this.o.fallbackModels ?? [])];
  }

  private log(line: string): void {
    (this.o.log ?? console.warn)(line);
  }

  async *stream(req: TutorRequest, userSignal?: AbortSignal): AsyncGenerator<string> {
    const timeout = AbortSignal.timeout(this.o.timeoutMs ?? 90_000);
    const signal = userSignal ? AbortSignal.any([userSignal, timeout]) : timeout;
    const chat = toPlainChat(renderTutorPrompt(req));
    const fallbacks = this.o.fallbackModels ?? [];
    const body = JSON.stringify({
      ...(fallbacks.length ? { models: this.models } : { model: this.o.model }),
      stream: true,
      temperature: 0.4,
      max_tokens: 700,
      messages: [{ role: 'system', content: chat.system }, ...chat.messages],
    });

    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await fetch(`${this.o.baseUrl}/chat/completions`, {
          method: 'POST',
          signal,
          headers: {
            Authorization: `Bearer ${this.o.apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'http://localhost',
            'X-Title': 'EduMind',
          },
          body,
        });
      } catch {
        if (userSignal?.aborted) return;
        throw new LlmError('ai_unavailable', UNAVAILABLE);
      }

      if (res.ok && res.body) {
        yield* this.read(res.body, userSignal);
        return;
      }

      const failure = await this.failure(res);
      // Só o 429 de provedor ocupado é repetido, e uma vez: insistir num provedor que recusa só piora a fila.
      if (failure.code !== 'ai_busy' || attempt > 0) throw failure;
      await (this.o.sleep ?? defaultSleep)(retryDelayMs(res.headers.get('retry-after'), this.now()), signal);
      if (userSignal?.aborted) return;
      if (signal.aborted) throw new LlmError('ai_unavailable', UNAVAILABLE);
    }
  }

  private now(): number {
    return (this.o.now ?? Date.now)();
  }

  /** Lê o motivo da resposta não-OK, registra no log e devolve o erro que o aluno vê. */
  private async failure(res: Response): Promise<LlmError> {
    const detail = parseErrorBody(await readCapped(res));
    const remaining = res.headers.get('x-ratelimit-remaining');
    const resetAt = parseResetMs(res.headers.get('x-ratelimit-reset'));
    const extras = [
      detail.provider ? `provider=${detail.provider}` : '',
      remaining !== null ? `remaining=${remaining}` : '',
      resetAt !== null ? `reset=${new Date(resetAt).toISOString()}` : '',
      detail.raw ? `upstream: ${detail.raw}` : '',
    ].filter(Boolean);
    this.log(`[tutor] OpenRouter ${res.status} ${this.models.join(', ')}: ${detail.message || '(sem mensagem)'}${extras.length ? ` (${extras.join('; ')})` : ''}`);

    if (res.status === 429) {
      const now = this.now();
      const dailyQuota =
        /free-models-per-day/i.test(detail.message) || (remaining === '0' && resetAt !== null && resetAt - now > DAILY_RESET_MIN_MS);
      if (dailyQuota) {
        const back = brasiliaTime(resetAt ?? nextUtcMidnight(now));
        return new LlmError('ai_daily_quota', `O limite diário gratuito do serviço de IA acabou. Ele volta às ${back}.`);
      }
    }
    const [code, message] = FRIENDLY[res.status] ?? ['ai_unavailable', UNAVAILABLE];
    return new LlmError(code, message);
  }

  private async *read(body: ReadableStream<Uint8Array>, userSignal?: AbortSignal): AsyncGenerator<string> {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          // Linhas de comentário (": OPENROUTER PROCESSING") e vazias são ignoradas.
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') return;
          let json: { choices?: { delta?: { content?: unknown } }[]; error?: { code?: unknown; message?: unknown } };
          try {
            json = JSON.parse(data);
          } catch {
            continue;
          }
          if (json.error) {
            // Erro depois do 200: o provedor caiu ou ficou sem capacidade no meio da resposta.
            const code = json.error.code;
            this.log(`[tutor] OpenRouter erro no stream ${this.models.join(', ')}: ${clip(`${asText(code)} ${asText(json.error.message)}`)}`);
            if (Number(code) === 429) throw new LlmError('ai_busy', FRIENDLY[429]![1]);
            throw new LlmError('ai_unavailable', UNAVAILABLE);
          }
          const piece = json.choices?.[0]?.delta?.content;
          if (typeof piece === 'string' && piece) yield piece;
        }
      }
    } catch (e) {
      if (userSignal?.aborted) return;
      if (e instanceof LlmError) throw e;
      throw new LlmError('ai_unavailable', UNAVAILABLE);
    }
  }
}

const asText = (v: unknown): string => (typeof v === 'string' ? v : v === undefined || v === null ? '' : JSON.stringify(v));
/** Uma linha só, curta: o log do Railway quebra entrada por linha. */
const clip = (s: string, max = 300): string => s.replace(/\s+/g, ' ').trim().slice(0, max);

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < ERROR_BODY_MAX) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      size += value.byteLength;
    }
  } catch {
    // Corpo cortado: fica com o que chegou.
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return new TextDecoder().decode(Buffer.concat(parts)).slice(0, ERROR_BODY_MAX);
}

/** `{"error":{"message","metadata":{"provider_name","raw"}}}` do OpenRouter; texto solto se não for JSON. */
function parseErrorBody(text: string): { message: string; provider?: string; raw?: string } {
  let error: { message?: unknown; metadata?: { provider_name?: unknown; raw?: unknown } } | undefined;
  try {
    error = JSON.parse(text)?.error;
  } catch {
    return { message: clip(text) };
  }
  if (!error || typeof error !== 'object') return { message: clip(text) };
  const provider = clip(asText(error.metadata?.provider_name), 80);
  const raw = clip(asText(error.metadata?.raw));
  return { message: clip(asText(error.message)), ...(provider && { provider }), ...(raw && { raw }) };
}

/** `X-RateLimit-Reset` vem em milissegundos desde 1970; aceita segundos também. */
function parseResetMs(v: string | null): number | null {
  const n = Number(v);
  if (v === null || !Number.isFinite(n) || n <= 0) return null;
  return n < 1e12 ? n * 1000 : n;
}

/** `Retry-After` em segundos ou como data HTTP; limitado a `RETRY_MAX_MS`. */
function retryDelayMs(v: string | null, now: number): number {
  if (v === null || v.trim() === '') return RETRY_DEFAULT_MS;
  const seconds = Number(v);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(v) - now;
  if (!Number.isFinite(ms)) return RETRY_DEFAULT_MS;
  return Math.min(Math.max(ms, 0), RETRY_MAX_MS);
}

/** A cota grátis do OpenRouter zera à 00:00 UTC. */
const nextUtcMidnight = (now: number): number => {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
};

const BRASILIA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const brasiliaTime = (ms: number): string => BRASILIA.format(new Date(ms));
