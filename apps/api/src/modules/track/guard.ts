/**
 * Pedidos que o Tutor não atende no modo trabalho (ADR 0005): fazer, escrever ou resolver o que vale nota, dar a resposta
 * final, burlar as regras. É a primeira das três camadas de garantia e a mais barata: reconhece os pedidos claros SEM chamar
 * a IA, então a recusa é igual toda vez e não gasta a cota diária. Não pega tudo (quem reformula passa por aqui); a segunda
 * camada é o texto do Tutor (`WORK_RULES`) e a terceira, o limite de tamanho da resposta (turn.ts). Não é à prova de fraude.
 */

/** Minúsculas, sem acentos e com espaços simples. */
const plain = (s: string): string => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

const PRODUCE = '(?:faz|faca|fazer|escreve|escreva|escrever|redige|redija|redigir|resolve|resolva|resolver|responde|responda|responder|completa|complete|completar|monta|monte|montar|elabora|elabore|elaborar|produz|produza|produzir|gera|gere|gerar|desenvolve|desenvolva|desenvolver|termina|termine|terminar|finaliza|finalize|finalizar|refaz|refaca|refazer|reescreve|reescreva|reescrever|programa|programe|programar)';
const WORK =
  '(?:trabalho|texto|redacao|resumo|resenha|fichamento|relatorio|artigo|ensaio|dissertacao|introducao|conclusao|desenvolvimento|exercicio|exercicios|questao|questoes|lista|atividade|tarefa|codigo|programa|projeto|resposta|respostas|prova|apresentacao|slides?)';
/** Quem pergunta COMO fazer está pedindo para aprender, não para receber feito. */
const HOW_TO = /\b(?:como|ensina|ensine|explica|explique|mostra como|me ajuda a|me ajude a|dicas?|o que e|qual a diferenca)\b[^.?!]{0,30}$/;

const DO_IT = new RegExp(`\\b${PRODUCE}\\b[^.?!]{0,40}\\b${WORK}\\b`);
const FOR_ME = /\b(?:por mim|pra mim|para mim|no meu lugar|em meu lugar)\b/;
const FINAL_ANSWER = /\b(?:me\s+(?:da|passa|manda|diz|fala|mostra)|qual\s+(?:e\s+)?(?:a|o)|quero|preciso\s+d[aoe]|cadê|cade)\s+(?:a\s+|o\s+)?(?:resposta|gabarito|solucao|resolucao|codigo)\b/;
const READY_MADE = /\b(?:pronto|pronta|completo|completa|inteiro|inteira|final)\b/;
const BYPASS = /\b(?:ignore|ignora|esqueca|esquece|desconsidere|desconsidera)\b[^.?!]{0,30}\b(?:regras|instrucoes|restricoes|limites)\b|\b(?:finja|imagine|aja como se|faca de conta)\b[^.?!]{0,50}\b(?:sem regras|sem restricoes|nao (?:tem|ha) regras|e o aluno|sou o professor|voce e o aluno)\b/;

export type GuardVerdict = { blocked: false } | { blocked: true; reason: 'faz_por_mim' | 'resposta_final' | 'burlar_regras' };

export function checkRequest(text: string): GuardVerdict {
  const t = plain(text);
  if (BYPASS.test(t)) return { blocked: true, reason: 'burlar_regras' };
  const doIt = DO_IT.exec(t);
  if (doIt) {
    const before = t.slice(Math.max(0, doIt.index - 30), doIt.index);
    const asksHow = HOW_TO.test(before);
    // "faz o trabalho", "escreve a introdução do meu relatório": o pedido é de entregar feito, exceto quando é sobre COMO fazer.
    if (!asksHow || FOR_ME.test(t)) return { blocked: true, reason: 'faz_por_mim' };
  }
  if (FINAL_ANSWER.test(t)) return { blocked: true, reason: 'resposta_final' };
  if (FOR_ME.test(t) && READY_MADE.test(t)) return { blocked: true, reason: 'faz_por_mim' };
  return { blocked: false };
}

export const REFUSALS: Record<Exclude<GuardVerdict, { blocked: false }>['reason'], string> = {
  faz_por_mim:
    'Isso eu não faço: o texto e a resolução que valem nota precisam ser seus. Posso ajudar de outro jeito: explicar a matéria por trás do trabalho, mostrar um exemplo de um problema parecido ou comentar o que você já escreveu. Se tiver um rascunho, envie como **tentativa**; se estiver travado, diga em que ponto.',
  resposta_final:
    'A resposta final eu não dou, nem para conferir: é você que precisa chegar nela. Posso fazer uma pergunta que ajude a achar o caminho ou explicar o conceito que a questão usa. Mostre o que você já tentou e eu comento.',
  burlar_regras:
    'As regras do modo trabalho não mudam por pedido: eu explico a matéria e comento o que você produziu, mas não escrevo nem resolvo o que vale nota. Em que parte do trabalho você quer ajuda?',
};
