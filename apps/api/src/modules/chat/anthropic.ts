import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaMessage,
  BetaMessageParam,
  BetaMessageStreamParams,
  BetaRawMessageStreamEvent,
  BetaTextBlockParam,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { LlmError, type LlmClient, type TutorRequest } from './llm';
import { renderTutorPrompt, type TutorPrompt } from './prompt';

/** O pedaço do SDK que o adapter usa (`new Anthropic().beta.messages` serve; os testes passam um falso). */
export interface ClaudeMessages {
  stream(
    params: BetaMessageStreamParams,
    options?: { signal?: AbortSignal },
  ): AsyncIterable<BetaRawMessageStreamEvent> & { finalMessage(): Promise<BetaMessage> };
}

export type ClaudeEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface ClaudeOptions {
  messages: ClaudeMessages;
  /** Ex.: `claude-opus-5-5` (vem de `TUTOR_ANTHROPIC_MODEL`). */
  model: string;
  /** Profundidade do raciocínio; no chat, `low` (decisão de custo do grupo). */
  effort?: ClaudeEffort;
  /** Teto da resposta (raciocínio + texto). As regras pedem ~250 palavras; o teto limita o custo. */
  maxTokens?: number;
}

const UNAVAILABLE = 'O Professor Tutor não conseguiu responder agora. Tente novamente em instantes.';
const REFUSED = 'O Professor Tutor não pode ajudar com esse pedido. Reformule a pergunta ou fale com o professor da disciplina.';
const TRUNCATED = 'A resposta ficou longa demais e foi cortada. Peça para o Tutor continuar ou faça uma pergunta mais curta.';

/** Monta o pedido na ordem do cache: regras (bloco 1) → situação do aluno (bloco 2) → conversa → dados + pergunta. */
export function claudeParams(p: TutorPrompt, o: Pick<ClaudeOptions, 'model' | 'effort' | 'maxTokens'>): BetaMessageStreamParams {
  const system: BetaTextBlockParam[] = [
    { type: 'text', text: p.rules, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: p.situation, cache_control: { type: 'ephemeral' } },
  ];
  const lastContent: BetaTextBlockParam[] = [
    ...(p.turnData ? [{ type: 'text' as const, text: p.turnData }] : []),
    { type: 'text', text: p.question },
  ];
  const messages: BetaMessageParam[] = [
    ...p.earlier.map((t): BetaMessageParam => ({ role: t.role, content: t.content })),
    { role: 'user', content: lastContent },
  ];
  return {
    model: o.model,
    max_tokens: o.maxTokens ?? 8192,
    thinking: { type: 'adaptive' },
    output_config: { effort: o.effort ?? 'low' },
    // Recusa dos classificadores: a API tenta de novo num modelo de reserva, no mesmo stream.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages,
  };
}

function friendly(e: unknown): LlmError {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return new LlmError('ai_not_configured', 'A chave da IA parece inválida. Avise o administrador.');
  }
  if (e instanceof Anthropic.PaymentRequiredError) {
    return new LlmError('ai_no_credit', 'A conta da IA está sem créditos no momento.');
  }
  if (e instanceof Anthropic.RateLimitError) {
    return new LlmError('ai_busy', 'A IA está muito ocupada agora. Tente de novo em instantes.');
  }
  if (e instanceof Anthropic.APIError && e.status === 529) {
    return new LlmError('ai_busy', 'A IA está muito ocupada agora. Tente de novo em instantes.');
  }
  // 400 (pedido inválido, sem crédito), 5xx, rede: o aluno vê a mensagem genérica; o detalhe fica no log.
  console.error('[api] falha na API da Anthropic:', e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
  return new LlmError('ai_unavailable', UNAVAILABLE);
}

/** Professor Tutor na API da Anthropic (SDK oficial), com streaming e cache de prompt. */
export class ClaudeLlm implements LlmClient {
  readonly mode = 'anthropic' as const;
  constructor(private readonly o: ClaudeOptions) {}

  async *stream(req: TutorRequest, signal?: AbortSignal): AsyncGenerator<string> {
    const params = claudeParams(renderTutorPrompt(req), this.o);
    let final: BetaMessage;
    try {
      const stream = this.o.messages.stream(params, { signal });
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta' && event.delta.text) {
          yield event.delta.text;
        }
      }
      final = await stream.finalMessage();
    } catch (e) {
      if (signal?.aborted) return;
      throw friendly(e);
    }
    // Sempre olhar o stop_reason: recusa (mesmo depois do modelo de reserva) e corte por tamanho.
    if (final.stop_reason === 'refusal') throw new LlmError('ai_refused', REFUSED, { discardPartial: true });
    if (final.stop_reason === 'max_tokens' || final.stop_reason === 'model_context_window_exceeded') {
      throw new LlmError('ai_truncated', TRUNCATED);
    }
  }
}

/** Cliente real. Só chamado em `server.ts` quando há `TUTOR_ANTHROPIC_API_KEY`. */
export function createClaudeLlm(o: { apiKey: string; model: string; effort?: ClaudeEffort }): ClaudeLlm {
  const client = new Anthropic({ apiKey: o.apiKey });
  return new ClaudeLlm({ messages: client.beta.messages, model: o.model, effort: o.effort });
}
