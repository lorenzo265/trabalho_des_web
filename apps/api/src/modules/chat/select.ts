import type { ApiConfig } from '../../config';
import { createClaudeLlm, type ClaudeEffort } from './anthropic';
import { DemoLlm } from './demo';
import type { AiMode, LlmClient } from './llm';
import { OpenRouterLlm } from './openrouter';

/**
 * Escolhe o modelo do Professor Tutor: Claude (`TUTOR_ANTHROPIC_API_KEY`) > OpenRouter (`OPENROUTER_API_KEY`) > demonstração.
 * Sem chave nenhuma o app roda em demonstração, que é o padrão. Com as duas chaves vale a da Anthropic, com aviso no log.
 */
export function pickLlm(config: ApiConfig, warn: (msg: string) => void = console.warn): LlmClient {
  if (config.anthropicApiKey) {
    if (config.openRouterApiKey) warn('[api] TUTOR_ANTHROPIC_API_KEY e OPENROUTER_API_KEY definidas: o Tutor usa a Anthropic e ignora o OpenRouter.');
    return createClaudeLlm({ apiKey: config.anthropicApiKey, model: config.anthropicModel, effort: config.anthropicEffort as ClaudeEffort });
  }
  if (config.openRouterApiKey) {
    return new OpenRouterLlm({
      apiKey: config.openRouterApiKey,
      model: config.llmModel,
      fallbackModels: config.llmFallbackModels,
      baseUrl: config.openRouterBaseUrl,
    });
  }
  return new DemoLlm();
}

/**
 * Nome do provedor em palavras, para o aluno saber para quem os dados vão (`aiProvider` em `GET /api/config`). Vive aqui, ao lado
 * de `pickLlm`, porque é a mesma decisão: o modelo mostrado é o `LLM_MODEL` que o OpenRouter de fato usa, e as reservas
 * (`LLM_FALLBACK_MODELS`) aparecem como contagem.
 */
export function aiProviderLabel(mode: AiMode, config: ApiConfig): string {
  switch (mode) {
    case 'anthropic':
      return 'Anthropic (Claude)';
    case 'openrouter': {
      const n = config.llmFallbackModels.length;
      return `OpenRouter: ${config.llmModel}${n ? ` (+${n} ${n === 1 ? 'reserva' : 'reservas'})` : ''}`;
    }
    case 'demo':
      return 'demonstração';
  }
}
