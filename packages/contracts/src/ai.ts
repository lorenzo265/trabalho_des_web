/**
 * Fonte única do que o Professor Tutor envia ao serviço de IA. O aviso da tela do Tutor (`AI_NOTICE`, em
 * `apps/web/src/lib/help.ts`) e a página de privacidade leem esta lista; `apps/api/test/ai-data-fields.test.ts` compara
 * cada item com as seções que `buildRequest` (`apps/api/src/modules/chat/turn.ts`) realmente monta. Quem acrescenta uma
 * seção ao pedido do Tutor acrescenta o item aqui (o teste quebra se esquecer), e o aviso já sai atualizado.
 *
 * `text` completa a frase "o Tutor envia ao serviço de IA: …". Fora da lista ficam de propósito o e-mail, o sobrenome e a
 * senha, que nunca entram no pedido.
 */
export interface AiDataField {
  /** Identificador estável (o teste da API mapeia cada seção do pedido para um destes). */
  key: string;
  text: string;
  /** Só vai quando o Tutor usa o Claude: o OpenRouter é só de texto e não propõe mudanças, então não recebe estes ids. */
  proposalsOnly?: boolean;
}

export const AI_DATA_FIELDS = [
  { key: 'student', text: 'seu primeiro nome e nível de estudo' },
  { key: 'subject', text: 'a disciplina da conversa' },
  { key: 'topics', text: 'seus tópicos de estudo em aberto' },
  { key: 'lessons', text: 'suas próximas aulas (data, horário, tema e sala)' },
  { key: 'assignments', text: 'seus trabalhos com prazos e notas' },
  { key: 'grades', text: 'a média atual e quanto falta para a meta' },
  { key: 'plan', text: 'o resultado do seu diagnóstico de estudo e o plano de estudos de hoje' },
  { key: 'brief', text: 'o enunciado do trabalho, se você o colou na trilha, e o degrau da Escada de dicas' },
  { key: 'materials', text: 'trechos dos materiais da disciplina que se parecem com a sua pergunta' },
  { key: 'history', text: 'as últimas mensagens da conversa' },
  {
    key: 'proposals',
    text: 'a lista das suas disciplinas, tópicos em aberto, metas dos próximos dias (com a descrição de cada uma) e trabalhos a fazer, para poder propor mudanças',
    proposalsOnly: true,
  },
] as const satisfies readonly AiDataField[];

export type AiDataKey = (typeof AI_DATA_FIELDS)[number]['key'];
