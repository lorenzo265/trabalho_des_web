import {
  PLAN_HORIZON_DAYS,
  type PlanDay,
  type PlanItem,
  type PlanItemKind,
  type PracticeStyle,
  type StudyPlan,
  type StudyProfile,
  type SubjectPriority,
  type TechniqueId,
} from '@edumind/contracts';
import { addDays, dayMonth, diffDays, dueLabel, weekdayOf } from '../../lib/dates';
import type { SituationAssignment, SituationSubject, SituationTopic, StudentSituation } from './snapshot';

/**
 * Motor do plano de estudos (puro): Situação do aluno + perfil → plano dos próximos 7 dias.
 *
 * Ordem de montagem (cada regra aponta a técnica com evidência que a justifica, ver docs/pesquisa):
 * 1. Prioridade de cada disciplina: risco na nota, prazos próximos (pesados pelo valor do trabalho), tópicos em
 *    aberto, disciplina marcada como difícil e pouco estudo recente.
 * 2. Tarefas com data certa: etapas dos trabalhos com prazo interno antes da entrega (planejamento de trás para
 *    frente), estudo na véspera do prazo de um tópico, revisões espaçadas dos tópicos concluídos (1, 3, 7, 14 e 30
 *    dias) e revisão no dia seguinte a cada aula.
 * 3. O tempo livre de cada dia disponível é dividido em blocos e distribuído pela prioridade, alternando disciplinas
 *    (prática intercalada): estudar o próximo tópico ou praticar de memória o que já foi visto.
 */

const MAX_TITLE = 200;
const MAX_MINUTES = 600;
const MAX_REVIEWS_PER_DAY = 3;
const REVIEW_OFFSETS = [1, 3, 7, 14, 30];
const DEADLINE_WINDOW = 14;
const STAGE_WINDOW = 10;
const ASSIGNMENT_LOOKAHEAD = 30;
const OVERDUE_LOOKBACK = 7;
const KIND_ORDER: Record<PlanItemKind, number> = { revisao: 0, trabalho: 1, estudo: 2, pratica: 3 };

const clip = (s: string, max = MAX_TITLE): string => {
  const flat = s.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};
const quote = (s: string) => `"${clip(s, 80)}"`;
const fmtGrade = (g: number): string => String(Math.round(g * 10) / 10).replace('.', ',');
const round1 = (n: number) => Math.round(n * 10) / 10;

// ---------------------------------------------------------------------------
// 1. Prioridades
// ---------------------------------------------------------------------------

export function subjectPriorities(s: StudentSituation, profile: StudyProfile): SubjectPriority[] {
  const gradeWeight = profile.goal === 'passar' || profile.goal === 'subir_media' ? 1.5 : 1;
  const hard = new Set(profile.hardSubjects);
  const deadlineEnd = addDays(s.today, DEADLINE_WINDOW);

  const scored = s.subjects.map((sub) => {
    const reasons: string[] = [];
    let score = 1;
    const p = sub.projection;
    if (p.status === 'impossible') {
      score += 3 * gradeWeight;
      reasons.push(`A meta ${fmtGrade(p.target)} já não fecha: cada ponto nos trabalhos que faltam conta`);
    } else if (p.status === 'possible' && p.gradedCount > 0) {
      const needed = p.needed ?? 0;
      score += (2 + (needed > 8 ? 1 : needed > 6 ? 0.5 : 0)) * gradeWeight;
      reasons.push(`Precisa de ${fmtGrade(needed)} nos trabalhos que faltam para chegar a ${fmtGrade(p.target)}`);
    } else if (p.status === 'on_track' && p.gradedCount > 0) {
      score += 0.5 * gradeWeight;
    }

    const pending = s.assignments.filter(
      (a) => a.subjectId === sub.id && a.status === 'pendente' && a.dueDate >= s.today && a.dueDate <= deadlineEnd,
    );
    for (const a of pending) {
      const days = diffDays(s.today, a.dueDate);
      const urgency = days <= 3 ? 2 : days <= 7 ? 1 : 0.5;
      score += urgency * (0.5 + a.share / 100);
    }
    if (pending[0]) {
      const a = pending[0];
      reasons.push(`Trabalho ${quote(a.title)} vence ${dueLabel(a.dueDate, s.today)}${a.share > 0 ? ` (${fmtShare(a.share)} da média)` : ''}`);
    }

    const open = sub.topics.filter((t) => t.status !== 'concluido').length;
    if (open > 0) {
      score += Math.min(2, 0.25 * open);
      reasons.push(open === 1 ? '1 tópico em aberto' : `${open} tópicos em aberto`);
    }
    if (hard.has(sub.id)) {
      score += 1.5;
      reasons.push('Você marcou como difícil');
    }
    const hasWork = open > 0 || pending.length > 0;
    if (hasWork && sub.recentMinutes < 30) {
      score += 0.5;
      reasons.push('Pouco estudo nas últimas duas semanas');
    }
    const atRisk = p.status === 'impossible' || (p.status === 'possible' && p.gradedCount > 0);
    if (!hasWork && !atRisk && !hard.has(sub.id)) {
      score = 0.5;
      reasons.push('Em dia: só revisões e prática leve');
    }
    return { sub, score: round1(score), reasons };
  });

  const total = scored.reduce((n, x) => n + x.score, 0);
  return scored
    .map(({ sub, score, reasons }) => ({
      subjectId: sub.id,
      name: sub.name,
      color: sub.color,
      score,
      share: total > 0 ? round1((score / total) * 100) : 0,
      reasons,
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'pt-BR'));
}

const fmtShare = (share: number) => `${String(Math.round(share)).replace('.', ',')}%`;

// ---------------------------------------------------------------------------
// 2–3. Plano
// ---------------------------------------------------------------------------

interface Builder {
  today: string;
  end: string;
  dates: string[];
  available: Set<string>;
  items: Map<string, PlanItem[]>;
}

export function buildPlan(
  s: StudentSituation,
  profile: StudyProfile,
  personalized: boolean,
  horizon: number = PLAN_HORIZON_DAYS,
): StudyPlan {
  const dates = Array.from({ length: horizon }, (_, i) => addDays(s.today, i));
  const days = new Set(profile.days);
  const b: Builder = {
    today: s.today,
    end: dates[dates.length - 1]!,
    dates,
    available: new Set(dates.filter((d) => days.has(weekdayOf(d)))),
    items: new Map(dates.map((d) => [d, []])),
  };
  const block = profile.blockMinutes;
  const blocksPerDay = Math.max(1, Math.min(12, Math.round(profile.weeklyMinutes / Math.max(1, profile.days.length) / block)));
  const capacity = blocksPerDay * block;
  const priorities = subjectPriorities(s, profile);
  const subjectById = new Map(s.subjects.map((x) => [x.id, x]));

  // 2. Tarefas com data certa.
  for (const a of s.assignments) {
    const sub = subjectById.get(a.subjectId);
    if (!sub || a.status !== 'pendente') continue;
    if (a.dueDate < s.today) {
      if (diffDays(a.dueDate, s.today) <= OVERDUE_LOOKBACK) addOverdue(b, sub, a, block);
    } else if (diffDays(s.today, a.dueDate) <= ASSIGNMENT_LOOKAHEAD) {
      addAssignmentStages(b, sub, a, profile, capacity);
    }
  }
  for (const sub of s.subjects) {
    for (const t of sub.topics) {
      if (t.status !== 'concluido' && t.dueDate && t.dueDate >= s.today && t.dueDate <= b.end) addTopicDeadline(b, sub, t, block);
      if (t.status === 'concluido' && t.doneDate) addSpacedReviews(b, sub, t, block);
    }
  }
  addLessonReviews(b, s, block);

  // 3. Tempo livre: blocos distribuídos pela prioridade, alternando disciplinas.
  fill(b, s, priorities, profile, capacity);

  const planDays: PlanDay[] = dates.map((date) => {
    const order = new Map(priorities.map((p, i) => [p.subjectId, i]));
    const items = [...b.items.get(date)!].sort(
      (x, y) => KIND_ORDER[x.kind] - KIND_ORDER[y.kind] || (order.get(x.subjectId) ?? 99) - (order.get(y.subjectId) ?? 99),
    );
    return { date, available: b.available.has(date), minutes: items.reduce((n, i) => n + i.minutes, 0), items };
  });

  return {
    today: s.today,
    personalized,
    weeklyMinutes: profile.weeklyMinutes,
    blockMinutes: block,
    capacityMinutes: capacity,
    breakMinutes: profile.breakMinutes,
    priorities,
    days: planDays,
  };
}

/** Acrescenta a tarefa; com o mesmo id no mesmo dia, soma os minutos (ex.: dois blocos de prática). */
function push(b: Builder, item: PlanItem): void {
  const list = b.items.get(item.date);
  if (!list) return;
  const same = list.find((i) => i.id === item.id);
  if (same) {
    same.minutes = Math.min(MAX_MINUTES, same.minutes + item.minutes);
    return;
  }
  list.push({ ...item, title: clip(item.title), minutes: Math.max(1, Math.min(MAX_MINUTES, item.minutes)) });
}

const base = (sub: SituationSubject) => ({ subjectId: sub.id, subjectName: sub.name, subjectColor: sub.color });

/** Primeiro dia disponível a partir de `date` (inclusive) até o fim do plano; `null` se não houver. */
function nextAvailable(b: Builder, date: string): string | null {
  for (let d = date < b.today ? b.today : date; d <= b.end; d = addDays(d, 1)) if (b.available.has(d)) return d;
  return null;
}

// --- Trabalhos ---------------------------------------------------------------

const STAGES: { label: string; technique: TechniqueId; detail: (block: number) => string; prompt: (t: string) => string }[] = [
  {
    label: 'Entender o pedido',
    technique: 'planejamento_reverso',
    detail: () => 'Leia o enunciado e os critérios de avaliação. Anote o que precisa entregar e em que formato, divida o trabalho em partes e decida o dia e a hora da próxima etapa.',
    prompt: (t) => `Quero entender o que o trabalho ${t} pede. Me ajude a listar o que preciso entregar e a dividir em etapas, sem fazer o trabalho por mim.`,
  },
  {
    label: 'Pesquisar e esboçar',
    technique: 'autoexplicacao',
    detail: () => 'Junte as fontes e os materiais da disciplina e escreva um esboço com suas palavras: as partes, a ordem e a ideia principal de cada uma.',
    prompt: (t) => `Estou começando a pesquisa do trabalho ${t}. Me faça perguntas que me ajudem a montar um esboço com as minhas palavras.`,
  },
  {
    label: 'Produzir a primeira versão',
    technique: 'blocos_com_pausa',
    detail: (block) => `Faça a primeira versão completa em blocos de ${block} minutos, sem parar para corrigir: primeiro completo, depois bom.`,
    prompt: (t) => `Estou fazendo a primeira versão do trabalho ${t}. Quando eu travar, me dê pistas do caminho, sem escrever por mim.`,
  },
  {
    label: 'Revisar com os critérios e entregar',
    technique: 'autoavaliacao',
    detail: () => 'Confira item por item contra o enunciado e os critérios de avaliação, corrija o que faltar e entregue até o prazo interno.',
    prompt: (t) => `Vou revisar o trabalho ${t} antes de entregar. Me ajude a montar uma lista de conferência a partir do enunciado e dos critérios.`,
  },
];

/** Folga entre o prazo interno e o real: maior para prazos longos, mais a folga do perfil (quem deixa para a última hora). */
export function assignmentBuffer(daysLeft: number, profileBuffer: number): number {
  return (daysLeft >= 7 ? 2 : daysLeft >= 3 ? 1 : 0) + (daysLeft >= 4 ? profileBuffer : 0);
}

function addAssignmentStages(b: Builder, sub: SituationSubject, a: SituationAssignment, profile: StudyProfile, capacity: number): void {
  const daysLeft = diffDays(b.today, a.dueDate);
  const internal = addDays(a.dueDate, -Math.min(daysLeft, assignmentBuffer(daysLeft, profile.bufferDays)));
  const windowStart = maxDate(b.today, addDays(internal, -STAGE_WINDOW));
  const allowed = new Set(profile.days);
  let workDays: string[] = [];
  for (let d = windowStart; d <= internal; d = addDays(d, 1)) if (allowed.has(weekdayOf(d))) workDays.push(d);
  if (!workDays.length) workDays = [internal];

  const n = workDays.length;
  const blocks = a.share >= 30 ? [1, 2, 3, 2] : [1, 1, 2, 1];
  const stageDay =
    n >= STAGES.length
      ? spreadStages(b, workDays, blocks.map((x) => x * profile.blockMinutes), capacity, profile.blockMinutes)
      : STAGES.map((_, k) => workDays[Math.floor((k * n) / STAGES.length)]!);
  const reason =
    `Prazo ${dayMonth(a.dueDate)} (${dueLabel(a.dueDate, b.today)}); prazo interno ${dayMonth(internal)}` +
    (a.share > 0 ? `; vale ${fmtShare(a.share)} da média.` : '.');

  // Etapas no mesmo dia viram uma tarefa só.
  const groups = new Map<string, number[]>();
  stageDay.forEach((d, k) => groups.set(d, [...(groups.get(d) ?? []), k]));
  for (const [date, ks] of groups) {
    if (date > b.end) continue;
    const first = STAGES[ks[0]!]!;
    const label = ks.map((k) => STAGES[k]!.label).join(' + ');
    const internalNote = ks.includes(STAGES.length - 1) && internal !== a.dueDate ? ` Prazo interno: ${dayMonth(internal)}.` : '';
    push(b, {
      ...base(sub),
      id: `trabalho-a${a.id}-${date}`,
      date,
      kind: 'trabalho',
      technique: first.technique,
      minutes: ks.reduce((m, k) => m + blocks[k]! * profile.blockMinutes, 0),
      title: `${label} — ${a.title}`,
      detail: ks.map((k) => STAGES[k]!.detail(profile.blockMinutes)).join(' ') + internalNote,
      reason,
      assignmentId: a.id,
      topicId: null,
      tutorPrompt: first.prompt(quote(a.title)),
    });
  }
}

/**
 * Um dia por etapa, em ordem. Cada etapa parte da posição ideal (espalhadas até o prazo interno) e pode ir para outro
 * dia se o ideal já estiver cheio: o custo é o tempo que passaria da capacidade do dia, mais meio bloco por dia de
 * distância do ideal (desempate). Assim os trabalhos de uma semana cheia se distribuem em vez de se acumular.
 */
function spreadStages(b: Builder, workDays: string[], stageMinutes: number[], capacity: number, block: number): string[] {
  const n = workDays.length;
  const last = STAGES.length - 1;
  const load = (d: string) => (b.items.get(d) ?? []).reduce((m, i) => m + i.minutes, 0);
  const out: string[] = [];
  let min = 0;
  for (let k = 0; k <= last; k++) {
    const ideal = Math.round((k * (n - 1)) / last);
    const max = n - 1 - (last - k);
    let best = Math.max(min, Math.min(ideal, max));
    let bestCost = Number.POSITIVE_INFINITY;
    for (let i = min; i <= max; i++) {
      const over = Math.max(0, load(workDays[i]!) + stageMinutes[k]! - capacity);
      const cost = over + (Math.abs(i - ideal) * block) / 2;
      if (cost < bestCost) {
        best = i;
        bestCost = cost;
      }
    }
    out.push(workDays[best]!);
    min = best + 1;
  }
  return out;
}

function addOverdue(b: Builder, sub: SituationSubject, a: SituationAssignment, block: number): void {
  push(b, {
    ...base(sub),
    id: `trabalho-a${a.id}-${b.today}`,
    date: b.today,
    kind: 'trabalho',
    technique: 'planejamento_reverso',
    minutes: 2 * block,
    title: `Resolver o trabalho atrasado — ${a.title}`,
    detail: 'Pergunte ao professor se ainda aceita a entrega. Se aceitar, faça hoje a versão mais completa que conseguir e entregue. Se já entregou, marque como entregue no app.',
    reason: `O prazo ${dueLabel(a.dueDate, b.today)} (${dayMonth(a.dueDate)}) e o trabalho ainda consta como pendente.`,
    assignmentId: a.id,
    topicId: null,
    tutorPrompt: null,
  });
}

// --- Tópicos e revisões --------------------------------------------------------

function addTopicDeadline(b: Builder, sub: SituationSubject, t: SituationTopic, block: number): void {
  const due = t.dueDate!;
  let date = due === b.today ? b.today : addDays(due, -1);
  for (let d = date; d >= b.today; d = addDays(d, -1)) {
    if (b.available.has(d)) {
      date = d;
      break;
    }
  }
  push(b, {
    ...base(sub),
    id: `estudo-t${t.id}-${date}`,
    date,
    kind: 'estudo',
    technique: 'recuperacao',
    minutes: block,
    title: `Preparar o tópico: ${t.title}`,
    detail: 'Estude o tópico e termine testando-se: feche o material, responda sem consultar e confira o que errou.',
    reason: `O tópico tem prazo ${dueLabel(due, b.today)} (${dayMonth(due)}).`,
    assignmentId: null,
    topicId: t.id,
    tutorPrompt: `Tenho ${quote(t.title)} de ${sub.name} ${dueLabel(due, b.today)}. Me faça perguntas, uma de cada vez, e só corrija depois que eu responder.`,
  });
}

const reviewsOn = (b: Builder, date: string) => b.items.get(date)!.filter((i) => i.kind === 'revisao').length;

/** Dia disponível a partir de `date` com espaço para mais uma revisão; `null` se não couber no plano. */
function reviewDay(b: Builder, date: string): string | null {
  for (let d = nextAvailable(b, date); d; d = nextAvailable(b, addDays(d, 1))) if (reviewsOn(b, d) < MAX_REVIEWS_PER_DAY) return d;
  return null;
}

function addSpacedReviews(b: Builder, sub: SituationSubject, t: SituationTopic, block: number): void {
  for (const offset of REVIEW_OFFSETS) {
    const planned = addDays(t.doneDate!, offset);
    if (planned < b.today || planned > b.end) continue;
    const date = reviewDay(b, planned);
    if (!date || b.items.get(date)!.some((i) => i.id === `revisao-t${t.id}-${date}`)) continue;
    push(b, {
      ...base(sub),
      id: `revisao-t${t.id}-${date}`,
      date,
      kind: 'revisao',
      technique: 'espacamento',
      minutes: Math.max(10, Math.round(block / 2)),
      title: `Revisar sem consultar: ${t.title}`,
      detail: 'Escreva ou diga de memória o que lembra do tópico (ou responda 3 a 5 questões), depois confira no material e anote o que esqueceu.',
      reason: `Revisão espaçada: ${offset} ${offset === 1 ? 'dia' : 'dias'} depois de concluir o tópico.`,
      assignmentId: null,
      topicId: t.id,
      tutorPrompt: `Quero revisar ${quote(t.title)} de ${sub.name}. Me faça 3 perguntas, uma de cada vez, e só corrija depois que eu responder.`,
    });
  }
}

function addLessonReviews(b: Builder, s: StudentSituation, block: number): void {
  const seen = new Set<string>();
  for (const l of s.lessons) {
    const sub = s.subjects.find((x) => x.id === l.subjectId);
    const key = `${l.subjectId}-${l.date}`;
    if (!sub || seen.has(key)) continue;
    seen.add(key);
    const planned = addDays(l.date, 1);
    if (planned < b.today || planned > b.end) continue;
    const date = reviewDay(b, planned);
    if (!date) continue;
    const topic = l.topic?.trim() || null;
    push(b, {
      ...base(sub),
      id: `revisao-l${sub.id}-${l.date}-${date}`,
      date,
      kind: 'revisao',
      technique: 'recuperacao',
      minutes: Math.max(10, Math.round(block / 2)),
      title: topic ? `Revisar a aula: ${topic}` : `Revisar a aula de ${sub.name} (${dayMonth(l.date)})`,
      detail: 'Sem abrir o caderno, escreva os pontos principais da aula em 5 a 10 minutos. Depois confira e complete o que faltou.',
      reason: `Aula de ${dayMonth(l.date)}: lembrar no dia seguinte fixa mais do que reler perto da prova.`,
      assignmentId: null,
      topicId: null,
      tutorPrompt: topic
        ? `Tive aula de ${sub.name} sobre ${quote(topic)}. Me faça perguntas, uma de cada vez, para eu lembrar os pontos principais.`
        : null,
    });
  }
}

// --- Tempo livre ---------------------------------------------------------------

const PRACTICE_DETAIL: Record<PracticeStyle, string> = {
  questoes: 'Resolva questões sem consultar o material; só depois confira e anote o que errou.',
  flashcards: 'Crie ou revise cartões (pergunta na frente, resposta no verso) e responda antes de virar cada um.',
  explicar: 'Explique o conteúdo em voz alta como se ensinasse alguém, sem olhar. Depois confira o que faltou.',
  desenhar: 'Desenhe de memória um esquema do conteúdo. Depois compare com o material e complete com outra cor.',
};

/** Próxima atividade de uma disciplina: estudar o próximo tópico e praticar de memória o que já foi visto, alternando. */
function nextActivity(
  sub: SituationSubject,
  state: { count: number; nextTopic: number },
  ctx: { profile: StudyProfile; date: string; planEnd: string; lessonTopic: string | null },
): Omit<PlanItem, 'minutes'> {
  const { profile, date } = ctx;
  // Tópicos com prazo dentro do plano já têm a véspera marcada (addTopicDeadline).
  const free = (t: SituationTopic) => !t.dueDate || t.dueDate > ctx.planEnd;
  const open = [...sub.topics.filter((t) => t.status === 'estudando' && free(t)), ...sub.topics.filter((t) => t.status === 'pendente' && free(t))];
  const done = sub.topics.filter((t) => t.status === 'concluido');
  const studyTurn = state.count % 2 === 0 || (!done.length && state.nextTopic < open.length);
  state.count += 1;

  const topic = studyTurn ? open[state.nextTopic] : undefined;
  if (topic) {
    state.nextTopic += 1;
    return {
      ...base(sub),
      id: `estudo-t${topic.id}-${date}`,
      date,
      kind: 'estudo',
      technique: 'autoexplicacao',
      title: `Estudar: ${topic.title}`,
      detail:
        'Estude com o material da disciplina. A cada parte, pare e explique com suas palavras o porquê. ' +
        'Se houver exemplo resolvido, estude um e resolva outro parecido sem olhar. Termine escrevendo de memória o que aprendeu.',
      reason: topic.status === 'estudando' ? 'Tópico que você está estudando.' : 'Próximo tópico do plano de ensino.',
      assignmentId: null,
      topicId: topic.id,
      tutorPrompt: `Vou estudar ${quote(topic.title)} de ${sub.name}. Me explique a ideia principal com um exemplo e depois me peça para explicar com as minhas palavras.`,
    };
  }

  const practice = { ...base(sub), id: `pratica-s${sub.id}-${date}`, date, kind: 'pratica' as const, assignmentId: null, topicId: null };
  const style = PRACTICE_DETAIL[profile.practice];
  if (done.length >= 2) {
    const k = state.count % done.length;
    const mix = [done[k]!, done[(k + 1) % done.length]!, ...(done.length >= 3 ? [done[(k + 2) % done.length]!] : [])];
    const names = mix.map((t) => clip(t.title, 50)).join(', ');
    return {
      ...practice,
      technique: 'intercalacao',
      title: `Prática misturada: ${names}`,
      detail: `Misture exercícios desses tópicos, sem saber de antemão de qual é cada um. ${style}`,
      reason: 'Misturar tópicos parecidos treina escolher o método certo, como na prova.',
      tutorPrompt: `Me faça perguntas misturando estes tópicos de ${sub.name}: ${names}. Uma de cada vez, sem dizer de qual tópico é, e só corrija depois que eu responder.`,
    };
  }
  const what = done[0]?.title ?? ctx.lessonTopic ?? sub.materialFolders[0] ?? null;
  return {
    ...practice,
    technique: 'recuperacao',
    title: what ? `Praticar de memória: ${what}` : `Praticar de memória: ${sub.name}`,
    detail: style,
    reason: 'Responder sem consultar fixa mais do que reler.',
    tutorPrompt: `Me faça perguntas sobre ${what ? quote(what) : 'o conteúdo recente'} de ${sub.name}, uma de cada vez, e só corrija depois que eu responder.`,
  };
}

function fill(b: Builder, s: StudentSituation, priorities: SubjectPriority[], profile: StudyProfile, capacity: number): void {
  const block = profile.blockMinutes;
  const available = b.dates.filter((d) => b.available.has(d));
  if (!available.length || !priorities.length) return;

  const weekCapacity = capacity * available.length;
  const target = new Map(priorities.map((p) => [p.subjectId, (p.share / 100) * weekCapacity]));
  const used = new Map(priorities.map((p) => [p.subjectId, 0]));
  for (const list of b.items.values()) for (const i of list) used.set(i.subjectId, (used.get(i.subjectId) ?? 0) + i.minutes);
  const subjects = new Map(s.subjects.map((x) => [x.id, x]));
  const state = new Map(priorities.map((p) => [p.subjectId, { count: 0, nextTopic: 0 }]));

  for (const date of available) {
    const taken = b.items.get(date)!.reduce((n, i) => n + i.minutes, 0);
    let free = Math.floor((capacity - taken) / block);
    let last: number | null = null;
    while (free-- > 0) {
      const ranked = [...priorities].sort(
        (x, y) => target.get(y.subjectId)! - used.get(y.subjectId)! - (target.get(x.subjectId)! - used.get(x.subjectId)!) || y.score - x.score,
      );
      const pick = ranked.find((p) => p.subjectId !== last) ?? ranked[0]!;
      const sub = subjects.get(pick.subjectId)!;
      const lessonTopic = s.lessons.filter((l) => l.subjectId === sub.id && l.date < date && l.topic?.trim()).at(-1)?.topic?.trim() ?? null;
      push(b, { ...nextActivity(sub, state.get(sub.id)!, { profile, date, planEnd: b.end, lessonTopic }), minutes: block });
      used.set(sub.id, used.get(sub.id)! + block);
      last = sub.id;
    }
  }
}

const maxDate = (a: string, b: string) => (a > b ? a : b);
