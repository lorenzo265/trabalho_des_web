# Vocabulário do EduMind

Os mesmos nomes valem na tela, nos textos do Tutor e no código (identificadores em inglês, textos em português).

## Dados do aluno

**Situação do aluno** (`StudentSituation`, `apps/api/src/modules/situation`)
Retrato do que o aluno tem hoje: disciplinas, tópicos, trabalhos, aulas e a data local dele. Uma leitura só no banco (`loadStudentSituation`); o Plano, o Tutor e as propostas recebem esse retrato em vez de consultar por conta própria. As definições de "a fazer", "em aberto" e "hoje" ficam em `rules.ts`.
_Evite:_ contexto, snapshot, estado do aluno.

**A fazer** (`isToDo`, status `pendente`)
Trabalho que o LEX ainda não recebeu como entregue. Na tela e no prompt é sempre "a fazer"; o valor guardado continua `pendente`.
_Evite:_ pendente (na tela), em andamento.

**Aguardando nota** (status `entregue`)
Trabalho entregue e ainda sem correção. Depois da nota vira "corrigido". Os rótulos estão em `apps/web/src/lib/assignmentStatus.ts`.
_Evite:_ entregue (na tela), em correção.

**Prazo, atrasado e antigo** (`packages/contracts/src/deadlines.ts`)
Um trabalho a fazer que venceu há até 7 dias (`DEADLINE_OVERDUE_DAYS`) ainda pede ação: aparece nos lembretes, no plano, no painel e no Tutor. Com mais de 7 dias ele é "antigo" (`stale`): sai dessas listas e o Tutor só recebe a contagem. "Em breve" é vencer em até 3 dias. É uma regra pura, sem relógio nem fuso: `today` sempre vem de fora.
_Evite:_ vencido (sem dizer há quantos dias), expirado.

**Domínio alterado** (`changed`, `packages/contracts/src/domains.ts`)
Parte dos dados do aluno que uma escrita mexeu (`goals`, `topics`, `plan_adjustments`...). Toda escrita (rota, ação de estudo, proposta confirmada, evento do chat) devolve a lista `changed`, e o front recarrega só as consultas que leem esses domínios (`QUERY_READS`). A lista `DOMAINS` é única.
_Evite:_ chave de cache, invalidar a consulta X.

## Estudo

**Diagnóstico** (`study_profile`, `apps/api/src/modules/plan/profile.ts`)
Questionário curto sobre como e quando o aluno estuda. Dele sai o perfil de estudo (dias, tamanho dos blocos, tipo de prática) que personaliza o plano. Sem diagnóstico vale um perfil padrão.
_Evite:_ teste, quiz, avaliação.

**Plano de estudos** (`apps/api/src/modules/plan`)
Os próximos 7 dias de tarefas, calculados a cada leitura (puro, sem estado) a partir da Situação, do Diagnóstico e dos Ajustes. Nada fica gravado: mudou o dado, muda o plano.
_Evite:_ cronograma, agenda.

**Prazo interno** (`engine.ts`)
Data do plano, antes do prazo real do trabalho, em que as etapas devem estar prontas. É a folga contra a correria; não confundir com o prazo do trabalho.
_Evite:_ deadline, meta de entrega.

**Ajuste do plano** (`PlanAdjustment`, tabela `plan_adjustments`)
Fato que o aluno (ou o Tutor, com confirmação) informa ao plano: `prova`, `tempo`, `trabalho_pronto` ou `foco`. Cada um vale por um tempo (`tempo` e `foco` até 14 dias; `prova` até a data, no máximo 60 dias à frente; `trabalho_pronto` até o LEX mudar o trabalho ou 7 dias após o prazo). Uma prova é um ajuste, não um trabalho. O texto mostrado (`label`) é montado pelo servidor.
_Evite:_ configuração do plano, evento, lembrete de prova.

**Ação de estudo** (`StudyAction`, `apps/api/src/modules/actions`)
Escrita em metas do dia e tópicos (`goal.create`, `goal.update`, `topic.create`, `topic.update`). Tudo passa por `applyStudyActions`: valida, confere o dono, aplica o lote numa transação só e devolve o resultado de cada ação e os domínios alterados. O Tutor só pode propor um recorte delas (`tutorActionSchema`).
_Evite:_ comando, mutação, atualização direta.

## Tutor

**Proposta** (`apps/api/src/modules/proposals`)
O que o Tutor sugere mudar (ações de estudo ou um Ajuste do plano). Ele propõe, o aluno confirma, e só então se aplica. Estados: `pending` (espera o aluno), `applied`, `rejected`, `expired` (passou de 24 h, `PROPOSAL_TTL_HOURS`) e `failed` (a confirmação não pôde ser aplicada e nada foi gravado). A confirmação confere tudo de novo. A IA nunca apaga nem mexe em notas, pesos, sessões de estudo, conta, LEX ou textos do aluno.
_Evite:_ sugestão, comando da IA, ação automática.

## Navegação

**Menu** (antigo Dashboard / Início)
Tela-índice do app: atalhos para Disciplinas, Aulas, Plano de estudos, Calendário, Progresso e as demais áreas, cada atalho com um resumo vivo (ex.: "3 a fazer", "próxima aula 14h"). Não é a tela inicial; substitui a lista longa da barra lateral. Um dos três destinos fixos da navegação: Hoje, Menu e Perfil.
_Evite:_ dashboard, painel, início.

**Hoje** (rótulo da navegação)
A tela inicial: o Quadro do dia em cima e a conversa com o Tutor junto (no rodapé no celular, numa coluna ao lado no desktop). "Hoje" é só o nome na barra; o conceito é o Quadro do dia.
_Evite:_ home, início.

## Quadro do dia

**Quadro do dia**
O resumo do dia do aluno, montado pelo Tutor a partir da Situação e do Plano: quais Blocos aparecem, em que ordem, o que é destaque e os textos. É apresentação: montar ou mudar o quadro nunca altera dados do aluno, por isso não pede confirmação. Um botão do quadro que altere dados abre uma Proposta. É montado na primeira abertura do dia, de novo quando algo relevante muda na Situação, ou quando o aluno pede; enquanto isso vale um quadro básico calculado do Plano, sem IA.
_Evite:_ dashboard, painel, artefato, feed.

**Bloco** (do Quadro do dia)
Peça de um tipo fixo, de um catálogo do app (destaque do dia, próxima tarefa, prazo, prova, aula, recado do Tutor, quiz, Sessão de foco sugerida). O Tutor escolhe e preenche blocos; não cria tipos novos nem escreve layout.
_Evite:_ card, widget, componente.

## Rotina de estudo

**Boas-vindas**
O primeiro uso depois do cadastro, conduzido pelo Tutor em conversa: conectar o LEX, responder o Diagnóstico tocando em opções dentro do chat (sem IA interpretar) e ver o primeiro plano. Cada passo pode ser pulado. Sem LEX, o Tutor oferece cadastrar as disciplinas pela conversa, como Proposta.
_Evite:_ tour, onboarding (na tela), cadastro.

**Sessão de foco**
Ritual de estudo cronometrado: o Tutor abre a sessão, o aluno estuda, e no fim o Tutor pergunta o que ele aprendeu. Ao terminar, grava uma sessão de estudo com os minutos cumpridos (inclusive se interrompida). Não confundir com a sessão de estudo, que é só o registro de minutos por disciplina.
_Evite:_ pomodoro, timer.

**Sequência**
Dias seguidos com pelo menos uma Sessão de foco concluída. Dias sem estudo previsto no Diagnóstico não quebram a sequência.
_Evite:_ streak, ofensiva.
