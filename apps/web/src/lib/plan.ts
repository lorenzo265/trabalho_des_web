import type { PlanItem, PlanItemKind, StudyAnswersInput } from '@edumind/contracts';
import { diffDays, formatDayMonth, weekdayShort } from './dates';

/**
 * Textos do diagnóstico de estudo e ajudantes da tela do plano. As perguntas medem o que muda o plano (tempo, foco,
 * hábitos, prazos, ansiedade, distrações). Não há pergunta de "estilo de aprendizagem": isso não tem evidência.
 */

export const KIND_LABEL: Record<PlanItemKind, string> = {
  trabalho: 'Trabalho',
  revisao: 'Revisão',
  estudo: 'Estudo',
  pratica: 'Prática',
};

export const KIND_BADGE: Record<PlanItemKind, string> = {
  trabalho: 'badge-warning',
  revisao: 'badge-success',
  estudo: 'badge-info',
  pratica: 'badge',
};

export const WEEKDAY_OPTIONS = [
  { value: 1, label: 'Seg' },
  { value: 2, label: 'Ter' },
  { value: 3, label: 'Qua' },
  { value: 4, label: 'Qui' },
  { value: 5, label: 'Sex' },
  { value: 6, label: 'Sáb' },
  { value: 0, label: 'Dom' },
];

export type AnswerKey = keyof StudyAnswersInput;
export type Draft = Partial<StudyAnswersInput>;

export interface Option {
  value: string | number;
  label: string;
}

export interface Question {
  key: AnswerKey;
  title: string;
  hint?: string;
  multi?: boolean;
  /** Opções curtas lado a lado (dias da semana). */
  compact?: boolean;
  /** Pode ficar sem resposta. */
  optional?: boolean;
  options: Option[];
}

export interface Step {
  title: string;
  questions: Question[];
}

export const STEPS: Step[] = [
  {
    title: 'Sua rotina',
    questions: [
      {
        key: 'weeklyHours',
        title: 'Quantas horas por semana você consegue estudar fora da aula?',
        hint: 'Seja realista: um plano que cabe na sua semana funciona melhor do que um ideal.',
        options: [
          { value: 3, label: 'Até 3 horas' },
          { value: 5, label: 'Cerca de 5 horas' },
          { value: 8, label: 'Cerca de 8 horas' },
          { value: 12, label: 'Cerca de 12 horas' },
          { value: 16, label: '16 horas ou mais' },
        ],
      },
      { key: 'days', title: 'Em quais dias você consegue estudar?', multi: true, compact: true, options: WEEKDAY_OPTIONS },
      {
        key: 'period',
        title: 'Em que período você rende mais?',
        options: [
          { value: 'manha', label: 'Manhã' },
          { value: 'tarde', label: 'Tarde' },
          { value: 'noite', label: 'Noite' },
        ],
      },
      {
        key: 'focus',
        title: 'Quanto tempo você consegue estudar concentrado sem pausa?',
        options: [
          { value: 'curto', label: 'Até 20 minutos' },
          { value: 'medio', label: 'Uns 25 a 30 minutos' },
          { value: 'longo', label: 'Uns 45 minutos' },
          { value: 'muito_longo', label: '50 minutos ou mais' },
        ],
      },
    ],
  },
  {
    title: 'Como você estuda hoje',
    questions: [
      {
        key: 'strategies',
        title: 'O que você mais faz quando estuda?',
        hint: 'Marque quantas quiser.',
        multi: true,
        optional: true,
        options: [
          { value: 'reler', label: 'Releio o caderno ou o livro' },
          { value: 'grifar', label: 'Grifo ou sublinho' },
          { value: 'resumos', label: 'Faço resumos' },
          { value: 'mapas', label: 'Faço mapas mentais ou esquemas' },
          { value: 'exercicios', label: 'Resolvo exercícios ou provas antigas' },
          { value: 'flashcards', label: 'Uso cartões de pergunta e resposta' },
          { value: 'explicar', label: 'Explico a matéria em voz alta ou para alguém' },
          { value: 'videoaulas', label: 'Assisto videoaulas' },
        ],
      },
      {
        key: 'examPrep',
        title: 'Quando você começa a estudar para uma prova?',
        options: [
          { value: 'vespera', label: 'Na véspera' },
          { value: 'poucos_dias', label: '2 ou 3 dias antes' },
          { value: 'uma_semana', label: 'Uma semana antes' },
          { value: 'continuo', label: 'Ao longo do semestre' },
        ],
      },
      {
        key: 'selfCheck',
        title: 'Como você sabe que aprendeu um conteúdo?',
        options: [
          { value: 'familiar', label: 'Quando, ao reler, tudo parece familiar' },
          { value: 'entendo', label: 'Quando entendo a explicação' },
          { value: 'sem_consultar', label: 'Quando consigo responder ou explicar sem consultar' },
        ],
      },
    ],
  },
  {
    title: 'Trabalhos e provas',
    questions: [
      {
        key: 'assignmentStart',
        title: 'Quando você costuma começar os trabalhos?',
        options: [
          { value: 'perto_do_prazo', label: 'Perto do prazo' },
          { value: 'metade', label: 'Mais ou menos na metade do tempo' },
          { value: 'logo', label: 'Logo que são passados' },
        ],
      },
      {
        key: 'anxiety',
        title: 'Como você costuma ficar nas provas?',
        options: [
          { value: 'tranquilo', label: 'Tranquilo' },
          { value: 'nervoso', label: 'Um pouco nervoso' },
          { value: 'muito_ansioso', label: 'Muito ansioso, às vezes dá branco' },
        ],
      },
      {
        key: 'distraction',
        title: 'O que mais atrapalha seus estudos?',
        options: [
          { value: 'celular', label: 'Celular e redes sociais' },
          { value: 'cansaco', label: 'Cansaço' },
          { value: 'por_onde_comecar', label: 'Não saber por onde começar' },
          { value: 'falta_de_tempo', label: 'Falta de tempo' },
          { value: 'nada', label: 'Nada em especial' },
        ],
      },
    ],
  },
  {
    title: 'Matérias e objetivo',
    questions: [
      {
        key: 'hardSubjects',
        title: 'Quais disciplinas você acha mais difíceis?',
        hint: 'Elas ganham mais tempo no plano. Pode deixar em branco.',
        multi: true,
        optional: true,
        options: [], // preenchidas com as disciplinas do aluno
      },
      {
        key: 'practice',
        title: 'De que jeito você prefere praticar?',
        hint: 'Todas são formas de se testar, que é o que mais fixa a matéria. Escolha a que você mais vai fazer.',
        options: [
          { value: 'questoes', label: 'Resolvendo questões' },
          { value: 'flashcards', label: 'Com cartões de pergunta e resposta' },
          { value: 'explicar', label: 'Explicando em voz alta' },
          { value: 'desenhar', label: 'Desenhando esquemas de memória' },
        ],
      },
      {
        key: 'goal',
        title: 'Qual é o seu principal objetivo neste semestre?',
        options: [
          { value: 'passar', label: 'Passar em todas as disciplinas' },
          { value: 'subir_media', label: 'Subir a minha média' },
          { value: 'aprender', label: 'Aprender de verdade' },
          { value: 'organizar', label: 'Me organizar melhor' },
        ],
      },
    ],
  },
];

/** A etapa está completa: toda pergunta obrigatória respondida (listas com pelo menos um item). */
export function stepComplete(step: Step, draft: Draft): boolean {
  return step.questions.every((q) => {
    if (q.optional) return true;
    const v = draft[q.key];
    return Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null;
  });
}

/** "Hoje", "Amanhã" ou "Seg 26/10". */
export function planDayLabel(date: string, today: string): string {
  const n = diffDays(today, date);
  if (n === 0) return 'Hoje';
  if (n === 1) return 'Amanhã';
  return `${weekdayShort(date)} ${formatDayMonth(date)}`;
}

/** Abre o Tutor IA na disciplina da tarefa, com o pedido já escrito (o aluno revisa e envia). */
export function tutorLink(item: Pick<PlanItem, 'subjectId' | 'tutorPrompt'>): string | null {
  if (!item.tutorPrompt) return null;
  return `/tutor?subject=${item.subjectId}&q=${encodeURIComponent(item.tutorPrompt)}`;
}
