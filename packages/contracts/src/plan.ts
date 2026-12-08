import { z } from 'zod';
import { dateOnly, isoDateTime } from './common';

/**
 * Diagnóstico de estudo e Plano de estudos.
 *
 * O diagnóstico NÃO mede "estilo de aprendizagem" (visual/auditivo/cinestésico): adaptar o ensino ao estilo não tem
 * evidência (Pashler et al., 2008). Ele mede o que muda o plano: tempo disponível, duração do foco, hábitos atuais,
 * quando o aluno começa a estudar e os trabalhos, como ele confere se aprendeu, ansiedade e distrações. A preferência
 * de formato só escolhe a FORMA de praticar; a técnica de base é sempre uma das comprovadas (ver `TECHNIQUES`).
 * A pesquisa completa, com as fontes, está em docs/pesquisa/tecnicas-de-estudo.md.
 */

// ---------------------------------------------------------------------------
// Diagnóstico (respostas)
// ---------------------------------------------------------------------------

export const studyPeriodSchema = z.enum(['manha', 'tarde', 'noite']);
export type StudyPeriod = z.infer<typeof studyPeriodSchema>;

export const focusSpanSchema = z.enum(['curto', 'medio', 'longo', 'muito_longo']);
export type FocusSpan = z.infer<typeof focusSpanSchema>;

export const currentStrategySchema = z.enum([
  'reler',
  'grifar',
  'resumos',
  'mapas',
  'exercicios',
  'flashcards',
  'explicar',
  'videoaulas',
]);
export type CurrentStrategy = z.infer<typeof currentStrategySchema>;

export const examPrepSchema = z.enum(['vespera', 'poucos_dias', 'uma_semana', 'continuo']);
export const assignmentStartSchema = z.enum(['perto_do_prazo', 'metade', 'logo']);
export const selfCheckSchema = z.enum(['familiar', 'entendo', 'sem_consultar']);
export const anxietySchema = z.enum(['tranquilo', 'nervoso', 'muito_ansioso']);
export const distractionSchema = z.enum(['celular', 'cansaco', 'por_onde_comecar', 'falta_de_tempo', 'nada']);
export const practiceStyleSchema = z.enum(['questoes', 'flashcards', 'explicar', 'desenhar']);
export type PracticeStyle = z.infer<typeof practiceStyleSchema>;
export const studyGoalSchema = z.enum(['passar', 'subir_media', 'aprender', 'organizar']);

/** Horas por semana que o aluno consegue estudar fora da aula. */
export const WEEKLY_HOURS_OPTIONS = [3, 5, 8, 12, 16] as const;

/** Respostas do diagnóstico (13 perguntas). Dias: 0 = domingo … 6 = sábado. */
export const studyAnswersSchema = z.object({
  weeklyHours: z.number().int().min(1, 'Informe as horas por semana.').max(60, 'No máximo 60 horas por semana.'),
  days: z
    .array(z.number().int().min(0).max(6))
    .min(1, 'Escolha pelo menos um dia.')
    .max(7)
    .transform((d) => [...new Set(d)].sort((a, b) => a - b)),
  period: studyPeriodSchema,
  focus: focusSpanSchema,
  strategies: z.array(currentStrategySchema).max(8).transform((s) => [...new Set(s)]),
  examPrep: examPrepSchema,
  assignmentStart: assignmentStartSchema,
  selfCheck: selfCheckSchema,
  /** Disciplinas que o aluno acha difíceis (ids); as que não forem dele são ignoradas. */
  hardSubjects: z.array(z.number().int()).max(30).default([]),
  anxiety: anxietySchema,
  distraction: distractionSchema,
  practice: practiceStyleSchema,
  goal: studyGoalSchema,
});
export type StudyAnswers = z.infer<typeof studyAnswersSchema>;
export type StudyAnswersInput = z.input<typeof studyAnswersSchema>;

// ---------------------------------------------------------------------------
// Técnicas (catálogo com as fontes; o plano cita sempre uma delas)
// ---------------------------------------------------------------------------

export const techniqueIdSchema = z.enum([
  'recuperacao',
  'espacamento',
  'intercalacao',
  'autoexplicacao',
  'exemplos_resolvidos',
  'planejamento_reverso',
  'autoavaliacao',
  'blocos_com_pausa',
]);
export type TechniqueId = z.infer<typeof techniqueIdSchema>;

export interface Technique {
  id: TechniqueId;
  name: string;
  /** O que é, em uma frase. */
  summary: string;
  /** Como fazer na prática. */
  howTo: string;
  /** Força da evidência: `alta` (várias meta-análises), `moderada` (meta-análise com ressalvas), `inicial` (poucos estudos). */
  evidence: 'alta' | 'moderada' | 'inicial';
  /** Fontes curtas (autor, ano); a referência completa está em docs/pesquisa. */
  sources: string[];
}

export const TECHNIQUES: Record<TechniqueId, Technique> = {
  recuperacao: {
    id: 'recuperacao',
    name: 'Prática de recuperação',
    summary: 'Puxar a matéria da memória (responder, escrever o que lembra) ensina mais do que reler.',
    howTo: 'Feche o material, responda perguntas ou escreva tudo o que lembra e só depois confira e corrija.',
    evidence: 'alta',
    sources: ['Roediger & Karpicke (2006)', 'Dunlosky et al. (2013)', 'Yang et al. (2021)', 'Agarwal, Nunes & Blunt (2021)', 'Yang et al. (2023)'],
  },
  espacamento: {
    id: 'espacamento',
    name: 'Revisão espaçada',
    summary: 'Revisar em dias diferentes fixa mais do que estudar tudo de uma vez, com o mesmo tempo total.',
    howTo: 'Revise em dias separados (o plano usa 1, 3, 7 e 14 dias depois). Cada revisão é curta e feita testando-se, não relendo. Espaçar é o que importa; o formato exato dos intervalos pesa pouco.',
    evidence: 'alta',
    sources: ['Cepeda et al. (2008)', 'Dunlosky et al. (2013)', 'Latimier, Peyre & Ramus (2021)', 'Carpenter, Pan & Butler (2022)'],
  },
  intercalacao: {
    id: 'intercalacao',
    name: 'Prática intercalada',
    summary: 'Misturar exercícios de tópicos parecidos ajuda a escolher o método certo na prova.',
    howTo: 'Resolva exercícios de 2 ou 3 tópicos da disciplina misturados, sem saber de antemão de qual tópico é cada um.',
    evidence: 'moderada',
    sources: ['Brunmair & Richter (2019)', 'Samani & Pan (2021)', 'Dunlosky et al. (2013)'],
  },
  autoexplicacao: {
    id: 'autoexplicacao',
    name: 'Autoexplicação e elaboração',
    summary: 'Explicar com as próprias palavras por que algo funciona liga o novo ao que você já sabe.',
    howTo: 'Ao estudar um conteúdo novo, pare a cada parte e explique em voz alta ou por escrito o porquê de cada passo.',
    evidence: 'moderada',
    sources: ['Bisra et al. (2018)', 'Dunlosky et al. (2013)', 'Fiorella & Mayer (2016)'],
  },
  exemplos_resolvidos: {
    id: 'exemplos_resolvidos',
    name: 'Exemplos resolvidos, depois sozinho',
    summary: 'No começo de um conteúdo, estudar um exemplo resolvido antes de tentar sozinho poupa esforço inútil.',
    howTo: 'Estude um exemplo resolvido passo a passo e, logo depois, resolva um problema parecido sem olhar.',
    evidence: 'moderada',
    sources: ['Barbieri et al. (2023)'],
  },
  planejamento_reverso: {
    id: 'planejamento_reverso',
    name: 'Planejamento de trás para frente',
    summary: 'Subestimamos o tempo das tarefas; dividir o trabalho em etapas com um prazo interno antes do real evita a correria.',
    howTo: 'Parta da data de entrega, reserve folga, divida em etapas e decida quando e onde fará a primeira ("se for terça 19h, então…").',
    evidence: 'alta',
    sources: ['Buehler, Griffin & Ross (1994)', 'Gollwitzer & Sheeran (2006)'],
  },
  autoavaliacao: {
    id: 'autoavaliacao',
    name: 'Autoavaliação com critérios',
    summary: 'Revisar o próprio trabalho contra os critérios de avaliação melhora a nota e o aprendizado.',
    howTo: 'Antes de entregar, confira item por item o enunciado e os critérios (rubrica) e corrija o que faltar.',
    evidence: 'moderada',
    sources: ['Panadero, Jonsson & Botella (2017)', 'Wisniewski, Zierer & Hattie (2020)'],
  },
  blocos_com_pausa: {
    id: 'blocos_com_pausa',
    name: 'Blocos de foco com pausas',
    summary: 'Pausas combinadas antes de começar deixam menos cansado e mais concentrado do que parar só quando der vontade.',
    howTo: 'Estude o bloco inteiro sem interrupções (notificações desligadas) e faça a pausa combinada antes do próximo.',
    evidence: 'inicial',
    sources: ['Biwer et al. (2023)'],
  },
};

// ---------------------------------------------------------------------------
// Perfil (derivado das respostas)
// ---------------------------------------------------------------------------

export const profileInsightSchema = z.object({
  id: z.string(),
  title: z.string(),
  text: z.string(),
  technique: techniqueIdSchema,
});
export type ProfileInsight = z.infer<typeof profileInsightSchema>;

export const studyProfileSchema = z.object({
  /** Resumo do "modelo de estudo" do aluno, em uma linha. */
  headline: z.string(),
  weeklyMinutes: z.number().int(),
  days: z.array(z.number().int()),
  period: studyPeriodSchema,
  /** Duração de um bloco de foco e da pausa entre blocos (minutos). */
  blockMinutes: z.number().int(),
  breakMinutes: z.number().int(),
  practice: practiceStyleSchema,
  /** Folga extra (dias) antes do prazo real dos trabalhos. */
  bufferDays: z.number().int(),
  hardSubjects: z.array(z.number().int()),
  goal: studyGoalSchema,
  /** Pontos de atenção, do mais importante para o menos. */
  insights: z.array(profileInsightSchema),
});
export type StudyProfile = z.infer<typeof studyProfileSchema>;

export const studyProfileResponseSchema = z.object({
  answers: studyAnswersSchema.nullable(),
  profile: studyProfileSchema.nullable(),
  updatedAt: isoDateTime.nullable(),
});
export type StudyProfileResponse = z.infer<typeof studyProfileResponseSchema>;

// ---------------------------------------------------------------------------
// Plano
// ---------------------------------------------------------------------------

export const planItemKindSchema = z.enum(['trabalho', 'revisao', 'estudo', 'pratica']);
export type PlanItemKind = z.infer<typeof planItemKindSchema>;

export const planItemSchema = z.object({
  /** Estável para o mesmo dia e a mesma tarefa (serve de chave na tela). */
  id: z.string(),
  date: dateOnly,
  subjectId: z.number().int(),
  subjectName: z.string(),
  subjectColor: z.string(),
  kind: planItemKindSchema,
  technique: techniqueIdSchema,
  minutes: z.number().int(),
  /** Vira a descrição da meta do dia (até 200 caracteres). */
  title: z.string(),
  /** O que fazer, passo a passo curto. */
  detail: z.string(),
  /** Por que esta tarefa está aqui (regra do plano). */
  reason: z.string(),
  assignmentId: z.number().int().nullable(),
  topicId: z.number().int().nullable(),
  /** Pedido pronto para abrir o Tutor IA nesta tarefa; `null` quando não faz sentido. */
  tutorPrompt: z.string().nullable(),
});
export type PlanItem = z.infer<typeof planItemSchema>;

export const planDaySchema = z.object({
  date: dateOnly,
  /** Dia marcado como disponível no diagnóstico. */
  available: z.boolean(),
  /** Tempo de estudo deste dia (blocos inteiros). A soma da semana não passa das horas informadas. */
  capacityMinutes: z.number().int(),
  minutes: z.number().int(),
  items: z.array(planItemSchema),
});
export type PlanDay = z.infer<typeof planDaySchema>;

export const subjectPrioritySchema = z.object({
  subjectId: z.number().int(),
  name: z.string(),
  color: z.string(),
  /** Pontuação relativa (maior = mais atenção nesta semana). */
  score: z.number(),
  /** Parte do tempo livre da semana destinada à disciplina (0–100). */
  share: z.number(),
  reasons: z.array(z.string()),
});
export type SubjectPriority = z.infer<typeof subjectPrioritySchema>;

export const studyPlanSchema = z.object({
  today: dateOnly,
  /** `false` = plano com valores padrão (o aluno ainda não fez o diagnóstico). */
  personalized: z.boolean(),
  weeklyMinutes: z.number().int(),
  blockMinutes: z.number().int(),
  breakMinutes: z.number().int(),
  /** Maior tempo de estudo de um dia (blocos inteiros); o de cada dia está em `days[].capacityMinutes`. */
  capacityMinutes: z.number().int(),
  priorities: z.array(subjectPrioritySchema),
  days: z.array(planDaySchema),
});
export type StudyPlan = z.infer<typeof studyPlanSchema>;

export const PLAN_HORIZON_DAYS = 7;

// ---------------------------------------------------------------------------
// Ajustes do plano (o aluno declara; a IA só pode PROPOR um destes)
// ---------------------------------------------------------------------------

/** Uma prova pode ser informada com até 60 dias de antecedência. */
export const EXAM_MAX_DAYS_AHEAD = 60;
/** "Essa semana", "até sexta": ajustes temporários duram no máximo 14 dias. */
export const ADJUSTMENT_MAX_DAYS = 14;

/**
 * Ajuste do plano: um fato ou uma preferência que o aluno declarou e que o motor sabe aplicar. A lista é FECHADA:
 * não existe ajuste que mude nota, peso ou prazo de trabalho (esses vêm do LEX). Ids (disciplina, trabalho) são
 * conferidos contra a Situação do aluno pelo motor (`checkAdjustment`) antes de valer.
 */
export const planAdjustmentSchema = z.discriminatedUnion('kind', [
  /** "Tenho prova de Redes na sexta": sessões de recuperação espaçadas antes da prova e mais prioridade. */
  z.object({
    kind: z.literal('prova'),
    subjectId: z.number().int(),
    date: dateOnly,
    title: z.string().trim().min(1, 'Dê um nome à prova.').max(80),
  }),
  /** "Essa semana trabalho e só tenho 3 horas": tempo por semana nas datas de `from` a `until`. */
  z.object({
    kind: z.literal('tempo'),
    weeklyMinutes: z.number().int().min(0).max(60 * 60),
    from: dateOnly,
    until: dateOnly,
  }),
  /** "Já terminei o trabalho de BD": o plano para de marcar etapas dele (a situação no LEX não muda). */
  z.object({ kind: z.literal('trabalho_pronto'), assignmentId: z.number().int() }),
  /** "Quero focar em IA": mais prioridade para a disciplina até `until`. */
  z.object({ kind: z.literal('foco'), subjectId: z.number().int(), until: dateOnly }),
]);
export type PlanAdjustment = z.infer<typeof planAdjustmentSchema>;
export type PlanAdjustmentKind = PlanAdjustment['kind'];

/** No máximo 20 ajustes valendo ao mesmo tempo por aluno. */
export const MAX_ACTIVE_ADJUSTMENTS = 20;
/** Um trabalho marcado como pronto deixa de valer 7 dias depois do prazo (a mesma janela dos trabalhos atrasados no plano). */
export const READY_ASSIGNMENT_GRACE_DAYS = 7;

/** Um ajuste guardado: o texto de `label` é montado pelo servidor a partir dos dados do aluno (nunca vem de fora). */
export const planAdjustmentItemSchema = z.object({
  id: z.number().int(),
  adjustment: planAdjustmentSchema,
  /** Ex.: "Prova: Prova 1 (Redes), sexta 30/10" ou "Prova de Banco de Dados, sexta 11/12" (o título já diz "prova" e a disciplina). */
  label: z.string(),
  /** Último dia em que o ajuste vale. */
  endsOn: dateOnly,
  source: z.enum(['aluno', 'tutor']),
});
export type PlanAdjustmentItem = z.infer<typeof planAdjustmentItemSchema>;

export const planAdjustmentListSchema = z.object({ items: z.array(planAdjustmentItemSchema) });
export type PlanAdjustmentList = z.infer<typeof planAdjustmentListSchema>;

/** Levar as tarefas de um dia do plano para as Metas do dia. */
export const applyPlanDayInputSchema = z.object({
  /** Data local do aluno (início do plano). */
  today: dateOnly,
  /** Dia do plano a levar (de `today` a `today + 6`). */
  date: dateOnly,
});
export type ApplyPlanDayInput = z.infer<typeof applyPlanDayInputSchema>;

export const applyPlanDayResultSchema = z.object({
  created: z.number().int(),
  /** Tarefas que já estavam nas metas daquele dia (mesma disciplina e descrição). */
  skipped: z.number().int(),
});
export type ApplyPlanDayResult = z.infer<typeof applyPlanDayResultSchema>;
