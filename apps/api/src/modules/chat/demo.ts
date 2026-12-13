import type { LlmClient, LlmItem, ProposalRequest, TutorRequest, WorkLevel } from './llm';
import { sourceLabel } from './materials-context';
import { addDays, dayMonth, isRealDate, weekdayName, weekdayOf } from '../../lib/dates';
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
  const tema = req.subjectName ? (req.study.subject?.officialName ? `${req.subjectName} (no LEX: ${req.study.subject.officialName})` : req.subjectName) : 'o assunto';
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

// ---------------------------------------------------------------------------
// Propostas de demonstração (sem chave): frases fixas que o demo reconhece, para testar o fluxo sem pagar IA.
//   "terminei <tópico>" / "concluí <tópico>" (um tópico em aberto do aluno) → marcar o tópico como concluído
//   "entreguei <trabalho>" (um trabalho a fazer do aluno)                    → marcar o trabalho como entregue fora do LEX
//   "tenho prova de <disciplina> <dia>" (sexta, quarta-feira… ou 30/10)      → ajuste do plano: prova
// ---------------------------------------------------------------------------

/** Minúsculas e sem acentos, para comparar o que o aluno digitou com os nomes dos dados dele. */
const plain = (s: string): string => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

const DONE_RE = /\b(?:terminei|conclui|concluimos|finalizei|acabei(?: de estudar)?)\s+(.+)$/;
const DELIVERED_RE = /\b(?:entreguei|enviei|mandei)\s+(.+)$/;
const EXAM_RE = /\btenho (?:uma )?prova (?:de |do |da |em )?(.+)$/;
const WEEKDAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const DATE_TOKEN = new RegExp(`\\b(?:(${WEEKDAYS.join('|')})(?:-feira)?|(\\d{1,2})/(\\d{1,2}))\\b`);

const lastQuestion = (req: TutorRequest): string => req.history.filter((t) => t.role === 'user').at(-1)?.content ?? '';

function topicDoneProposal(req: TutorRequest, text: string): ProposalRequest | null {
  const said = DONE_RE.exec(text)?.[1]?.replace(/[.!?]+$/, '').replace(/^(?:o |a |os |as )?(?:topico |tema |assunto )?(?:de |do |da )?/, '').trim();
  if (!said || said.length < 3) return null;
  const hits = (req.refs?.topics ?? [])
    .map((t) => ({ t, name: plain(t.title) }))
    .filter((x) => said.includes(x.name) || (said.length >= 4 && x.name.includes(said)))
    .sort((a, b) => b.name.length - a.name.length);
  const topic = hits[0]?.t;
  if (!topic) return null;
  return {
    kind: 'study_actions',
    input: {
      summary: `Marcar o tópico "${excerpt(topic.title, 80)}" como concluído.`,
      actions: [{ type: 'topic.update', topicId: topic.id, status: 'concluido' }],
    },
  };
}

function deliveredProposal(req: TutorRequest, text: string): ProposalRequest | null {
  const said = DELIVERED_RE.exec(text)?.[1]?.replace(/[.!?]+$/, '').replace(/^(?:o |a |os |as )?(?:trabalho |projeto |atividade )?(?:de |do |da )?/, '').trim();
  if (!said || said.length < 3) return null;
  const hits = (req.refs?.assignments ?? [])
    .map((a) => ({ a, name: plain(a.title) }))
    .filter((x) => said.includes(x.name) || (said.length >= 4 && x.name.includes(said)))
    .sort((a, b) => b.name.length - a.name.length);
  const assignment = hits[0]?.a;
  if (!assignment) return null;
  return {
    kind: 'study_actions',
    input: {
      summary: `Marcar "${excerpt(assignment.title, 80)}" como entregue fora do LEX.`,
      actions: [{ type: 'assignment.deliver', assignmentId: assignment.id, delivered: true }],
    },
  };
}

function examProposal(req: TutorRequest, text: string): ProposalRequest | null {
  const rest = EXAM_RE.exec(text)?.[1];
  const today = req.refs?.today ?? req.study.today;
  const token = rest ? DATE_TOKEN.exec(rest) : null;
  if (!rest || !token) return null;
  let date: string | null = null;
  if (token[1]) {
    // "na sexta": a próxima sexta depois de hoje (de 1 a 7 dias).
    const ahead = (WEEKDAYS.indexOf(token[1]) - weekdayOf(today) + 7) % 7 || 7;
    date = addDays(today, ahead);
  } else {
    const [day, month] = [Number(token[2]), Number(token[3])];
    const year = Number(today.slice(0, 4));
    const pad = (n: number) => String(n).padStart(2, '0');
    const thisYear = `${year}-${pad(month)}-${pad(day)}`;
    const candidate = isRealDate(thisYear) && thisYear >= today ? thisYear : `${year + 1}-${pad(month)}-${pad(day)}`;
    date = isRealDate(candidate) ? candidate : null;
  }
  if (!date) return null;
  const said = rest.slice(0, token.index).trim().replace(/\s+(?:na|no|em|dia|para|a|de)$/, '');
  if (said.length < 3) return null;
  const subject = (req.refs?.subjects ?? [])
    .map((s) => ({ s, name: plain(s.name) }))
    .filter((x) => said.includes(x.name) || x.name.includes(said))
    .sort((a, b) => b.name.length - a.name.length)[0]?.s;
  if (!subject) return null;
  const title = `Prova de ${subject.name}`.slice(0, 80);
  return {
    kind: 'plan_adjustment',
    input: {
      summary: `Avisar o plano da prova de ${excerpt(subject.name, 60)} em ${weekdayName(date).split('-')[0]}, ${dayMonth(date)}.`,
      adjustment: { kind: 'prova', subjectId: subject.id, date, title },
    },
  };
}

/** A proposta que a frase do aluno pede, ou `null` (e aí o demo responde como sempre). */
export function demoProposal(req: TutorRequest): ProposalRequest | null {
  const text = plain(lastQuestion(req));
  return topicDoneProposal(req, text) ?? deliveredProposal(req, text) ?? examProposal(req, text);
}

const DEMO_BANNER = '> 🧪 **Modo demonstração** — esta resposta é simulada, não vem de uma IA.';

/** Resposta de demonstração do modo trabalho: uma por degrau da Escada de dicas, sempre sem entregar nada do trabalho. */
export function demoWorkAnswer(req: TutorRequest): string {
  const w = req.work!;
  const task = `"${excerpt(w.title, 80)}"`;
  const base = w.brief ? '' : '\n\nDica: cole o enunciado na tela da trilha para eu comentar com base nele.';
  const byLevel: Record<WorkLevel, string[]> = {
    0: [`Antes de qualquer coisa: com as suas palavras, o que o trabalho ${task} pede que você entregue? Qual parte você não sabe por onde começar?`],
    1: [`**Pista:** procure, nos materiais da disciplina, o conceito que o trabalho ${task} usa. Anote com as suas palavras o que ele diz e onde ele aparece no enunciado.`, '', ...demoMaterialsLines(req)],
    2: [`**Primeiro passo:** liste os itens que o enunciado pede e escolha o mais simples para começar. Faça só esse e me mostre como ficou, que eu comento.`],
    3: [`**Exemplo parecido (não é o seu):** imagine um trabalho de outro tema com a mesma estrutura. Primeiro identifique o que se pede; depois escolha o método; por fim confira com os critérios. Agora aplique esse caminho ao seu trabalho ${task}.`],
  };
  const attempt = w.attempt && w.policy !== 'entender' ? ['Recebi a sua tentativa. Compare-a, critério por critério, com o enunciado e me diga o que você acha que ainda falta.', ''] : [];
  return [DEMO_BANNER, '', `Olá, ${req.student.firstName}! (degrau ${w.level} da Escada de dicas)`, '', ...attempt, ...byLevel[w.level]].join('\n') + base;
}

const DEMO_PROPOSAL_ANSWER = (req: TutorRequest): string =>
  `> 🧪 **Modo demonstração** — esta resposta é simulada, não vem de uma IA.\n\nCerto, ${req.student.firstName}! Entendi a mudança que você quer.`;

export class DemoLlm implements LlmClient {
  readonly mode = 'demo' as const;
  /** Atraso entre palavras (use 0 nos testes). */
  constructor(private readonly opts: { delayMs?: number } = {}) {}

  async *stream(req: TutorRequest, signal?: AbortSignal): AsyncGenerator<LlmItem> {
    const proposal = req.work ? null : demoProposal(req);
    // Palavras com o espaço/quebra de linha que vem depois, para preservar o Markdown.
    for (const piece of (req.work ? demoWorkAnswer(req) : proposal ? DEMO_PROPOSAL_ANSWER(req) : demoAnswer(req)).match(/\S+\s*/g) ?? []) {
      if (signal?.aborted) return;
      yield piece;
      await sleep(this.opts.delayMs ?? 25, signal);
    }
    if (proposal && !signal?.aborted) yield { proposal };
  }
}
