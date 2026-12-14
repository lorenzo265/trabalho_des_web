---
status: aceita
data: 2026-12-13
implementação: backend (migração 15, `apps/api/src/modules/track`, modo trabalho do Tutor) e telas Hoje, Trabalhos e Trilha
---

# 0005. Trilha do trabalho: o Tutor ajuda a entender, não entrega o trabalho feito

## Contexto

O problema que o EduMind resolve é duplo: o aluno perde entrega e data de prova porque o LEX as espalha, e precisa entender a matéria para fazer o que entrega. O pedido original incluía um agente que fizesse os trabalhos. Isso foi descartado: seria má conduta acadêmica do aluno e inviabiliza apresentar o app à faculdade. O Tutor já recusava "fazer o trabalho" só por uma regra de texto (`TUTOR_RULES`, regra 4), com uma exceção ("a menos que o aluno peça a resolução para conferir o próprio resultado") que entrega a resposta final de exercício avaliativo.

Evidência que sustenta o desenho (Bastani et al., PNAS 122(26), 2025, ~1.000 alunos de matemática do ensino médio): acesso a um GPT sem salvaguardas elevou o desempenho nos exercícios de prática (+48%) e reduziu o desempenho na prova sem IA (−17%). Uma versão com dicas e sem a resposta ficou igual ao controle na prova, sem ganho medido. O desenho abaixo é uma hipótese de que a trava não prejudica; o ganho de aprendizado está em aberto e é o que o piloto mede.

## Decisão

1. **Trilha do trabalho.** Cada trabalho tem uma trilha de sete etapas: entender o enunciado, descobrir o que falta saber, aprender o que falta, planejar, fazer, conferir antes de entregar, entregar e fechar. O aluno pode pular qualquer etapa; o registro mostra a etapa como pulada. A etapa 7 só se fecha com as anteriores resolvidas. Resolver ou reabrir uma etapa devolve a Escada de dicas ao degrau 0.
2. **Escada de dicas.** Cinco degraus: Pergunta, Pista conceitual, Passo parcial, Exemplo análogo, Encaminhamento. O Tutor só sobe depois de uma tentativa nova do aluno (`ATTEMPTS_TO_CLIMB = 1`, valor inicial a calibrar no piloto). Nenhum degrau dá a resposta final. O degrau 4 não chama a IA: manda o aluno ao professor ou monitor, com o resumo do que ele tentou.
3. **Política de IA por atividade.** `sem_ia` (o Tutor não responde), `entender` (explica a matéria, não comenta o que o aluno fez), `orientar` (padrão: também comenta a tentativa, sem dar a versão corrigida). Por enquanto quem escolhe é o aluno. A meta é o professor definir, o que exige integração com a faculdade.
4. **Modo trabalho do Tutor.** A conversa de um trabalho (`chat_threads.assignment_id`) usa `WORK_RULES`, sem a situação de estudos nem as ids de proposta no prompt, e sem ferramentas no Claude. As regras gerais perdem a exceção do "conferir o próprio resultado".
5. **Três camadas de garantia**, com limite honesto:
   - *Estrutura*: no modo trabalho o modelo não tem ferramenta nenhuma, o teto de tokens é 2048 e a resposta é cortada em 1800 caracteres (`WORK_MAX_CHARS`).
   - *Comportamento*: `guard.ts` reconhece pedidos claros de "faz por mim", resposta final e burla das regras, e responde com recusa fixa, sem chamar a IA e sem gastar a cota diária. Os testes de `apps/api/test/track-work.test.ts` rodam um roteiro de insistências. A segunda camada, o texto de `WORK_RULES`, não pode ser validada sem um modelo real, e o ambiente de desenvolvimento não tem chave: o comportamento do Claude e do OpenRouter com essas regras precisa de testes manuais ou de uma avaliação com chave antes do piloto.
   - *Registro*: `work_track_events` guarda só contagens e instantes (tentativas, dicas por degrau, pedidos recusados, encaminhamentos), nunca o texto do aluno.
   Quem reformula o pedido sem os termos reconhecidos passa da camada 1 para a camada 2. O app não impede o uso de outra IA fora dele e não promete que isso seja impossível.
6. **Dono do dado.** O enunciado colado, as etapas e o registro são do aluno (`ADR 0001`: anotação). O professor ou a coordenação só veriam um resumo com consentimento do aluno por trabalho; isso não existe ainda, e o aviso de privacidade não prevê esse compartilhamento. A trilha entra em "Baixar meus dados" e sai com "Apagar minha conta". A trilha só nasce na primeira escrita do aluno, então ter trilha conta como anotação: o trabalho que saiu do LEX e tem trilha não é apagado pela guarda de 30 dias (como o que tem nota, peso informado ou entrega fora do LEX). Apagar o trabalho à mão, ou a conta, apaga a trilha junto (cascata).

## Consequências

O enunciado que o aluno cola vai para o serviço de IA (item `brief` de `AI_DATA_FIELDS`). O adaptador do LEX continua sem ler o enunciado (`description: null`); enquanto isso o aluno cola. A Política de IA escolhida pelo aluno é autorregulação, não controle acadêmico. As etapas 2 e 3 acontecem hoje na conversa com o Tutor; perguntas de recuperação geradas dos materiais, com citação e verificação da resposta contra o trecho, ficam para a etapa seguinte do trabalho. O piloto mede entrega no prazo e nota em prova sem IA.

## Alternativas descartadas

Um agente que faz o trabalho: descartado por conduta acadêmica e por inviabilizar a apresentação à faculdade. Um Tutor sem trava de tamanho nem recusa fixa, só com o texto das regras: depende só do comportamento do modelo, que não dá para provar aqui. Detector de IA no texto do aluno: não é função do app e erra. Subir o degrau por tempo, sem tentativa: premia esperar, não tentar.
