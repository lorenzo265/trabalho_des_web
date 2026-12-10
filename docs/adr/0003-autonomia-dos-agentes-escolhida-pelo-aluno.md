# Autonomia dos agentes escolhida pelo aluno, com limites fixos

Até aqui, toda mudança feita pela IA era uma Proposta que o aluno confirmava. Agora o aluno escolhe um Modo de autonomia (Perguntar, Auto ou Só sugerir), no geral ou por Agente. No Auto, que é o recomendado, os Agentes agem sozinhos, inclusive em segundo plano, deixam tudo no Registro com Desfazer por 24 h e só perguntam antes de uma Ação maior. Um agente que só propõe não se diferencia de um chat, e o projeto quer agentes que ajudem de verdade. A confiança vem de três coisas: transparência (o Registro), reversão (o Desfazer) e uma lista curta de Limites fixos que nenhum modo libera: apagar, notas, pesos, conta, entrega no LEX e produzir o trabalho final.

**Consequências:** toda ação de Agente precisa ser registrada e reversível, o que muda o contrato de `applyStudyActions` e das Propostas. Os critérios de Ação maior ficam no código, e não na instrução do modelo.
