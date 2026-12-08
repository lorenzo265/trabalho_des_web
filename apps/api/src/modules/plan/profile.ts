import type { FocusSpan, PracticeStyle, ProfileInsight, StudyAnswers, StudyPeriod, StudyProfile } from '@edumind/contracts';

/**
 * Diagnóstico → perfil de estudo (puro). O perfil é derivado a cada leitura a partir das respostas guardadas.
 * Cada ponto de atenção aponta a técnica com evidência que o plano usa para tratá-lo (catálogo `TECHNIQUES`).
 */

const FOCUS: Record<FocusSpan, { block: number; pause: number }> = {
  curto: { block: 20, pause: 5 },
  medio: { block: 25, pause: 5 },
  longo: { block: 45, pause: 10 },
  muito_longo: { block: 50, pause: 10 },
};

export const PRACTICE_LABEL: Record<PracticeStyle, string> = {
  questoes: 'prática com questões',
  flashcards: 'cartões de memória',
  explicar: 'explicar em voz alta',
  desenhar: 'esquemas feitos de memória',
};

const PERIOD_LABEL: Record<StudyPeriod, string> = { manha: 'de manhã', tarde: 'à tarde', noite: 'à noite' };

const PASSIVE = new Set(['reler', 'grifar', 'resumos', 'videoaulas']);
const ACTIVE = new Set(['exercicios', 'flashcards', 'explicar']);
const MAX_INSIGHTS = 4;

export function deriveProfile(a: StudyAnswers): StudyProfile {
  const { block, pause } = FOCUS[a.focus];
  const insights: ProfileInsight[] = [];
  const add = (i: ProfileInsight) => insights.push(i);

  if (a.examPrep === 'vespera' || a.examPrep === 'poucos_dias') {
    add({
      id: 'concentrado',
      title: 'Estudo concentrado perto da prova',
      text: 'Você costuma estudar perto da prova. O plano espalha revisões curtas em dias diferentes: o mesmo tempo, dividido, fixa muito mais.',
      technique: 'espacamento',
    });
  }
  const passive = a.strategies.some((s) => PASSIVE.has(s));
  const active = a.strategies.some((s) => ACTIVE.has(s));
  if (passive && !active) {
    add({
      id: 'passivo',
      title: 'Troque parte da releitura por teste',
      text: 'Reler, grifar e assistir de novo dão sensação de domínio, mas rendem pouco. O plano troca parte desse tempo por perguntas respondidas sem consulta.',
      technique: 'recuperacao',
    });
  }
  if (a.selfCheck === 'familiar') {
    add({
      id: 'familiaridade',
      title: 'Parecer familiar não é saber',
      text: 'Reconhecer o conteúdo ao reler engana. O teste é responder ou explicar sem olhar: se conseguir, aprendeu.',
      technique: 'recuperacao',
    });
  }
  if (a.assignmentStart === 'perto_do_prazo') {
    add({
      id: 'ultima_hora',
      title: 'Trabalhos na última hora',
      text: 'O plano divide cada trabalho em etapas, com um prazo interno antes da entrega, e já marca a primeira etapa para os próximos dias.',
      technique: 'planejamento_reverso',
    });
  }
  if (a.anxiety === 'muito_ansioso') {
    add({
      id: 'ansiedade',
      title: 'Ansiedade em prova',
      text: 'Treinar respondendo como na prova (sem consulta e com tempo) reduz o "branco": você chega à prova já tendo feito várias versões dela.',
      technique: 'recuperacao',
    });
  }
  const distraction: Record<StudyAnswers['distraction'], ProfileInsight | null> = {
    celular: {
      id: 'celular',
      title: 'Celular só na pausa',
      text: `O que atrapalha é parar para usar o celular. Nos blocos de ${block} minutos, desligue as notificações e deixe para olhar na pausa de ${pause} minutos.`,
      technique: 'blocos_com_pausa',
    },
    por_onde_comecar: {
      id: 'comecar',
      title: 'Saber por onde começar',
      text: 'Cada dia do plano já diz a primeira tarefa. Combine consigo: "quando eu sentar para estudar, começo pela primeira tarefa do plano".',
      technique: 'planejamento_reverso',
    },
    cansaco: {
      id: 'cansaco',
      title: 'Cansaço',
      text: `Blocos de ${block} minutos com pausa de verdade, de preferência ${PERIOD_LABEL[a.period]}, quando você diz render mais.`,
      technique: 'blocos_com_pausa',
    },
    falta_de_tempo: {
      id: 'tempo',
      title: 'Pouco tempo',
      text: 'Com pouco tempo, o plano dá prioridade ao que mais pesa na nota e usa revisões curtas, que rendem mais por minuto do que reler.',
      technique: 'espacamento',
    },
    nada: null,
  };
  const d = distraction[a.distraction];
  if (d) add(d);
  if (a.selfCheck === 'entendo' && insights.length < MAX_INSIGHTS) {
    add({
      id: 'entender',
      title: 'Entender é só o primeiro passo',
      text: 'Depois de entender a explicação, feche o material e refaça sozinho. É nessa tentativa que a memória se forma.',
      technique: 'recuperacao',
    });
  }

  return {
    headline: `Blocos de ${block} min com ${pause} de pausa · ${PRACTICE_LABEL[a.practice]} · revisões espaçadas (1, 3, 7 e 14 dias)`,
    weeklyMinutes: a.weeklyHours * 60,
    days: a.days,
    period: a.period,
    blockMinutes: block,
    breakMinutes: pause,
    practice: a.practice,
    bufferDays: a.assignmentStart === 'perto_do_prazo' ? 1 : 0,
    hardSubjects: a.hardSubjects,
    goal: a.goal,
    insights: insights.slice(0, MAX_INSIGHTS),
  };
}

/** Perfil usado enquanto o aluno não faz o diagnóstico (segunda a sábado, blocos de 25 min, questões). */
export function defaultProfile(weeklyMinutes: number): StudyProfile {
  return {
    headline: 'Plano padrão: faça o diagnóstico para personalizar',
    weeklyMinutes,
    days: [1, 2, 3, 4, 5, 6],
    period: 'noite',
    blockMinutes: 25,
    breakMinutes: 5,
    practice: 'questoes',
    bufferDays: 0,
    hardSubjects: [],
    goal: 'organizar',
    insights: [],
  };
}
