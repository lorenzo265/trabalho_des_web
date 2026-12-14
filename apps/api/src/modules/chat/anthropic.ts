import Anthropic from '@anthropic-ai/sdk';
import { planAdjustmentProposalInputSchema, tutorProposalInputSchema, type ProposalKind } from '@edumind/contracts';
import { z } from 'zod';
import type {
  BetaMessage,
  BetaMessageParam,
  BetaMessageStreamParams,
  BetaRawMessageStreamEvent,
  BetaTextBlockParam,
  BetaTool,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { LlmError, type LlmClient, type LlmItem, type TutorRequest } from './llm';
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

/** Teto de tokens (raciocínio + texto) no modo trabalho: as regras pedem ~150 palavras. */
export const WORK_MAX_TOKENS = 2048;

const UNAVAILABLE = 'O Professor Tutor não conseguiu responder agora. Tente novamente em instantes.';
const REFUSED = 'O Professor Tutor não pode ajudar com esse pedido. Reformule a pergunta ou fale com o professor da disciplina.';
const TRUNCATED = 'A resposta ficou longa demais e foi cortada. Peça para o Tutor continuar ou faça uma pergunta mais curta.';

/**
 * As duas ferramentas de proposta (do cliente: o servidor as executa, o modelo só as pede). Nome em inglês, descrição em
 * português. O schema de entrada é o do contrato (`z.toJSONSchema`), o mesmo que valida a proposta no servidor.
 * Nenhuma ferramenta APLICA algo: criam um cartão que o aluno confirma. Sem `tool_choice` forçado (o modelo decide).
 * A lista é fixa e fica ANTES do prompt de sistema na ordem do cache, então entra no prefixo em cache.
 */
const toolSchema = (schema: z.ZodType): BetaTool['input_schema'] => {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>;
  return rest as BetaTool['input_schema'];
};

export const PROPOSAL_TOOL_KIND: Readonly<Partial<Record<string, ProposalKind>>> = {
  propose_study_actions: 'study_actions',
  propose_plan_adjustment: 'plan_adjustment',
};

export const PROPOSAL_TOOLS: readonly BetaTool[] = [
  {
    name: 'propose_study_actions',
    description:
      'Propõe ao aluno, num cartão que ele confirma, mudar as metas do dia, os tópicos ou um trabalho: criar uma meta (de hoje até daqui a 6 dias), ' +
      'marcar uma meta como feita ou mudar o dia dela, mudar o status ou o prazo de um tópico (inclusive concluído), ' +
      'ou marcar um trabalho como entregue fora do LEX (assignment.deliver, quando o aluno diz que já entregou por e-mail, papel ou outro canal). ' +
      'Use SOMENTE quando o aluno pedir claramente uma dessas mudanças ("terminei o tópico X", "põe uma meta para amanhã", "entreguei o trabalho de BD por e-mail"). ' +
      'NUNCA use para fazer o trabalho ou a lição do aluno, nem por iniciativa sua. Não apaga nada e não mexe em notas, pesos, tempo estudado ou conta. ' +
      'Entregar fora do LEX é só uma anotação do aluno: não muda a situação, a nota nem o prazo que o LEX mostra. ' +
      'Use só os números (#) do bloco <referencias_das_propostas>. A ferramenta não muda nada sozinha: o aluno confirma depois.',
    eager_input_streaming: true,
    input_schema: toolSchema(tutorProposalInputSchema),
  },
  {
    name: 'propose_plan_adjustment',
    description:
      'Propõe ao aluno, num cartão que ele confirma, um ajuste do plano de estudos da semana: uma prova (disciplina, data e nome), ' +
      'pouco tempo por semana num período ou foco numa disciplina até uma data. ' +
      'Use SOMENTE quando o aluno disser que tem uma prova, que a semana está corrida ou que quer focar numa disciplina. ' +
      'Trabalho que o aluno já entregou NÃO é ajuste do plano: use propose_study_actions. ' +
      'NUNCA use para fazer o trabalho do aluno nem por iniciativa sua. Não muda nota, peso nem prazo de trabalho. ' +
      'Use só os números (#) do bloco <referencias_das_propostas>. A ferramenta não muda nada sozinha: o aluno confirma depois.',
    eager_input_streaming: true,
    input_schema: toolSchema(planAdjustmentProposalInputSchema),
  },
];

/** Monta o pedido na ordem do cache: ferramentas → regras (bloco 1) → situação do aluno (bloco 2) → conversa → dados + pergunta. */
export function claudeParams(p: TutorPrompt, o: Pick<ClaudeOptions, 'model' | 'effort' | 'maxTokens'>): BetaMessageStreamParams {
  const system: BetaTextBlockParam[] = [
    { type: 'text', text: p.rules, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: p.situation, cache_control: { type: 'ephemeral' } },
  ];
  // Os ids das propostas e os trechos dos materiais mudam a cada pergunta: vão juntos, depois do último ponto de cache.
  const turnData = [p.proposalRefs, p.turnData].filter((x): x is string => !!x).join('\n\n');
  const lastContent: BetaTextBlockParam[] = [
    ...(turnData ? [{ type: 'text' as const, text: turnData }] : []),
    { type: 'text', text: p.question },
  ];
  const messages: BetaMessageParam[] = [
    ...p.earlier.map((t): BetaMessageParam => ({ role: t.role, content: t.content })),
    { role: 'user', content: lastContent },
  ];
  return {
    model: o.model,
    // Modo trabalho: teto menor (resposta curta) e nenhuma ferramenta; nada que o modelo chame pode mudar algo ou devolver o trabalho pronto.
    max_tokens: p.work ? WORK_MAX_TOKENS : (o.maxTokens ?? 8192),
    thinking: { type: 'adaptive' },
    output_config: { effort: o.effort ?? 'low' },
    // Recusa dos classificadores: a API tenta de novo num modelo de reserva, no mesmo stream.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    ...(p.work ? {} : { tools: [...PROPOSAL_TOOLS] }),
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

/** O SDK não conseguiu ler o JSON de uma ferramenta (com `eager_input_streaming` a API não o confere antes). */
const isToolJsonError = (e: unknown): boolean =>
  e instanceof Anthropic.AnthropicError && !(e instanceof Anthropic.APIError) && e.message.includes('Unable to parse tool parameter JSON');

/**
 * Professor Tutor na API da Anthropic (SDK oficial), com streaming e cache de prompt.
 *
 * Propostas: quando o modelo para com `tool_use`, o adapter entrega UM `{ proposal: { kind, input } }` depois do texto e
 * encerra. Não há segunda rodada (nada de `tool_result`): quem decide é o aluno, no cartão. O `input` vai SEM confiança
 * (com `eager_input_streaming` a API não o valida e o SDK pode devolver um objeto cortado): `createProposal` valida o formato
 * e os ids, e proposta inválida vira só uma frase para o aluno. Só o texto entra no histórico da conversa.
 */
export class ClaudeLlm implements LlmClient {
  readonly mode = 'anthropic' as const;
  constructor(private readonly o: ClaudeOptions) {}

  async *stream(req: TutorRequest, signal?: AbortSignal): AsyncGenerator<LlmItem> {
    const params = claudeParams(renderTutorPrompt(req), this.o);
    let final: BetaMessage | null = null;
    let openTool: string | null = null;
    let brokenTool: ProposalKind | null = null;
    try {
      const stream = this.o.messages.stream(params, { signal });
      for await (const event of stream) {
        if (event.type === 'content_block_start' && event.content_block.type === 'tool_use') {
          openTool = event.content_block.name;
        } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta' && event.delta.text) {
          yield event.delta.text;
        }
      }
      final = await stream.finalMessage();
    } catch (e) {
      if (signal?.aborted) return;
      // JSON de ferramenta quebrado no meio do stream: o aluno pediu uma mudança e a proposta não veio inteira.
      const kind = openTool ? PROPOSAL_TOOL_KIND[openTool] : undefined;
      if (!(isToolJsonError(e) && kind)) throw friendly(e);
      console.error('[api] ferramenta de proposta com JSON inválido:', openTool);
      brokenTool = kind;
    }
    if (brokenTool) {
      yield { proposal: { kind: brokenTool, input: undefined } };
      return;
    }
    // Sempre olhar o stop_reason: recusa (mesmo depois do modelo de reserva) e corte por tamanho (uma ferramenta cortada nunca vale).
    if (final!.stop_reason === 'refusal') throw new LlmError('ai_refused', REFUSED, { discardPartial: true });
    if (final!.stop_reason === 'max_tokens' || final!.stop_reason === 'model_context_window_exceeded') {
      throw new LlmError('ai_truncated', TRUNCATED);
    }
    if (final!.stop_reason === 'tool_use') {
      for (const block of final!.content ?? []) {
        const kind = block.type === 'tool_use' ? PROPOSAL_TOOL_KIND[block.name] : undefined;
        if (block.type === 'tool_use' && kind) {
          yield { proposal: { kind, input: block.input } }; // no máximo uma por turno
          return;
        }
      }
    }
  }
}

/** Cliente real. Só chamado em `server.ts` quando há `TUTOR_ANTHROPIC_API_KEY`. */
export function createClaudeLlm(o: { apiKey: string; model: string; effort?: ClaudeEffort }): ClaudeLlm {
  const client = new Anthropic({ apiKey: o.apiKey });
  return new ClaudeLlm({ messages: client.beta.messages, model: o.model, effort: o.effort });
}
