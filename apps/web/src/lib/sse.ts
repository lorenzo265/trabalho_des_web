import { chatEventSchema, type ChatEvent, type ChatProposal, type Domain, type Message, type MessageIntent } from '@edumind/contracts';
import { ApiError, errorFromResponse } from './api';
import { todayLocal } from './dates';

export interface SseEvent {
  event: string;
  data: string;
}

/** Separa eventos SSE completos (terminados por linha em branco) e devolve o resto do buffer. */
export function parseSse(buffer: string): { events: SseEvent[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const parts = normalized.split('\n\n');
  const rest = parts.pop() ?? '';
  const events: SseEvent[] = [];
  for (const part of parts) {
    let event = 'message';
    const data: string[] = [];
    for (const line of part.split('\n')) {
      if (line.startsWith(':')) continue; // comentário/heartbeat
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (data.length) events.push({ event, data: data.join('\n') });
  }
  return { events, rest };
}

export interface ChatStreamHandlers {
  onUserMessage?: (m: Message) => void;
  onToken: (text: string) => void;
  onDone: (m: Message) => void;
  onError: (e: { code: string; message: string }) => void;
  /** O turno alterou dados do aluno (ex.: uma meta criada pela IA): quem chama recarrega o que lê esses domínios. */
  onChanged?: (domains: Domain[]) => void;
  /** A IA propôs uma mudança que o aluno precisa confirmar (o servidor ainda não emite este evento). */
  onProposal?: (p: ChatProposal) => void;
}

/** Envia a pergunta e entrega a resposta do tutor em streaming (POST + leitura incremental do corpo). */
export async function streamChat(
  threadId: number,
  content: string,
  handlers: ChatStreamHandlers,
  signal?: AbortSignal,
  /** Só na conversa de um trabalho (modo trabalho): tentativa, pedido de mais ajuda ou conversa comum. */
  intent?: MessageIntent,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api/chats/${threadId}/messages`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ content, today: todayLocal(), ...(intent ? { intent } : {}) }),
      signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return;
    throw new ApiError(0, 'network', 'Não foi possível falar com o servidor.');
  }
  if (!res.ok) throw await errorFromResponse(res);
  if (!res.body) throw new ApiError(0, 'no_stream', 'Seu navegador não suporta resposta em tempo real.');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseSse(buffer);
      buffer = rest;
      for (const ev of events) dispatch(ev, handlers);
    }
    buffer += decoder.decode();
    if (buffer.trim()) for (const ev of parseSse(buffer + '\n\n').events) dispatch(ev, handlers);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return;
    throw e;
  }
}

const FALLBACK_ERROR = { code: 'ai_unavailable', message: 'O Professor Tutor não está disponível agora.' };

/**
 * Lê um evento SSE pelo contrato (`chatEventSchema`). Devolve `null` para o que deve ser ignorado: JSON quebrado,
 * evento desconhecido (servidor mais novo que o front em cache do PWA) ou dados fora do formato. Exceção: um
 * `error` com dados inválidos ainda vira erro, com a mensagem padrão.
 */
export function toChatEvent(ev: SseEvent): ChatEvent | null {
  let data: unknown;
  try {
    data = JSON.parse(ev.data);
  } catch {
    return null;
  }
  const parsed = chatEventSchema.safeParse({ event: ev.event, data });
  if (parsed.success) return parsed.data;
  return ev.event === 'error' ? { event: 'error', data: FALLBACK_ERROR } : null;
}

function dispatch(raw: SseEvent, h: ChatStreamHandlers) {
  const ev = toChatEvent(raw);
  if (!ev) return;
  switch (ev.event) {
    case 'user':
      return h.onUserMessage?.(ev.data);
    case 'token':
      return h.onToken(ev.data.t);
    case 'done':
      return h.onDone(ev.data);
    case 'error':
      return h.onError(ev.data);
    case 'changed':
      return h.onChanged?.(ev.data.domains);
    case 'proposal':
      return h.onProposal?.(ev.data);
    default: {
      // Evento novo no contrato sem tratamento aqui: erro de compilação, não silêncio.
      const unhandled: never = ev;
      return unhandled;
    }
  }
}
