---
status: aceita
data: 2026-12-09
implementação: fase 1 (regras num módulo) e fase 2 (banco e importação)
---

# 0001. O LEX é dono do que lê; o aluno anota por cima

## Contexto

O briefing diz que a faculdade é a fonte da verdade e o aluno complementa (`docs/superpowers/specs/2026-10-09-studypilot-briefing-design.md`, §4, princípio 2). O banco não guarda essa separação, e a revisão em `docs/arquitetura/revisao-informacao.html` (problema A) achou seis falhas.

A importação reescreve o nome que o aluno deu à disciplina (`apps/api/src/modules/sync/import.ts:71-78`) e recria a que ele apagou (`apps/api/src/modules/subjects/routes.ts:66`, `sync/import.ts:103`). Um trabalho que some do LEX continua "a fazer", porque a importação só insere e atualiza (`sync/import.ts:61-62`). Uma leitura antiga sobrescreve uma nova, porque a API ignora o `fetchedAt` da leitura. "Entregue" tem duas respostas: o ajuste `trabalho_pronto` tira o trabalho do plano (`apps/api/src/modules/plan/engine.ts:111`), e os lembretes olham só o status do LEX (`apps/web/src/lib/reminders.ts:36`). A projeção da média conta como restante todo trabalho sem nota, inclusive os vencidos há meses (`apps/api/src/modules/grades/calc.ts:25-28`). E "a fazer" está decidido em mais de dez pontos do código.

## Decisão

1. O LEX é dono de todo campo que lê (nome, professor, sala, trabalhos, prazos, status, notas). O aluno não edita esses campos. Ele anota por cima: apelido da disciplina, ocultar, peso do trabalho e "entreguei fora do LEX". Disciplina manual continua inteira do aluno.
2. Trabalho que some do LEX recebe a marca "saiu do LEX" (`leftLexAt`), deixa de entrar em qualquer contagem e aparece riscado por 30 dias. Depois é apagado, mas só se não tiver nota nem anotação do aluno.
3. Disciplina que sai do LEX (fim do semestre) nunca é apagada sozinha. Ela vai para "períodos anteriores", com as notas.
4. Uma leitura mais velha que a última importada é recusada, com 10 minutos de tolerância para relógio desajustado.
5. O ajuste `trabalho_pronto` é substituído pela anotação "entreguei fora do LEX" (`deliveredOutsideAt`), gravada no próprio trabalho.
6. Um trabalho a fazer vencido há mais de 7 dias ("antigo", termo que já existe em `packages/contracts/src/deadlines.ts`) conta como nota zero na projeção da média. Um trabalho que saiu do LEX não conta.
7. Valores derivados (a fazer, restante, entregue) são calculados na leitura por um módulo só, `packages/contracts/src/assignmentState.ts`, com `isInLex`, `isDelivered`, `isToDo`, `isStale`, `isActionable`, `openDeadlines`, `countsAsRemaining` e `assignmentState`. Nada disso é gravado.

## Consequências

A fase 2 precisa de migração: `official_name`, `alias`, `hidden_at` e `left_lex_at` em `subjects`; `delivered_outside_at` e `left_lex_at` em `assignments`; `fetched_at` em `sync_runs`. Os ajustes `trabalho_pronto` existentes viram `delivered_outside_at` e são removidos. "Excluir" disciplina do LEX vira "Ocultar", porque a excluída voltaria na importação seguinte.

Marcar o que sumiu só é seguro porque a leitura do LEX é tudo ou nada: se uma disciplina falha, a leitura inteira falha (`apps/scraper/src/browser/lex-collect.ts:62-65`, com `readCourse` dentro do laço e sem tratamento de erro). Um teste deve proteger essa propriedade.

O risco aceito é o professor esconder uma coluna no Blackboard, o que parece "saiu do LEX". Por isso o apagamento exige trabalho sem nota e sem anotação, e a leitura seguinte desfaz a marca.

## Alternativas descartadas

Deixar o aluno editar tudo e a importação respeitar as edições exigiria guardar, campo a campo, quem mexeu por último, e o LEX não poderia corrigir um erro seu. Apagar na hora o que sumiu faria uma leitura incompleta apagar trabalhos com nota; os 30 dias dão tempo de a leitura seguinte corrigir. Manter `trabalho_pronto` e ensinar os lembretes a lê-lo deixaria duas respostas para "entregue" e um ajuste cuja data de fim envelhece quando o LEX muda o prazo (`apps/api/src/modules/plan/adjustments.ts:38-40`).
