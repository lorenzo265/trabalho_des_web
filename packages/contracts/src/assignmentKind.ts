import { z } from 'zod';

/**
 * O tipo de uma atividade do LEX: prova, trabalho ou exercício. O LEX não diz isso (a coluna de notas só tem nome, prazo e
 * pontos), então o app lê o NOME da coluna, por regras fixas, sem IA: a classificação é a mesma toda vez, não gasta a cota
 * diária e o aluno confere a regra neste arquivo.
 *
 * Dois princípios:
 *  - Na dúvida, sem tipo (`null`). Chamar um trabalho de prova o tira da lista de entregas; por isso só se classifica quando
 *    o nome aponta para UM tipo. Nome que aponta para dois ("Prova do projeto") fica sem tipo.
 *  - O aluno manda: o que ele informa (`kindInformed`) vale mais que a regra e não é desfeito pela sincronização.
 */

export const ASSIGNMENT_KINDS = ['prova', 'trabalho', 'exercicio'] as const;
export const assignmentKindSchema = z.enum(ASSIGNMENT_KINDS);
export type AssignmentKind = z.infer<typeof assignmentKindSchema>;

export const ASSIGNMENT_KIND_LABEL: Record<AssignmentKind, string> = { prova: 'Prova', trabalho: 'Trabalho', exercicio: 'Exercício' };

/** Minúsculas, sem acento ("ª" vira "a"), só letras e números separados por um espaço: "2ª Chamada!" → "2a chamada". */
const plain = (s: string): string =>
  s
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Palavras que, sozinhas, dizem o tipo. "p1" e "av2" são as siglas de prova mais comuns ("P1 de Redes", "AV1"); "p 1" não
 * entra porque pode ser "parte 1".
 */
const STRONG: Record<AssignmentKind, RegExp> = {
  prova: /\b(?:provas?|exames?|substitutivas?|reavaliacao|segunda chamada|2 ?a chamada|av ?[1-4]|p[1-4])\b/,
  trabalho: /\b(?:trabalhos?|projetos?|relatorios?|artigos?|ensaios?|resenhas?|fichamentos?|seminarios?|portfolios?|estudos? de caso|tcc|monografias?|redacao|apresentacao)\b/,
  exercicio: /\b(?:exercicios?|listas?|questionarios?|quiz|tarefas?)\b/,
};

/**
 * Palavras que só valem quando nenhuma das acima aparece: "Avaliação 2" é prova, mas "Avaliação do trabalho final" é
 * trabalho; "Entrega" sozinho é trabalho, mas "Entrega de exercícios" é exercício.
 */
const WEAK: Record<AssignmentKind, RegExp | null> = { prova: /\bavaliacao\b/, trabalho: /\bentregas?\b/, exercicio: null };

const hits = (patterns: Record<AssignmentKind, RegExp | null>, text: string): AssignmentKind[] =>
  ASSIGNMENT_KINDS.filter((k) => patterns[k]?.test(text));

/** O tipo que o NOME da atividade indica, ou `null` se não indica nenhum ou indica mais de um. */
export function classifyAssignment(title: string): AssignmentKind | null {
  const text = plain(title);
  const strong = hits(STRONG, text);
  if (strong.length > 0) return strong.length === 1 ? strong[0]! : null;
  const weak = hits(WEAK, text);
  return weak.length === 1 ? weak[0]! : null;
}

/** O tipo que vale: o que o aluno informou ou, sem isso, o que o nome indica. */
export const effectiveKind = (title: string, informed: AssignmentKind | null): AssignmentKind | null => informed ?? classifyAssignment(title);
