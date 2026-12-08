import type { LlmClient, TutorRequest } from './llm';
import { sourceLabel } from './materials-context';
import { levelLabel } from './prompt';
import { summarizeStudy } from './study-context';

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (ms <= 0 || signal?.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

const excerpt = (s: string, max = 140) => {
  const flat = s.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

const TOM = {
  medio: 'Vou explicar de um jeito bem simples e com calma.',
  superior: 'Vamos aprofundar com um pouco mais de rigor.',
  concurso: 'Vou focar no que costuma aparecer em prova.',
} as const;

/** Mostra que o tutor enxerga a situação de estudos do aluno (mesmo sem IA real). */
function demoStudyLine(req: TutorRequest): string[] {
  const s = summarizeStudy(req.study);
  const parts: string[] = [];
  if (s.openTopics > 0) parts.push(`você tem **${s.openTopics}** tópico(s) em aberto`);
  if (s.nextDue) parts.push(`o próximo prazo é **${excerpt(s.nextDue.title, 60)}** (${s.nextDue.dueDate})`);
  const lines = parts.length ? [`📚 Pelo que vejo no seu painel: ${parts.join(' e ')}.`, ''] : [];
  if (s.planToday?.length) {
    lines.push(`🗓️ No seu plano de hoje: ${s.planToday.map((i) => `**${excerpt(i.title, 60)}** (${i.minutes} min)`).join(', ')}.`, '');
  }
  return lines;
}

/** Mostra os trechos dos materiais do aluno que a busca encontrou. */
function demoMaterialsLines(req: TutorRequest): string[] {
  const m = req.materials.slice(0, 2).map((h) => ({ source: sourceLabel(h), excerpt: h.text }));
  if (!m.length) return [];
  return [
    '📎 **Nos seus materiais** encontrei:',
    '',
    ...m.flatMap((x) => [`> «${excerpt(x.excerpt, 220)}»`, `> — *${excerpt(x.source, 100)}*`, '']),
  ];
}

/** Resposta didática determinística, claramente identificada como demonstração. */
export function demoAnswer(req: TutorRequest): string {
  const question = excerpt(req.history.filter((t) => t.role === 'user').at(-1)?.content ?? '');
  const tema = req.subjectName ?? 'o assunto';
  return [
    '> 🧪 **Modo demonstração** — esta resposta é simulada, não vem de uma IA. Configure `TUTOR_ANTHROPIC_API_KEY` (ou `OPENROUTER_API_KEY`) para conversar com o Professor Tutor de verdade.',
    '',
    `Olá, ${req.student.firstName}! Vamos pensar juntos sobre **${tema}** (${levelLabel(req.student.level)}). ${TOM[req.student.level]}`,
    '',
    ...demoStudyLine(req),
    ...demoMaterialsLines(req),
    `Sobre a sua dúvida — "${question}":`,
    '',
    '1. **Ideia central:** resuma em uma frase o que você quer descobrir.',
    `2. **Exemplo concreto:** escolha um caso pequeno de ${tema} e resolva passo a passo, no papel.`,
    '3. **Conferência:** compare o resultado com o que você esperava e anote onde ficou em dúvida.',
    '',
    `**Para checar o entendimento:** com as suas palavras, qual é a parte mais difícil de "${question}" para você agora?`,
  ].join('\n');
}

export class DemoLlm implements LlmClient {
  readonly mode = 'demo' as const;
  /** Atraso entre palavras (use 0 nos testes). */
  constructor(private readonly opts: { delayMs?: number } = {}) {}

  async *stream(req: TutorRequest, signal?: AbortSignal): AsyncGenerator<string> {
    // Palavras com o espaço/quebra de linha que vem depois, para preservar o Markdown.
    for (const piece of demoAnswer(req).match(/\S+\s*/g) ?? []) {
      if (signal?.aborted) return;
      yield piece;
      await sleep(this.opts.delayMs ?? 25, signal);
    }
  }
}
