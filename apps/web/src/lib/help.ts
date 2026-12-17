import { AI_DATA_FIELDS, type AiDataField } from '@edumind/contracts';

/** Ajuda curta e contextual de cada tela (dica da aula: telas que precisam de help/treinamento). */
export interface HelpContent {
  title: string;
  tips: string[];
}

export const HELP: Record<string, HelpContent> = {
  plan: {
    title: 'Como usar o Plano de estudos',
    tips: [
      'O plano é montado a cada dia com os seus dados: notas e quanto falta para a média, prazos dos trabalhos, tópicos em aberto, aulas e o tempo que você estudou.',
      'Toque num dia para ver as tarefas. "Levar para as metas do dia" copia as tarefas para as Metas de hoje, em Hoje, onde você marca o que fez.',
      'Trabalhos viram etapas com um prazo interno antes da entrega. Revisões curtas aparecem 1, 3, 7 e 14 dias depois de você concluir um tópico.',
      '"Fazer com o Tutor IA" abre o tutor com o pedido já escrito: ele faz perguntas e dá pistas, sem fazer o trabalho por você.',
      'Em "Ajustar a semana", conte o que mudou: uma prova marcada, menos (ou mais) tempo para estudar, um trabalho que você já terminou ou uma matéria em que quer focar. O plano se refaz na hora e o ajuste some sozinho quando o período acaba.',
      'Esses ajustes não mudam suas notas nem os prazos da faculdade, e funcionam também sem o Tutor IA. Para desfazer, toque em "Remover".',
      'O plano só diz quanto um trabalho vale na média quando você informou os pesos da disciplina, em "Trabalhos e pesos", dentro de cada disciplina.',
      'Refaça o diagnóstico quando a sua rotina mudar.',
    ],
  },
  diagnostic: {
    title: 'Sobre o diagnóstico',
    tips: [
      'Responda como você estuda hoje, não como gostaria de estudar: o plano fica mais útil.',
      'As respostas mudam o tamanho dos blocos de foco, os dias do plano, a folga antes dos prazos e a forma de praticar.',
      'Você pode refazer o diagnóstico quando quiser; o plano se ajusta na hora.',
    ],
  },
  dashboard: {
    title: 'Como usar o Hoje',
    tips: [
      'O Hoje mostra, em ordem de prazo, o que você precisa entregar: atrasadas, de hoje, da semana e as de depois. A frase do topo resume o dia e é calculada pelo app, sem IA.',
      'Cada entrega diz em que etapa da trilha você está. "Começar" ou "Continuar" abre a trilha do trabalho.',
      'O LEX não diz se uma atividade é prova, trabalho ou exercício: o app lê o nome (por regras fixas, sem IA) e mostra o tipo ao lado do prazo. Prova não entra em Entregas: vai para "Não deixe passar", junto com as provas que você informou. Para informar uma, use "Ajustar a semana" no Plano de estudos. Se o tipo estiver errado, corrija na tela da atividade.',
      'Em "Lembretes" aparecem os trabalhos que vencem em até 3 dias (ou venceram há até 7 dias). Toque no X para dispensar. Trabalhos a fazer que venceram há mais tempo ficam só na tela Trabalhos.',
      'A caixa do Tutor leva a sua pergunta para a conversa, com o contexto da matéria.',
    ],
  },
  work: {
    title: 'Como usar a trilha do trabalho',
    tips: [
      'A trilha tem sete etapas, do enunciado à entrega. Você pode pular qualquer uma; o registro mostra que foi pulada.',
      'Cole o enunciado na etapa 1: é com ele que o Tutor entende o que o trabalho pede.',
      'O Tutor explica a matéria e comenta o que você fez, mas não escreve nem resolve o que você vai entregar. Se você pedir, ele recusa e diz o que pode fazer.',
      '"Mostrar minha tentativa" envia o que você fez. "Preciso de mais ajuda" sobe um degrau da Escada de dicas, e só sobe depois de uma tentativa nova. No último degrau o Tutor manda você falar com o professor ou o monitor.',
      'A política da atividade (Sem IA, Entender, Orientar) diz o que o Tutor pode fazer. Se o professor definiu uma regra, siga a dele.',
      'O Registro do processo é seu: guarda contagens, não o texto que você escreveu.',
    ],
  },
  subjects: {
    title: 'Como usar Matérias',
    tips: [
      'Toque em "+ Adicionar nova matéria" para cadastrar nome, professor, local e cor.',
      'Abra uma disciplina para ver tópicos, aulas e trabalhos.',
      'Matérias com o selo "Sincronizada" vieram da faculdade; você pode ajustar a cor, o apelido e os tópicos. Nome e professor são do LEX.',
      'Para tirar uma disciplina do LEX da sua tela, abra-a e toque em "Ocultar". Ela some das listas e do plano, e volta por "Ocultas" no fim desta tela.',
      'Em "Períodos anteriores" ficam as disciplinas que o LEX parou de trazer: o histórico delas continua com você.',
    ],
  },
  subject: {
    title: 'Como usar a disciplina',
    tips: [
      'Marque o status de cada tópico: pendente, estudando ou concluído. O progresso é calculado por eles.',
      'Use o prazo opcional para lembrar quando precisa terminar o tópico.',
      'O botão "Perguntar ao Tutor" já abre a conversa com o contexto desta disciplina.',
      'Na aba "Materiais", envie o .zip baixado pelo favorito "EduMind ← LEX": os arquivos ficam na sua conta e o Tutor IA usa o conteúdo deles.',
    ],
  },
  calendar: {
    title: 'Como usar o Calendário',
    tips: [
      'No modo Mês, toque num dia para ver as aulas e os prazos dele logo abaixo. A bandeirinha marca um prazo.',
      'No modo Semana, os sete dias aparecem em sequência, com tudo que acontece em cada um.',
      'Use "Baixar .ics" para levar suas aulas e prazos para o Google Agenda, Outlook ou Calendário da Apple.',
    ],
  },
  lessons: {
    title: 'Como usar Trabalhos',
    tips: [
      'Com o LEX: arraste o botão "EduMind ← LEX" para a barra de favoritos uma vez. Depois, com o LEX aberto e logado, clique no favorito para trazer disciplinas, trabalhos e notas.',
      'No aviso do favorito, "Baixar materiais (.zip)" salva os arquivos de cada disciplina no seu computador, nas mesmas pastas do LEX.',
      'Toque em "Sincronizar" para ler suas disciplinas, trabalhos e notas direto da plataforma da faculdade (no LEX, só com a sessão enviada pelo modo avançado).',
      'A leitura é somente leitura: nada é enviado ou alterado na faculdade.',
      'Entregou um trabalho por e-mail ou em papel? Toque em "Entreguei fora do LEX" no trabalho: o app para de cobrar, e você desfaz com um clique. O LEX continua mostrando o que ele sabe.',
      'Trabalho que some do LEX fica riscado, com o selo "Saiu do LEX", por 30 dias.',
      'Em "Trabalhos e prazos", marque "Mostrar concluídos" para ver também o que já foi entregue ou corrigido. Se a faculdade passar a trazer aulas, a agenda da semana aparece aqui sozinha.',
    ],
  },
  tutor: {
    title: 'Como usar o Professor Tutor',
    tips: [
      'Escolha a disciplina antes de começar para a explicação ficar no contexto certo.',
      'A resposta aparece aos poucos, em tempo real. Você pode interromper com "Parar".',
      'O Tutor orienta o caminho e explica; confira sempre o conteúdo com seu material de aula.',
      'O Tutor pode propor uma mudança: marcar um tópico como concluído, avisar o plano de uma prova ou criar uma meta para os próximos dias. Aparece um cartão na conversa, e nada muda até você tocar em "Confirmar". Em "Agora não" nada é alterado, e a proposta vale por 24 horas.',
      'O Tutor nunca apaga nada e não faz trabalhos por você. Notas, pesos, tempo estudado e dados da faculdade ele não altera.',
      'Se a resposta for cortada ou o Tutor não puder ajudar, aparece um aviso no lugar do texto. Toque em "Tentar de novo" ou reformule a pergunta.',
      'Com a IA real ligada, o que o Tutor envia ao serviço de IA fica descrito no aviso no topo da conversa.',
    ],
  },
  progress: {
    title: 'Como usar o Progresso',
    tips: [
      'Inicie o cronômetro quando começar a estudar e pare ao terminar: o tempo vai para o gráfico.',
      'Esqueceu de cronometrar? Use "Registrar manualmente". Se o cronômetro ficar ligado por mais de 12 horas, o app abre esse registro com 12 horas para você corrigir.',
      'Toque no lápis para mudar a sua meta semanal de estudo (de 30 minutos até 100 horas).',
    ],
  },
  profile: {
    title: 'Como usar o Perfil',
    tips: [
      'Você pode entrar em qualquer aparelho com a mesma conta: seus dados ficam na conta, não no aparelho.',
      'Em "Conta Google" você conecta o Google para entrar com um toque, sem digitar a senha.',
      'Em "Dispositivos conectados" dá para desconectar um aparelho que você não usa mais.',
      '"Meus acessos" mostra quando você entrou e saiu do app.',
      'Em "App na tela inicial" você instala o EduMind no celular ou no computador. Sem internet, ele mostra os dados guardados no aparelho.',
    ],
  },
  admin: {
    title: 'Como usar a Administração',
    tips: [
      'A Visão geral resume usuários, sessões e acessos recentes.',
      'No Log de acessos você vê nome, data, hora de login e hora de logout, e pode exportar em CSV.',
      'Em Sessões ativas é possível encerrar o acesso de um dispositivo à força.',
    ],
  },
};

/**
 * O que sai do app quando o Tutor usa uma IA real (Claude ou OpenRouter). A lista vem de `AI_DATA_FIELDS`
 * (`packages/contracts/src/ai.ts`), que um teste da API confere contra o pedido montado em
 * `apps/api/src/modules/chat/turn.ts`; no modo demonstração nada sai do servidor.
 * `provider` é o nome do provedor (`aiProvider` de `/api/config`); `shareMaterials` falso tira os trechos dos materiais
 * (o aluno os desligou); com o OpenRouter, que não propõe mudanças, a lista de ids das propostas não vai.
 */
export function aiNotice({ mode, provider, shareMaterials = true }: { mode: 'demo' | 'openrouter' | 'anthropic'; provider?: string; shareMaterials?: boolean }): string {
  const parts = AI_DATA_FIELDS.filter((f: AiDataField) => !(f.proposalsOnly && mode === 'openrouter') && !(f.key === 'materials' && !shareMaterials)).map((f) => f.text);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}` : (parts[0] ?? '');
  return `Para responder, o Tutor envia ao serviço de IA${provider ? ` (${provider})` : ''}: ${list}. Seu e-mail, seu sobrenome e sua senha não são enviados.`;
}

/** O aviso completo (Claude, com os trechos dos materiais), sem o nome do provedor: para telas que não conhecem a configuração. */
export const AI_NOTICE = aiNotice({ mode: 'anthropic' });
