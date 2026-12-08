# Candidato 6 · Regras de domínio recalculadas no front

| | |
|---|---|
| Veredito | Fazer agora (só a parte de prazos e de limites; a parte de "progresso" não precisa ser feita) |
| Viabilidade técnica | Alta |
| Esforço estimado | P (até 1 dia). Estimativa: o núcleo já está no spike; faltam uns 10 pontos de chamada e duas decisões do grupo |
| Risco | Baixo: são funções puras com teste de tabela, e a única mudança de comportamento (prazos vencidos há mais de 7 dias saem do painel e do Tutor) está coberta por teste |
| Depende de | nenhum (o candidato 1 passa a usar estas funções, não o contrário) |
| Spike | regras de prazo puras em `packages/contracts/src/deadlines.ts`, usadas por lembretes e painel (web) e por Tutor e plano (API) · API 332 passaram, 1 pulado · web 260 passaram · typecheck ok |

## Resumo

O relatório diz que urgência de prazo, progresso e limites de formulário são calculados duas vezes, no front e no servidor. Conferi cada caso. O rótulo do prazo e o progresso não discordam hoje. A regra que discorda é outra, que o relatório não viu: **quais prazos contam**. Lembretes e plano cortam trabalhos vencidos há mais de 7 dias; o Tutor e o card "Prazos próximos" não cortam nada e mostram os mais antigos primeiro. Com trabalhos "Em atraso" vindos do LEX, o Tutor e o painel deixam de mostrar o que vence amanhã. Provei isso com 3 testes que falham no código atual e passam depois do spike. Também achei dois limites de formulário que discordam do contrato. Recomendo pôr as regras como **funções puras em `packages/contracts`**, chamadas dos dois lados, e não mandar a urgência pronta do servidor, porque o app funciona sem conexão (PWA).

## O que existe hoje

Termos: **regra de domínio** é uma decisão do negócio (ex.: "atrasado há mais de 7 dias não vira lembrete"). **Contrato** é o pacote `packages/contracts`, que o front e a API já importam.

**Correções ao relatório.** Os números de linha do relatório são do commit anterior (`be34d8d`): conferi com `git show be34d8d:<arquivo>`. Em `d275458`:
- O `dueLabel` saiu de `study-context.ts:65-71` e foi para `apps/api/src/lib/dates.ts:53-59`. Hoje `study-context.ts:65-71` são as constantes `MAX_*` e `clean()`. O motor do plano virou mais um usuário: `engine.ts:80,264,332,359,362`.
- `Dashboard.tsx:21-26,73,158` hoje são `:22-27` (progresso da disciplina), `:124` (`dueSoon`) e `:211` (razão da meta semanal).
- `Progress.tsx:145,202,256` e `GradesPanel.tsx:15,73` estão certos.
- "Progresso calculado de novo no servidor" está exagerado: o servidor devolve contagens, não porcentagem (linha 6 da tabela).

**Inventário** (em `d275458`; `web/` e `api/` = `apps/web/` e `apps/api/`; arquivos do contrato em `packages/contracts/src/`):

| # | Regra | Front | Servidor / contrato | Discordam hoje? |
|---|---|---|---|---|
| 1 | Quais prazos contam (janela) | `web/src/lib/reminders.ts:13-14,25-32` (atraso até 7 dias, "em breve" até 3); `web/src/pages/Dashboard.tsx:124` (sem janela: todos os pendentes, mais antigos primeiro, 3 primeiros) | `api/src/modules/plan/engine.ts:35,155-160` (atraso até 7, futuro até 30); `api/src/modules/chat/study-context.ts:105-112` (sem janela: 8 pendentes mais antigos) e `:204` (`nextDue` só entre esses 8) | **Sim, provado** |
| 2 | Rótulo do prazo | `reminders.ts:34-39` ("vence amanhã"); `web/src/lib/dates.ts:65-71` `relativeDay` ("ontem", "há 2 dias"), usado em `components/items.tsx:59` e `GradesPanel.tsx:23` | `api/src/lib/dates.ts:53-59` `dueLabel` ("amanhã", "venceu ontem") | Não no número de dias. Só a redação muda, de propósito |
| 3 | Conta de dias entre datas | `web/src/lib/dates.ts:30-34` (Date local) | `api/src/lib/dates.ts:42-44` (UTC) | Não: 0 diferenças em 27.600 pares de datas de 2026, em 5 fusos (script abaixo) |
| 4 | "Em atraso" | `items.tsx:50`, `GradesPanel.tsx:15` | `engine.ts:157` | Não |
| 5 | Limiar "em breve" = 3 dias | `reminders.ts:13` | `engine.ts:75` (pontuação 3/7) | Não (mesmo número, copiado) |
| 6 | Progresso da disciplina | `web/src/lib/subject.ts:4-6` (já centralizado; usado em Dashboard, Subjects, SubjectDetail) | `api/src/modules/study/routes.ts:67-69` (concluída = tem tópicos e todos feitos); `study-context.ts:164` (contagem) | Não. O servidor não calcula % |
| 7 | % da meta semanal | `Dashboard.tsx:211`, `Progress.tsx:256` | nenhum | Não há cópia no servidor |
| 8 | % do peso com nota | `GradesPanel.tsx:73` | nenhum (`grades/calc.ts:80` calcula outro número) | Não é duplicação |
| 9 | Minutos da sessão, registro manual | `Progress.tsx:145` (720 fixo no código) | contrato `common.ts:36`, `study.ts:49` | Não hoje (número copiado) |
| 10 | Minutos da sessão, cronômetro | `Progress.tsx:65` (sem teto) | 720 | **Sim, provado** |
| 11 | Meta semanal | `Progress.tsx:202` (0,5 a 100 h) | contrato `auth.ts:45` (30 a 10.080 min = 0,5 a 168 h) | **Sim, provado** |
| 12 | Peso / média desejada / tamanho da mensagem | `GradesPanel.tsx:36-38`, `:84-86`; `pages/Tutor.tsx:324` | contrato `grades.ts:54,57`; `subjects.ts:36`; `common.ts:37` | Não (números copiados) |
| 13 | "Hoje" | `web/src/lib/dates.ts:14`, enviado em `lib/sse.ts:49`, `lib/queries.ts:137,258` | sem `today`: `chat/routes.ts:135` e `plan/routes.ts:46` usam São Paulo; `study/routes.ts:38` usa UTC | Não no uso do app (o front sempre manda a data). A diferença é servidor contra servidor: assunto do candidato 1 |

Os outros formulários já validam pelo contrato: `SubjectFormModal.tsx:23`, `GoalFormModal.tsx:18`, `Login.tsx:134`, `Register.tsx:23`, `StudyDiagnostic.tsx:80`. `Progress.tsx` é a exceção, e não tem nenhum teste (`grep -rln ProgressPage apps/web/src` só acha `App.tsx` e `Progress.tsx`).

**Por que a regra 1 importa.** O LEX transforma "Em atraso" e "Não enviado" em `pendente` (`apps/scraper/src/normalize.ts:46-58`; `adapters/blackboard.ts:20,82`). Um trabalho perdido fica pendente para sempre. Bastam 3 desses para sumir o próximo prazo do card "Prazos próximos" e 8 para sumir do Tutor.

**Provas, rodadas no código de `d275458`** (testes do spike com os arquivos de `src` voltados ao original via `git stash`):
- `apps/api/test/deadlines.test.ts`, "8 trabalhos perdidos há 2 meses…": o plano tem a tarefa da "Prova final" (passa), o Tutor não (`expected [ 'Lista antiga 1', …(7) ] to deeply equal [ 'Prova final' ]`).
- Mesmo arquivo, "na borda dos 7 dias…": o plano cria "Resolver o trabalho atrasado — Atrasado 7", o Tutor não o vê (`to include 'Atrasado 7'` falha).
- `apps/web/src/pages/Dashboard.test.tsx`, "prazos próximos e lembretes concordam…": na mesma tela, "Lembretes" mostra "Lista de SQL" e "Prazos próximos" não (`Unable to find an element with the text: Lista de SQL`).
- Limites: `evidencias/c6/Progress.limits.test.tsx` (fica fora do patch; para rodar, copie para `apps/web/src/pages/`). Resultado: `minutos enviados = 780 | LIMITS.studyMinutesMax = 720 | contrato aceita? false` (a API responde 422 por `api/src/lib/http.ts:13`) e `contrato aceita 120 h? true`, enquanto o front mostra "Informe entre 0,5 e 100 horas por semana.". Os 2 testes passaram, ou seja, as duas divergências existem.
- Fuso: `evidencias/c6/diffdays-tz.mjs` com `TZ=America/Sao_Paulo`, `America/New_York`, `Europe/Lisbon`, `Australia/Sydney`, `Pacific/Apia`: `divergências=0` em todos.

## Proposta

Vocabulário: **módulo** é um pedaço de código com uma **interface** (tudo o que quem chama precisa saber) e uma **implementação** (o resto). Um módulo é **profundo** quando a interface é pequena e esconde muita coisa, e **raso** quando quase não esconde nada. O **seam** é o lugar onde a interface mora. **Adapter** é o que se encaixa no seam. **Alavancagem** é o que quem chama ganha; **localidade** é o que quem mantém ganha (mudar num lugar só).

**Módulo:** `packages/contracts/src/deadlines.ts` (no spike). Não faz I/O e não lê relógio. Por isso não tem adapter: o seam é a própria fronteira do pacote, que o front e a API já importam.

```ts
export const DEADLINE_OVERDUE_DAYS = 7;
export const DEADLINE_SOON_DAYS = 3;
export type DeadlineUrgency = 'stale' | 'overdue' | 'today' | 'tomorrow' | 'soon' | 'later';
export interface Deadline { daysLeft: number; urgency: DeadlineUrgency; label: string }

export function daysUntil(dueDate: string, today: string): number;   // aritmética de calendário em UTC: igual em qualquer fuso
export function deadlineUrgency(daysLeft: number): DeadlineUrgency;
export function dueLabel(daysLeft: number): string;                  // "hoje", "amanhã", "em 3 dias", "venceu ontem", "venceu há 2 dias"
export function describeDeadline(dueDate: string, today: string): Deadline;
/** Pendentes, futuros ou atrasados há até 7 dias, do prazo mais próximo ao mais distante. */
export function openDeadlines<T extends { status: string; dueDate: string }>(items: readonly T[], today: string): T[];
```

Invariante: `today` é sempre parâmetro. O front passa `todayLocal()`; a API passa a data que o front mandou.

**Teste de exclusão** (apagar o módulo: a complexidade some ou volta em N lugares?). Se `deadlines.ts` for apagado, a janela e o rótulo voltam para 4 lugares (lembretes, painel, Tutor, plano). Foi assim que nasceram: lembretes e Tutor surgiram no mesmo commit `1dbe62f`, e duas das quatro cópias já divergiram. O módulo se paga.

**Alternativa principal: o servidor calcula e manda pronto** (o que o relatório propôs: a "Situação do aluno" devolve a urgência).

| Critério | Servidor manda a urgência pronta | Função pura no contrato (recomendada) |
|---|---|---|
| Sem conexão (PWA) | O service worker guarda respostas GET por URL completa, com a query (`web/src/pwa/sw.ts:65`, sem `ignoreSearch`). Se a URL tiver `?today=`, no dia seguinte offline não há resposta guardada; é o que já acontece com `/study-plan?today=` (`queries.ts:255-258`). Sem `today` na URL, o rótulo fica velho ("vence amanhã" no próprio dia) | `/api/assignments` não tem `today` (`queries.ts:160-161`). O aparelho guarda as datas cruas e calcula com a data local: lembretes certos mesmo offline e em dia novo |
| Tela aberta na virada do dia | `refetchOnWindowFocus: false`, `staleTime: 15s` (`app/providers.tsx:13`): o rótulo do servidor só muda quando a consulta refaz | recalcula a cada renderização |
| Fuso | o servidor precisa receber `today` (já recebe em chat, plano e semana) | `today` é parâmetro explícito; a conta de dias não depende de fuso |
| Testes | precisam de banco e HTTP; o front só testa JSON falso, que pode trazer uma urgência que o servidor nunca daria | tabela pura, roda em milissegundos (17 testes em `deadlines.test.ts`) |
| Tutor e plano | natural | a API chama a mesma função (o spike já faz em `study-context` e `engine`) |
| Contrato | `assignmentSchema` ganha campos derivados; fakes dos testes mudam | nenhum schema muda |

O servidor calcular só vence para dados que exigem o banco (projeção de notas, minutos da semana). Isso é o candidato 1. As duas ideias se completam: a "Situação do aluno" carrega os dados e chama estas funções para o Tutor, e o front chama as mesmas funções para as telas.

**Segunda alternativa: um pacote novo `packages/domain`.** O nome seria mais honesto ("contracts" sugere só formatos). Para um arquivo, porém, custa um workspace, um `package.json` e um `tsconfig` a mais. Fico com `contracts` até haver 3 ou 4 arquivos de regras. Já existe precedente: `PLAN_HORIZON_DAYS`, `GRADE_MAX` e `LIMITS` moram lá.

## O que o spike provou

Arquivos (patch: `spikes/candidato-6.patch`, 9 arquivos, +210/−52, commit local `4def4a5` em `spike/candidato-6`):
- novo `packages/contracts/src/deadlines.ts` e export em `index.ts`;
- web: `lib/reminders.ts` usa `deadlineUrgency`/`dueLabel` (mesmo comportamento; os testes antigos de `reminders.test.ts` passam sem mudança); `pages/Dashboard.tsx:124` usa `openDeadlines`;
- API: `lib/dates.ts` perde o `dueLabel`; `chat/study-context.ts` seleciona com `openDeadlines` e rotula com `describeDeadline`; `plan/engine.ts` usa `describeDeadline` na janela de atraso (sem `OVERDUE_LOOKBACK`) e nos 5 rótulos;
- testes: `apps/api/test/deadlines.test.ts` (17 de regra pura + 2 de concordância Tutor × plano) e 1 teste novo em `Dashboard.test.tsx`.

Comandos e resultados:
- `cd apps/api && npx vitest run` → `Test Files 23 passed (23)`, `Tests 332 passed | 1 skipped (333)` (antes: 313 + 1 pulado; +19 novos).
- `cd apps/web && npx vitest run` → `Test Files 35 passed (35)`, `Tests 260 passed (260)` (antes: 259; +1 novo).
- `npm run typecheck` → exit 0, nenhum `error TS`.
- Os 3 testes de concordância falham no código original (ver "Provas") e passam com o spike.

O que ele **não** provou:
- Não migrou `relativeDay` (`items.tsx:59`, `GradesPanel.tsx:23`), o "Em atraso" (`items.tsx:50`, `GradesPanel.tsx:15`) nem a pontuação `engine.ts:75`.
- Não mexeu nos limites (linhas 9 a 12): só provou as divergências.
- Não rodei o app offline nem o e2e (portas compartilhadas). O argumento do PWA vem da leitura de `sw.ts`, `routing.ts` e `queries.ts`.
- A consulta de pendentes do Tutor perdeu o `limit` do SQL: carrega todos os pendentes do aluno e filtra em TypeScript. O plano já faz igual (`plan/snapshot.ts:78-80`). Não medi o tempo.

## Custos e riscos

- **Produção** (`docs/deploy.md`): nada muda. A API roda TypeScript direto com `tsx` (`apps/api/package.json`, script `start`) e o Vite empacota o contrato. Sem dependência nova e sem migração de banco.
- **Mudança visível:** trabalhos vencidos há mais de 7 dias saem de "Prazos próximos" e do contexto do Tutor. Continuam na tela de Aulas (`pages/Lessons.tsx:108-110`). O plano e os lembretes já agiam assim.
- **Testes que mudam:** nenhum teste antigo precisou mudar.
- **Risco de desenho:** o contrato vira "formatos + regras". Precisa de uma regra escrita do que entra lá: funções puras, sem I/O, usadas pelos dois lados.
- **Testes do contrato** moram em `apps/api/test` (precedente: `contracts.test.ts`), porque `packages/contracts` não tem runner de testes. Dá para adicionar o vitest, que já está em `node_modules/.bin`.
- **Curva de aprendizado:** baixa. São funções de 1 a 5 linhas.

## Como isso ajuda a IA no app

- O Tutor passa a ver os mesmos prazos que a tela. Antes, com trabalhos antigos pendentes, ele falava de listas de setembro e não sabia da prova de amanhã. O Tutor de demonstração também não achava o próximo prazo (`summarizeStudy`, `study-context.ts:204`, devolvia `nextDue: null`; o teste novo cobre isso).
- O plano, o Tutor e os lembretes usam o mesmo texto ("amanhã", "venceu há 2 dias"), então a frase da IA bate com o selo da tela.
- `DeadlineUrgency` é um tipo do contrato. O coach de trabalhos e uma futura ferramenta "propor ajuste" podem receber e devolver urgência tipada, em vez de texto livre.
- A "Situação do aluno" (candidato 1) fica menor: chama `describeDeadline`/`openDeadlines` em vez de criar a 5ª cópia.

## Plano em passos pequenos

1. Spike: `deadlines.ts`, lembretes, painel, Tutor e plano, com testes (já feito; um commit).
2. `items.tsx:50,59` e `GradesPanel.tsx:15,23` passam a usar `describeDeadline` (depois da decisão 4). Hoje nenhum teste confere esse texto (`grep` por "ontem"/"há " nos testes da web não acha asserção), então vale escrever um.
3. `engine.ts:75`: a pontuação usa `deadlineUrgency` para o degrau de 3 dias.
4. `LIMITS.weeklyGoalMinutesMin/Max` em `common.ts`, usado por `auth.ts:45` e `Progress.tsx:202` (decisão 2). Primeiro teste de `ProgressPage`.
5. `Progress.tsx:145` valida com `studySessionInputSchema`, como já fazem os outros formulários.
6. Cronômetro (`Progress.tsx:65`): tratar sessões acima de `LIMITS.studyMinutesMax` (decisão 3), com teste.
7. `GradesPanel.tsx:38,86` usa `WEIGHT_MAX`/`GRADE_MAX`; `Tutor.tsx:324` usa `LIMITS.chatMessageMax`.
8. Opcional: vitest em `packages/contracts` e mover para lá os 17 testes puros.

Cada passo mantém os testes verdes e vira um commit.

## Decisões para o grupo

1. **Trabalho vencido há mais de 7 dias deve sumir do painel e do Tutor?** Recomendo que sim (como já fazem lembretes e plano). Mais tarde, o Tutor pode receber só uma contagem ("3 trabalhos antigos ainda constam como pendentes") para sugerir marcar como entregue.
2. **Meta semanal máxima: 100 h (front) ou 168 h (contrato)?** Recomendo um valor só, em `LIMITS`. Sugiro 100 h: ninguém estuda 168 h por semana. Valores já gravados não são afetados, porque o schema só valida a entrada.
3. **Cronômetro esquecido por mais de 12 h:** recomendo abrir o "Registrar manualmente" já com 720 min, para o aluno corrigir. Hoje aparece um erro e o tempo fica preso no aparelho.
4. **Um texto só para prazo?** Recomendo `dueLabel` ("venceu há 2 dias") para trabalhos pendentes e `relativeDay` ("há 2 dias") só para o que não é prazo.
5. **Regras compartilhadas em `contracts` ou num pacote novo?** Recomendo `contracts/src/<regra>.ts` agora e um pacote novo só com 3 ou 4 arquivos de regra.

## Recomendação

Fazer agora, sozinho e pequeno, sem esperar o candidato 1. O que vale a pena: a janela e o rótulo de prazo (spike pronto, corrige um defeito real do Tutor e do painel) e os limites de `Progress.tsx` (duas divergências provadas). O que não vale: mover "progresso" e porcentagens, porque o servidor não tem cópia delas, e mandar a urgência pronta do servidor para o front, porque piora o uso sem conexão. O candidato 1 deve chamar estas funções puras, não substituí-las.
