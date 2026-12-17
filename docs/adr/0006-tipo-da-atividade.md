---
status: aceita
data: 2026-12-16
implementação: `packages/contracts/src/assignmentKind.ts`, migração 16, telas Hoje, Trabalhos e Trilha
---

# 0006. Tipo da atividade: o nome sugere, o aluno corrige, na dúvida nenhum

## Contexto

O LEX entrega ao app uma coluna de notas com nome, prazo e pontos. Não diz se ela é uma prova, um trabalho ou um exercício. O app misturava tudo em "entregas": a prova aparecia como um trabalho a entregar, com trilha de sete etapas que não faz sentido para ela, e o aluno precisava informar à mão a data de cada prova. Os campos da API do LEX que o adaptador já lê (`id`, `name`, `score.possible`, `availability`, `grading.type`, `grading.due`) não trazem o tipo. Existem outros caminhos no Blackboard (o item de conteúdo ligado à coluna, as categorias da nota), mas cada um custa uma chamada a mais por disciplina e não foi visto na resposta real do LEX da La Salle, então não entram sem esse teste.

## Decisão

1. **O tipo sai do nome**, por regras fixas e sem IA (`classifyAssignment`): "Prova", "Exame", "AV1", "P2", "2ª chamada" indicam prova; "Trabalho", "Projeto", "Relatório", "Seminário" indicam trabalho; "Exercício", "Lista", "Questionário", "Quiz", "Tarefa" indicam exercício. Palavras fracas ("Avaliação", "Entrega") só valem quando nenhuma forte aparece. Quem lê o código confere a regra; a classificação é igual toda vez e não gasta a cota diária de IA.
2. **Na dúvida, nenhum tipo.** Chamar um trabalho de prova o tira da lista de entregas, que é o erro que o app existe para evitar. Nome que aponta para dois tipos ("Prova do projeto") fica sem tipo, e nome sem sinal ("Diagramas UML") também.
3. **O aluno manda.** O tipo informado (`assignments.kind_informed`) vale mais que o do nome, não é desfeito pela sincronização e conta como anotação do aluno na retenção. A tela da atividade tem o seletor "Tipo da atividade" e, numa prova, o botão "Não é prova".
4. **Nada deduzido é gravado.** O tipo é calculado ao ler (`effectiveKind`), então melhorar a regra vale para os trabalhos que já estão no banco, sem migração de dados.
5. **Prova não é entrega.** Em Hoje, a prova sai de "Entregas" e da contagem do dia e entra em "Não deixe passar", junto com as provas que o aluno informou (a informada vale mais se coincidir com a do LEX na mesma matéria e no mesmo dia). A tela de uma prova avisa que a trilha é para trabalhos e leva ao Tutor com o pedido de estudar; a trilha continua aberta, porque o nome pode enganar.

## Consequências

O prazo que o LEX informa numa prova é o da coluna de notas, que pode ser o fim da janela de aplicação e não o dia da prova presencial. O app mostra a data como está no LEX e deixa o aluno informar a data da prova pelo Plano de estudos; se as duas coincidem na matéria e no dia, aparece só a informada, e se diferem aparecem as duas, para o aluno ver a diferença. A regra cobre os nomes que vimos e os comuns em português; nomes de outras faculdades ou de professores com hábito próprio vão cair em "sem tipo" até o aluno corrigir. Quando for possível ler a resposta real do LEX (`npm run lex:probe`), vale conferir se `contentId` ou a categoria da coluna dão o tipo sem chamada extra, e usá-los antes do nome.
