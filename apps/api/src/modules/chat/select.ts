import type { ApiConfig } from '../../config';
import { createClaudeLlm, type ClaudeEffort } from './anthropic';
import { DemoLlm } from './demo';
import type { LlmClient } from './llm';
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
    return new OpenRouterLlm({ apiKey: config.openRouterApiKey, model: config.llmModel, baseUrl: config.openRouterBaseUrl });
  }
  return new DemoLlm();
}
