# Candidato 1 · Um módulo só para a Situação do aluno

| | |
|---|---|
| Veredito | Fazer agora |
| Viabilidade técnica | Alta |
| Esforço estimado | P (até 1 dia) para terminar o lado da API a partir do spike. Estimativa: supõe que o grupo aceite as mudanças de comportamento listadas em "Custos e riscos". Levar a mesma regra para o front é parte do candidato 6 (mais ~meio dia, estimativa) |
| Risco | Baixo: é só leitura, sem migração de banco, e os testes antigos do contexto do Tutor passaram sem mudar uma linha |
| Depende de | nenhum (os candidatos 2, 4 e 6 se apoiam nele) |
| Spike | módulo `situation/` criado a partir do `plan/snapshot.ts`, Tutor e Plano lendo dele, "hoje" único · API 324 passaram (1 pulado) · web 259 passaram · typecheck ok |

## Resumo

O relatório diz que "pendente" e "hoje" já significam coisas diferentes em cada leitor. Isso é verdade, mas não do jeito descrito: a diferença real de "pendente" é a **janela de datas** (cinco janelas diferentes), não "status vs. sem nota". Provei duas divergências com testes que falham no código atual e passam no spike: (1) com 8 trabalhos antigos esquecidos no LEX, o Tutor não vê o trabalho que vence amanhã, mas o Plano vê; (2) às 22h30 de domingo em São Paulo, `/stats/week` sem data devolve a semana seguinte, enquanto `/study-plan` diz que hoje é domingo. O spike transformou o `snapshot.ts` num módulo próprio, `apps/api/src/modules/situation/`, com uma leitura e regras puras, e migrou o Tutor. Recomendo fazer agora: o custo é pequeno e é a base dos candidatos 2, 4 e 6.

## O que existe hoje

Linhas no commit `d275458`.

**Quem lê a Situação.** Só dois leitores no servidor interpretam a situação inteira: o Tutor (`chat/study-context.ts:82-149`, SQL próprio) e o Plano (`plan/snapshot.ts:64-145`, a "primeira fatia" deste módulo). O relatório também conta `lessons/routes.ts`, `calendar/routes.ts` e `grades/routes.ts`. Essas rotas só listam linhas para uma tela ou um arquivo .ics. Elas não definem "pendente" nem "hoje" e não devem migrar. A projeção de notas já é uma função única (`grades/calc.ts:60`), usada pela rota e pelo snapshot: aí não há cópia.

**O turno do chat já lia o banco duas vezes.** `chat/routes.ts:136-137` chama `loadStudyData` e depois `studyPlanContext`, que chama `loadStudentSituation` de novo (`plan/repo.ts:58`). Com diagnóstico salvo, são 12 consultas por mensagem (medido, abaixo).

**"Pendente" (trabalho), definição por definição:**

| Leitor | Arquivo:linha | Regra |
|---|---|---|
| Tutor, texto da IA | `chat/study-context.ts:109-110` | status `pendente`, **sem limite de data**, os 8 de prazo mais antigo |
| Tutor, modo demonstração | `chat/study-context.ts:204` | status `pendente` e prazo ≥ hoje |
| Plano, prioridade | `plan/engine.ts:71` | status `pendente`, de hoje a hoje+14 |
| Plano, tarefas | `plan/engine.ts:156-159` | status `pendente`, de hoje−7 (`OVERDUE_LOOKBACK`, :35) a hoje+30 |
| Lembretes (front) | `web/lib/reminders.ts:26,30,45` | status `pendente`, de hoje−7 a hoje+3 |
| "Prazos próximos" (front) | `web/pages/Dashboard.tsx:124` | status `pendente`, **sem limite de data**, os 3 mais antigos |
| Selo "Em atraso" (front) | `web/components/items.tsx:50`, `GradesPanel.tsx:15` | status `pendente` e prazo < hoje |
| Projeção de notas | `grades/calc.ts:28` | `grade === null` ("restante") |

A última linha não é uma divergência: "sem nota" é outro conceito, e o contrato já explica isso (`packages/contracts/src/grades.ts:7`: "restante = sem nota (pendente ou entregue aguardando correção)"). O problema é usar a mesma palavra para os dois. A divergência real está nas janelas. O LEX marca como `pendente` todo trabalho sem entrega (`apps/scraper/src/adapters/blackboard.ts:79-83`), então trabalho que o aluno pulou fica "pendente" para sempre e ocupa as vagas do Tutor e do painel.

**"Hoje", definição por definição:**

| Onde | Arquivo:linha | Regra |
|---|---|---|
| Tutor | `chat/routes.ts:135` | data do cliente, senão data de São Paulo |
| Plano | `plan/routes.ts:46` | data do cliente, senão data de São Paulo |
| Semana (estatísticas) | `study/routes.ts:38` | data do cliente, senão **data UTC** |
| Data de conclusão do tópico | `plan/snapshot.ts:129` | sempre São Paulo (`APP_TIMEZONE`), mesmo com a data do cliente em outro fuso |
| Seed | `seed/demo.ts:23` | fuso do processo (UTC no Docker) |
| Front | `web/lib/dates.ts:14` | fuso do aparelho; enviado em `sse.ts:49`, `queries.ts:137,258` |

Correção ao relatório: o "hoje = UTC" da semana só acontece quando o cliente não manda `today`, e o front sempre manda (`queries.ts:137`). Hoje a tela não é afetada. O risco é para o próximo leitor que chamar sem data (uma ferramenta da IA, por exemplo). O servidor não sabe o fuso do aluno: não há coluna de fuso no banco (busca por `time_zone`/`timezone` em `apps/api/src`: nada fora de `lib/dates.ts`).

Outras correções: `Dashboard.tsx:73` (citado no relatório) é o cabeçalho do card "Plano de hoje"; a lógica de prazos está em `Dashboard.tsx:124`. E o Plano não "seria a 7ª cópia": ele já tem a sua (`snapshot.ts`).

## Proposta

Termos usados aqui. **Módulo**: uma pasta com uma responsabilidade. **Interface**: tudo o que quem chama precisa saber (tipos, regras, erros). **Seam**: o lugar onde a interface mora. **Adapter**: uma implementação que encaixa no seam. Um módulo é **profundo** quando a interface é pequena e esconde muito trabalho; **raso** quando a interface é quase do tamanho do que ela esconde. **Alavancagem**: o que quem chama ganha. **Localidade**: o que quem mantém ganha (mudar num lugar só).

**O módulo** (`apps/api/src/modules/situation/`; o seam é o `index.ts`):

```ts
// Leitura: 7 consultas fixas, só do próprio aluno, nunca lança erro por falta de dados.
export function loadStudentSituation(db: Db, userId: number, today: string): StudentSituation;

export interface StudentSituation {
  today: string;                       // AAAA-MM-DD, já resolvido por studentToday
  weeklyGoalMinutes: number;
  subjects: SituationSubject[];        // ordem: nome (sem caixa), id
  assignments: SituationAssignment[];  // todos, por prazo e id; cada um com `share` (% da média)
  lessons: SituationLesson[];          // de today−3 a today+14, por data e horário
}
// SituationSubject = { id, name, color, projection: GradeProjection, topics, materialFolders, recentMinutes }

// Regras puras (sem banco):
export const OVERDUE_WINDOW_DAYS = 7;
export function isOpenTopic(t: Pick<SituationTopic, 'status'>): boolean;        // pendente ou estudando
export function isToDo(a: Pick<SituationAssignment, 'status'>): boolean;        // "a fazer": status 'pendente'
export function isActionable(a: Pick<SituationAssignment, 'status' | 'dueDate'>, today: string): boolean;
export function actionableAssignments(s: StudentSituation): SituationAssignment[];
export function studentToday(clientDate: string | undefined, now: Date): string; // nunca UTC
```

Os leitores recebem o objeto e fazem o próprio recorte, de forma pura: o Plano com `buildPlan(situation, profile)` (já era assim), o Tutor com `studyDataFrom(situation, subjectId)` (novo).

**Por que uma função que devolve tudo, e não várias consultas pequenas.** Medi o custo com um script sobre o seed de demonstração (`seedDemo`, aluno com 4 disciplinas, 26 tópicos, 4 trabalhos, 8 aulas, 20 sessões; script fora do repositório, em `evidencias/c1/bench.mts`, contando chamadas a `db.prepare`):

| Medida (média de 2000 execuções) | Antes | Depois do spike |
|---|---|---|
| `loadStudentSituation`: consultas / tempo | 7 / 1458–1544 µs (2 execuções) | 7 / 249 µs |
| só o SQL dessas 7 consultas | 204 µs | 149 µs |
| `dateInZone`, uma chamada | 77 µs | 1,3 µs |
| turno do chat com diagnóstico (contexto + plano de hoje) | 12 / 2111–2324 µs | 8 / 837 µs |
| turno do chat sem diagnóstico, visão geral | 4+1 / ~180–245 µs | 7+1 / ~250 µs |
| mesmo aluno com +400 tópicos (200 concluídos), +400 trabalhos, +2000 sessões: situação / turno | 19006 µs / 21891 µs | 2787 µs / 8576 µs |

Achado inesperado: o custo do snapshot não era SQL. Cerca de 75% do tempo vinha de criar um `Intl.DateTimeFormat` novo a cada tópico concluído (`lib/dates.ts:37-39`). Guardar um formatador por fuso resolveu (está no spike). Essa correção vale sozinha, com ou sem o módulo. O ganho do módulo em si é ler o banco uma vez por turno: 12 → 8 consultas. Sem diagnóstico, o Tutor passa de 5 para 8 consultas, mas o tempo fica igual (~0,25 ms). Perto de uma resposta da IA (segundos), isso não pesa.

**Teste de deleção.** Se eu apagar o módulo, as 7 consultas, a projeção por disciplina, a conversão de fuso e as regras voltam para dois leitores (Tutor e Plano), e a divergência das janelas volta junto: ele é profundo. Se eu apagasse uma "consulta pequena" (por exemplo, `toDoAssignments(db, userId)`), o SQL dela voltaria igual para quem chama: seria raso.

**Seam e adapters.** Não criei uma interface de repositório, porque só haveria um adapter (SQLite) e um adapter só é um seam hipotético. O seam real é o próprio tipo `StudentSituation`: ele tem dois produtores, o SQLite em produção (com `:memory:` nos testes) e o objeto escrito à mão nos testes do motor (`test/plan-engine.test.ts:38-66`) e do Tutor (`test/situation.test.ts`). Com dois produtores, o seam já é real.

**Alternativas consideradas.**
- *Várias consultas focadas* (`openTopics`, `toDoAssignments`, `weekMinutes`...): cada leitor combinaria 4 a 6 chamadas, as definições ficariam espalhadas em cláusulas `where`, e testar exigiria banco. Não escolhi porque isso não acaba com a divergência: cada leitor escolheria a sua combinação.
- *A semana de estudo (`/stats/week`) dentro da Situação*: não migrei. A semana é um relatório de uma semana qualquer (a tela Progresso navega entre semanas, `Progress.tsx:239-240`), não "a situação agora". Só o "hoje" dela foi unificado.
- *Um endpoint `/api/situation` para o front*: não recomendo (ver "Custos e riscos", PWA).

## O que o spike provou

Commit local `09bd19a` no worktree; patch em `spikes/candidato-1.patch` (13 arquivos, +481/−98).

- `apps/api/src/modules/situation/load.ts`: o antigo `plan/snapshot.ts` movido (`git mv`). As aulas agora trazem `start`, `end` e `room`, porque o Tutor precisa delas.
- `situation/rules.ts`: as regras puras. `situation/index.ts`: o seam.
- `chat/study-context.ts`: `loadStudyData` virou um atalho de uma linha; o recorte é `studyDataFrom(situation, subjectId)`, puro. Na conversa de uma disciplina o Tutor ganhou uma linha "Notas: média atual…; precisa de média X nos N trabalho(s) sem nota", tirada da projeção que já estava na Situação: nenhuma consulta nova.
- `chat/routes.ts`: uma leitura da Situação por turno, usada pelo contexto e pelo plano de hoje (`plan/repo.ts`: `studyPlanContext` agora recebe a situação).
- `plan/engine.ts`: usa `isToDo`, `isActionable` e `isOpenTopic` no lugar das comparações soltas; `OVERDUE_LOOKBACK` saiu.
- `plan/routes.ts`, `study/routes.ts`: `studentToday` nos dois. `lib/dates.ts`: cache do formatador.

Testes. Primeiro escrevi `test/situation-drift.test.ts` contra o código antigo e os 2 testes falharam (saída em `evidencias/c1/red.txt`):
- Tutor: `expected '…' to contain 'Relatório final — prazo 2026-11-07 (amanhã), pendente'`; o bloco enviado à IA listava só "Lista antiga 1…8 (venceu há 59–66 dias)", enquanto o `/study-plan` do mesmo dia tinha o relatório.
- Semana: `expected '2026-11-09' to be '2026-11-02'` (o Plano disse `2026-11-08`, domingo).

Depois do spike os dois passam. `test/situation.test.ts` (9 testes) cobre a interface nova: isolamento entre alunos, janela das aulas, "sem nota" ≠ "a fazer", data de conclusão em São Paulo, **custo fixo de 7 consultas** com 600 linhas a mais, limites da janela de 7 dias, `studentToday`, o recorte do Tutor a partir de um objeto escrito à mão (sem banco), a linha de notas e "o turno do chat lê `assignments` uma vez só". Esse último eu não rodei contra o código antigo, porque ele importa o módulo novo. Pela leitura do código, o antigo faria 3 leituras de `assignments` (`study-context.ts:105,114` e `snapshot.ts:78`).

Os 3 testes de `loadStudyData` em `test/study-context.test.ts` passaram **sem alteração** com a implementação nova. Em `test/plan-engine.test.ts` mudaram o import e 2 objetos de aula (campos novos).

Comandos finais (no worktree):
- `cd apps/api && npx vitest run` → `Test Files 24 passed (24)`, `Tests 324 passed | 1 skipped (325)` (antes: 313 + 1 pulado; +11 testes novos).
- `cd apps/web && npx vitest run` → `Test Files 35 passed (35)`, `Tests 259 passed (259)`.
- `npm run typecheck` → saída 0.

O que o spike **não** provou: o front continua com as suas janelas (`reminders.ts`, `Dashboard.tsx:124`); não medi em produção nem com o banco em disco (só `:memory:`); não pus os minutos da semana no Tutor; não testei com aluno fora do fuso de São Paulo.

## Custos e riscos

- **Mudanças de comportamento** (todas no Tutor e na semana):
  1. o Tutor não vê mais trabalhos "pendentes" vencidos há mais de 7 dias;
  2. o Tutor só vê aulas até hoje+14 (antes, as 5 próximas sem limite). Nas férias ele pode ficar sem aulas no contexto;
  3. na visão geral, o desempate da ordem dos tópicos usa a posição dentro da disciplina e depois o nome (antes: `position` e `id`). O resultado é igual quando as posições são contínuas. A rota cria com `max + 1` (`topics/routes.ts:40`), mas apagar um tópico deixa um buraco, e aí a ordem entre disciplinas pode mudar um pouco;
  4. `/stats/week` sem `today` passa a usar a data de São Paulo. A tela não muda, porque sempre manda a data.
- **Produção** (`docs/deploy.md`): sem migração, sem variável nova, sem mudança no Docker. O better-sqlite3 é síncrono, então cada turno trava o processo por ~0,25 ms (seed) a ~8,6 ms (aluno com centenas de itens, onde o motor do plano é a maior parte). Com uma instância e poucos alunos, isso é aceitável.
- **Notas para o provedor de IA**: a linha "Notas:" manda a média e a nota necessária para o OpenRouter. O Tutor já mandava notas de trabalhos corrigidos (`study-context.ts:113-121`), então o tipo de dado não muda, mas é bom o grupo decidir isso de forma explícita (LGPD).
- **PWA e um endpoint para o front.** O service worker guarda cada GET de `/api` pela URL exata e usa essa cópia sem conexão (`web/src/pwa/sw.ts:60-74`, `routing.ts:36-45`). Os lembretes funcionam offline num dia novo porque a lista vem de `/api/assignments` (sem data na URL, `queries.ts:161`) e a urgência é calculada no aparelho com `todayLocal()`. Se a urgência viesse do servidor, ou a URL teria a data (sem conexão no dia seguinte: nada no cache) ou não teria (rótulos velhos, "vence amanhã" no dia do prazo). Isso já acontece hoje com `/study-plan?today=` e `/stats/week?…&today=`. Conclusão: **nada de endpoint de Situação para o front**. O que o front precisa é da mesma *regra*, como função pura no pacote `@edumind/contracts`, que os dois lados já importam.
- **Curva de aprendizado**: baixa. É um padrão só ("leia a Situação, recorte com função pura"), e o motor do Plano já seguia esse padrão.

## Como isso ajuda a IA no app

- **Tutor**: vê a projeção de notas (feito no spike) e os mesmos trabalhos que o Plano e os lembretes. Ler uma vez por turno também deixa barato pôr mais fatos no contexto, como os minutos da semana.
- **Plano de estudos (candidato 2)**: o motor já é puro sobre `StudentSituation`; agora as regras de "a fazer" e "hoje" são as mesmas do Tutor. Os testes do motor continuam sem banco.
- **Coach de trabalhos**: tudo o que ele precisa (prazo, peso na média, projeção, pastas de materiais) já está na Situação. Um recorte `assignmentCoachContext(situation, assignmentId)` seria uma função pura nova, sem SQL.
- **Ferramentas da IA (candidatos 3 e 4)**: uma ferramenta "ler situação" devolve um recorte do mesmo objeto, com `studentToday` resolvendo a data sem cair em UTC.
- **Cache de prompt**: o relatório pede dados estáveis antes de "Hoje é…". Com o recorte puro, mudar a ordem do bloco é uma mudança em `renderStudyContext`, sem tocar em SQL. Não fiz essa mudança.

## Plano em passos pequenos

Cada passo mantém os testes verdes e pode virar um commit (os passos 1 a 6 já estão no patch, mas podem ser aplicados um por um).

1. Cache do `Intl.DateTimeFormat` em `lib/dates.ts` (independente; é o maior ganho de tempo).
2. `git mv plan/snapshot.ts situation/load.ts` + `situation/index.ts`; ajustar imports. Sem mudar comportamento.
3. `situation/rules.ts` com testes; o motor do Plano passa a usá-las (mesma janela de 7 dias, sem mudar comportamento).
4. `studentToday` nas rotas do chat, do plano e da semana + o teste "domingo 22:30".
5. Tutor: `studyDataFrom` sobre a Situação, uma leitura por turno + o teste "8 trabalhos esquecidos".
6. Linha "Notas:" no Tutor (depois da decisão 3 abaixo).
7. (Candidato 6) Levar `OVERDUE_WINDOW_DAYS` e `isActionable` para `packages/contracts`; `reminders.ts` e `Dashboard.tsx:124` passam a usá-las, e "Prazos próximos" ganha a janela.
8. (Opcional) Minutos da semana na Situação, para o Tutor dizer "X de Y min nesta semana".

## Decisões para o grupo

1. **Até quando um trabalho "pendente" vencido ainda conta?** Recomendo 7 dias para todos (Tutor, Plano, lembretes, painel), como lembretes e Plano já fazem. Os mais antigos podem virar uma linha de contagem depois, se fizer falta.
2. **Dois nomes para duas coisas.** Recomendo "a fazer" (status `pendente`) e "aguardando nota" (entregue sem nota) na tela e no prompt, e reservar "pendente" para o status do LEX.
3. **Mandar a projeção de notas para a IA?** Recomendo sim: o Tutor já recebe notas, e "quanto preciso tirar" é uma pergunta típica do aluno. Registrar a decisão por causa da LGPD.
4. **Guardar o fuso do aluno?** Recomendo não agora: a data vem do aparelho e, sem ela, vale São Paulo. Rever se entrar aluno de outro fuso (Manaus, Acre).
5. **Um endpoint de Situação para o front?** Recomendo não, por causa do modo offline do PWA. Compartilhar a regra pelo pacote de contratos.
6. **Uma função que devolve tudo ou consultas pequenas?** Recomendo uma função: 7 consultas fixas, ~0,25 ms no seed.

## Recomendação

Fazer agora, começando pelos passos 1 a 5 (já prontos no patch). O módulo é profundo: uma leitura e cinco regras puras escondem 7 consultas, a projeção e o fuso. Ele corrige duas divergências reais, provadas por testes que falhavam, e deixa o turno do chat mais barato (12 → 8 consultas; ~2,2 ms → ~0,8 ms no seed). O relatório exagerou em dois pontos: "pendente = sem nota" não é divergência, e o "hoje = UTC" não atinge a tela atual. Mesmo assim, a proposta se sustenta pelas janelas de "pendente" e pelo custo. O front fica para o candidato 6, com a regra no pacote de contratos e não num endpoint.
