# Vocabulário do EduMind

Os mesmos nomes valem na tela, nos textos do Tutor e no código (identificadores em inglês, textos em português).

## Dados do aluno

**Situação do aluno** (`StudentSituation`, `apps/api/src/modules/situation`)
Retrato do que o aluno tem hoje: disciplinas, tópicos, trabalhos, aulas e a data local dele. Uma leitura só no banco (`loadStudentSituation`); o Plano, o Tutor e as propostas recebem esse retrato em vez de consultar por conta própria. As definições de trabalho "a fazer" e "acionável" ficam em `packages/contracts/src/assignmentState.ts` (`rules.ts` as reexporta); "em aberto" (de um tópico) e "hoje" ficam em `rules.ts`.
_Evite:_ contexto, snapshot, estado do aluno.

**A fazer** (`isToDo`, `packages/contracts/src/assignmentState.ts`)
Trabalho que está no LEX, tem status `pendente` e não foi marcado como entregue fora do LEX. Na tela e no prompt é sempre "a fazer"; o valor guardado do status continua `pendente`. Até a fase 2 não existem as marcas "saiu do LEX" e "entregue fora do LEX", e a função só olha o status.
_Evite:_ pendente (na tela), em andamento.

**Aguardando nota** (status `entregue`)
Trabalho entregue e ainda sem correção. Depois da nota vira "corrigido". Os rótulos estão em `apps/web/src/lib/assignmentStatus.ts`.
_Evite:_ entregue (na tela), em correção.

**Prazo, atrasado e antigo** (`packages/contracts/src/deadlines.ts` e `assignmentState.ts`)
Um trabalho a fazer que venceu há até 7 dias (`DEADLINE_OVERDUE_DAYS`) ainda pede ação: aparece nos lembretes, no plano, no painel e no Tutor. Com mais de 7 dias ele é "antigo" (`isStale`): sai dessas listas, o Tutor só recebe a contagem e, na projeção de notas, ele conta como nota zero. A aritmética de datas fica em `deadlines.ts`; `openDeadlines`, que escolhe os trabalhos que pedem ação, mudou para `assignmentState.ts`. "Em breve" é vencer em até 3 dias. É uma regra pura, sem relógio nem fuso: `today` sempre vem de fora.
_Evite:_ vencido (sem dizer há quantos dias), expirado.

**Domínio alterado** (`changed`, `packages/contracts/src/domains.ts`)
Parte dos dados do aluno que uma escrita mexeu (`goals`, `topics`, `plan_adjustments`...). Toda escrita (rota, ação de estudo, proposta confirmada, evento do chat) devolve a lista `changed`, e o front recarrega só as consultas que leem esses domínios (`QUERY_READS`). A lista `DOMAINS` é única.
_Evite:_ chave de cache, invalidar a consulta X.

## Quem manda no dado

**Fato do LEX** (`apps/api/src/modules/sync/import.ts`, ADR 0001)
Todo campo que o LEX informa: nome da disciplina, professor, sala, trabalhos, prazos, status e notas. Só a importação o escreve; o aluno não o edita. Disciplina criada pelo aluno é manual e não tem fatos do LEX.
_Evite:_ dado oficial, dado do scraper, dado sincronizado.

**Anotação** (a partir da fase 2)
O que o aluno acrescenta a um item do LEX sem alterar o fato: apelido da disciplina, ocultar, peso do trabalho e Entregue fora do LEX. A importação nunca apaga uma anotação.
_Evite:_ edição, personalização, override.

**Saiu do LEX** (`leftLexAt`, a partir da fase 2)
Marca de um trabalho que existia numa leitura anterior e não aparece na última. Ele deixa de entrar em qualquer contagem, é mostrado riscado por 30 dias e depois apagado, desde que não tenha nota nem anotação. Se o LEX voltar a trazê-lo, a marca some. Em disciplina, a mesma marca a leva para Período anterior.
_Evite:_ removido, excluído, arquivado.

**Entregue fora do LEX** (`deliveredOutsideAt`, a partir da fase 2)
Anotação do aluno num trabalho a fazer: ele entregou por outro canal e o LEX ainda não sabe. Tira o trabalho de "a fazer" no plano, nos lembretes e na projeção. Substitui o ajuste `trabalho_pronto`.
_Evite:_ trabalho pronto, concluído, feito.

**Período anterior** (a partir da fase 2)
Disciplina que o LEX deixou de trazer, em geral no fim do semestre. Nunca é apagada sozinha: aparece recolhida em Disciplinas, com as notas e os trabalhos.
_Evite:_ disciplina arquivada, concluída, antiga.

**Prazo de guarda** (`apps/api/src/modules/retention`, ADR 0002, a partir da fase 4)
Tempo máximo que o app guarda um tipo de dado, apagado por uma rotina diária. Conversas, materiais, tópicos e metas ficam até o aluno apagá-los ou apagar a conta. Não confundir com o prazo de um trabalho.
_Evite:_ expiração, TTL, limpeza.

**Teto diário de IA** (`AI_DAILY_LIMIT`, `apps/api/src/config.ts`, ADR 0003, a partir da fase 5)
Número máximo de perguntas ao Tutor por aluno por dia, 30 por padrão, contado num registro que sobrevive a deploy e à exclusão de conversas. Vale só com provedor real de IA.
_Evite:_ cota, limite de requisições (esse é o limite por minuto, outro mecanismo).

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
Fato que o aluno (ou o Tutor, com confirmação) informa ao plano: `prova`, `tempo`, `trabalho_pronto` ou `foco`. Cada um vale por um tempo (`tempo` e `foco` até 14 dias; `prova` até a data, no máximo 60 dias à frente; `trabalho_pronto` até o LEX mudar o trabalho ou 7 dias após o prazo). A partir da fase 2 o `trabalho_pronto` deixa de ser ajuste e vira a anotação Entregue fora do LEX. Uma prova é um ajuste, não um trabalho. O texto mostrado (`label`) é montado pelo servidor.
_Evite:_ configuração do plano, evento, lembrete de prova.

**Ação de estudo** (`StudyAction`, `apps/api/src/modules/actions`)
Escrita em metas do dia e tópicos (`goal.create`, `goal.update`, `topic.create`, `topic.update`). Tudo passa por `applyStudyActions`: valida, confere o dono, aplica o lote numa transação só e devolve o resultado de cada ação e os domínios alterados. O Tutor só pode propor um recorte delas (`tutorActionSchema`).
_Evite:_ comando, mutação, atualização direta.

**Meta com vínculo** (`daily_goals.topic_id` e `assignment_id`)
Meta do dia que lembra de que tópico ou trabalho veio: o "Levar para as metas" do Plano de estudos copia o vínculo do item, e o Tutor pode citar o tópico (nunca o trabalho). Serve para mostrar "Tópico: X" e para o plano não repetir a meta quando o aluno muda o texto dela. Meta criada à mão fica sem vínculo; se o tópico ou o trabalho for apagado, a meta continua.
_Evite:_ meta ligada, meta do plano.

**Sessão de estudo** (`study_sessions`, `GET|PATCH|DELETE /study-sessions`)
Tempo estudado numa disciplina num dia, vindo do cronômetro ou do registro manual. O aluno pode corrigir minutos, dia e disciplina ou apagar a sessão em Progresso ("Sessões recentes"); o Tutor nunca mexe nelas.
_Evite:_ registro de estudo, log de tempo.

**Trabalhos** (a página `/trabalhos`, antiga Aulas, ADR 0004)
Sincronização com a faculdade, novidades e "Trabalhos e prazos". A agenda semanal de aulas, "Próximas aulas" do Início, a aba de aulas da disciplina e o bloco de aulas do Tutor só aparecem quando o aluno tem aulas (`useHasLessons`); `/aulas` redireciona para cá.
_Evite:_ Aulas (como nome da página).

## Tutor

**Proposta** (`apps/api/src/modules/proposals`)
O que o Tutor sugere mudar (ações de estudo ou um Ajuste do plano). Ele propõe, o aluno confirma, e só então se aplica. Estados: `pending` (espera o aluno), `applied`, `rejected`, `expired` (passou de 24 h, `PROPOSAL_TTL_HOURS`) e `failed` (a confirmação não pôde ser aplicada e nada foi gravado). A confirmação confere tudo de novo. A IA nunca apaga nem mexe em notas, pesos, sessões de estudo, conta, LEX ou textos do aluno.
_Evite:_ sugestão, comando da IA, ação automática.
