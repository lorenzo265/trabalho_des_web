# Candidato 7 · Custo para ligar um módulo novo

| | |
|---|---|
| Veredito | Não fazer agora (o "módulo que se descreve"). Aplicar já as três proteções de migração do spike. |
| Viabilidade técnica | Alta |
| Esforço estimado | P. O spike já é a mudança inteira (6 arquivos, +158 −16). Estimativa: meio dia para revisar e fazer o merge, supondo que o grupo aceite a cópia automática do banco no volume. |
| Risco | Baixo: só muda o caminho que abre o banco, coberto por 6 testes novos; o que sobra é o volume acumular cópias. |
| Depende de | nenhum |
| Spike | proteções de migração em `db.ts` + `test/migrations.test.ts` · API 319 passaram, 1 pulado · web 259 passaram · typecheck ok |

## Resumo

O relatório diz que cada módulo novo mexe em 8 arquivos, que o `Ctx` entrega tudo a todos e que a ordem das migrações gera conflito entre branches. Medi no histórico do git. Os 8 arquivos só aparecem nos módulos que trouxeram um serviço externo (Google, fila dos materiais). O módulo mais recente (plano, `d275458`) precisou de 5, e 2 deles eram só um número fixo nos testes. Em nenhum dos 15 merges os dois lados tinham migração, e quando simulei duas branches com a migração 008 o git acusou conflito na hora. Um framework de módulos não se paga agora. O risco real que encontrei é outro: uma migração que refaz uma tabela apaga em cascata os dados filhos, sem dar erro. O spike corrige isso, confere a lista de migrações num teste e grava uma cópia do banco antes de migrar.

## O que existe hoje

**Como um módulo se liga ao app** (tudo no commit `d275458`):

- Rotas: cada módulo exporta `xRoutes(ctx)`. `app.ts` importa (`app.ts:13-31`) e liga com `api.use(...)` (`app.ts:98-115`). São 16 fábricas de rota.
- `Ctx` (o objeto de dependências entregue a cada rota): montado em `app.ts:45-72`, tipo em `context.ts:36-55`, 13 campos. `AppDeps` (o que os testes podem trocar) em `context.ts:25-33`.
- Migração = arquivo `.sql` que muda o esquema do banco. A lista fica em `db/db.ts:8`. `migrate()` (`db.ts:11-20`) aplica a partir de `user_version`, um número que o SQLite guarda no próprio arquivo e que aqui quer dizer "quantas migrações já rodaram". Cada migração roda numa transação (se der erro, nada é gravado).
- Tipos de linha e conversores centrais: `db/rows.ts` (13 interfaces) e `lib/mappers.ts` (13 funções).
- Testes: `makeApp` em `test/helpers.ts:51-63`; a versão do banco está fixa em `test/db.test.ts:24` e `test/grades.test.ts:241` (`toBe(7)`).

As linhas citadas pelo relatório conferem: `context.ts:25-55`, `db.ts:8`, `helpers.ts:51-63`. `app.ts:44-116` está quase certo (o `Ctx` vai de 45 a 72 e o `use()` de 98 a 115).

**Arquivos tocados só para ligar cada módulo.** Comando: `git show --numstat <sha> -- <arquivos de ligação>`. Conta só a API e o `packages/contracts`.

| Módulo (commit) | app.ts | db.ts | contracts/index | context.ts | config.ts | helpers.ts | rows + mappers | versão fixa nos testes | Arquivos |
|---|---|---|---|---|---|---|---|---|---|
| notas, novidades, calendário (`1dbe62f`, 3 módulos) | +6 | 1 linha | +2 | – | – | – | 2 | – | 5 para os 3 |
| sessão do LEX (`7abe951` + `941ef2c`) | +34 −2 (*) | 1 linha | +1 | +5 | +16 | – | – | 1 | 6 |
| login Google (`02300e9`) | +14 −1 | 1 linha | – | +5 | +37 | +3 −2 | 2 | 1 | 8 |
| materiais (`9c51ef6`) | +7 | 1 linha | +1 | +3 | +14 −2 | – | 2 | 2 | 9 |
| plano (`d275458`) | +2 | 1 linha | +1 | – | – | – | – | 2 | 5 |

(*) inclui a função `serveWeb`, que não é ligação do módulo.

O que a tabela mostra:

- "8 lugares" vale para Google e materiais. Os dois trouxeram um serviço novo com variável de ambiente (cliente do Google, fila de extração de texto). `context.ts`, `config.ts` e `helpers.ts` são o seam desse serviço (seam = o ponto onde o teste troca o serviço real por um falso). Qualquer framework continuaria precisando desse ponto.
- O plano, que é o tipo de módulo que a IA vai trazer, ligou-se com 4 linhas de código (`app.ts` +2, `db.ts` 1, `contracts` 1) mais o número fixo em 2 testes.
- O plano não usou `rows.ts` nem `mappers.ts`: o tipo da linha fica no próprio módulo (`plan/repo.ts:16`). A localidade (o que quem mantém ganha) já melhora sem framework.
- No front (fora do relatório), uma página nova toca `App.tsx`, `AppShell.tsx`, `help.ts` e `test/utils.tsx` (plano: 5 arquivos; materiais: 1).

**Ctx: quem usa o quê.** Contagem de `ctx.campo` e de desestruturação nos 16 arquivos de rota:

- `db` 16 · `now` 14 · `config` 7 · `clock` 4 · `limiters` 4 · `access` 3 (+ `middleware/auth.ts`) · `secrets` 2.
- `llm`, `scrape`, `google`, `materials`, `activeStreams`, `pendingSyncs`: 1 módulo cada.

"Entrega tudo a todos" é verdade, mas não achei problema causado por isso:

- Nenhum teste monta um `Ctx` à mão (`grep -rn "\bCtx\b" apps/api/test` → 0 linhas). Os 16 arquivos de teste que sobem o app passam por `makeApp`.
- A suíte da API roda 319 testes com o app inteiro em SQLite `:memory:` em cerca de 13 s.
- Lógica pura já é testada sem `Ctx` (`plan/engine.ts` em `test/plan-engine.test.ts`).
- O custo que existe: `context.ts` importa tipos de 4 módulos (`context.ts:5-8`) e mudou em 5 dos 48 commits.

**Migrações e branches.**

- São 7 arquivos. Cada um foi criado num commit e nunca mais editado (`git log -- <arquivo>`: 1 commit cada).
- Nos 15 merges da história, nenhum teve mudança em `db/` dos dois lados (`git merge-base` + `git diff --name-only` em cada merge). Conflito de numeração nunca aconteceu.
- Simulação em branches descartáveis no meu worktree. A e B partem de `d275458` e cada uma cria uma migração 008:
  1. `git merge`: conflito em `db.ts:8`, porque a lista é uma linha só. A troca de 7 para 8 nos testes entra sem conflito (a mudança é igual dos dois lados).
  2. Resolvido mantendo as duas: `db.test` e `grades.test` falham com `expected 9 to be 8`. O número fixo serve de alarme, por acaso.
  3. Banco local de quem rodou a branch B, aberto com o código resolvido: `table coach_feedback already exists`. A 008 de A nunca roda. A saída é apagar o banco local.
  4. Produção na versão 8 com A, e o merge chega com a ordem trocada (B antes de A): o app não sobe (`table tutor_turns already exists`). A transação é desfeita, `user_version` continua 8 e os dados ficam. O app fica fora do ar até alguém corrigir.
  5. Resolvido com "fico com a minha" (só A na lista, arquivo de B na pasta): os testes antigos passariam, porque a lista tem 8 itens e o número fixo é 8. A 008 de B nunca rodaria.
- Nenhuma migração usa `if not exists` (`grep -i` → 0). Por isso, aplicar duas vezes dá erro alto em vez de pular calado.

**O risco que o relatório não viu: migração que refaz tabela.**

- `openDb` liga as chaves estrangeiras (`db.ts:39`) antes de migrar (`db.ts:42`). Chave estrangeira (FK) é a coluna que aponta para uma linha de outra tabela; com `on delete cascade`, apagar a linha "pai" apaga as "filhas".
- No SQLite, mudar um CHECK (a regra que limita os valores de uma coluna, como `role in ('user','assistant')` em `schema.sql:115`) exige refazer a tabela: criar outra, copiar, `drop table` na velha, renomear.
- Com as FKs ligadas, o `drop table` apaga as linhas antes e dispara as cascatas. Simulei refazer `subjects` num banco com 1 disciplina, 1 tópico e 1 trabalho. A migração "deu certo" (`user_version` 8) e sobraram 1 disciplina, 0 tópicos e 0 trabalhos. Nenhum erro.
- Pais com cascata hoje: `users` (12 FKs), `subjects` (8), `chat_threads` (1); `sessions` e `sync_runs` têm FKs com `set null`. Refazer `users` (para mudar `role` ou `level`, `schema.sql:10-11`) apagaria os dados de todos os alunos. Refazer `chat_messages`, `assignments` ou `change_events` é seguro hoje, porque nenhuma tabela aponta para elas.

**Produção (`docs/deploy.md`).**

- Uma instância, SQLite em `/data` num volume (`deploy.md:30`, `deploy.md:70`). O Railway faz deploy a cada push na `main` (`deploy.md:76`) e a API migra ao subir (`server.ts:18` → `openDb`).
- Migração com erro: a transação é desfeita, o app não sobe e o healthcheck falha. Com volume, o Railway não mantém a versão velha no ar (`deploy.md:118`), então fica fora do ar até a correção. Os dados ficam intactos.
- Migração que "dá certo" mas estraga dados (o caso da cascata): não há volta. Não existe migração para trás, e o backup de `deploy.md:155-163` é manual e escrito para `docker compose`, não para o Railway.
- Voltar ao deploy anterior no Railway funciona enquanto as migrações só acrescentarem coisas: o código velho vê um `user_version` maior e não faz nada (`db.ts:13`).

## Proposta

**O que o relatório propõe, e eu não faria agora:**

```ts
// modules/module.ts
export interface ApiModule {
  name: string;
  routes(ctx: Ctx): Router;
  migrations?: readonly string[];   // .sql na pasta do módulo
  needs?: readonly (keyof Ctx)[];   // dependências declaradas
}
// app.ts
const MODULES: readonly ApiModule[] = [auth, google, admin, subjects /* … */, plan];
api.use(...MODULES.map((m) => m.routes(ctx)));
```

Teste da deleção: se eu apagar `ApiModule`, a complexidade não reaparece em vários lugares; volta a ser 2 linhas por módulo em `app.ts`. É um módulo raso (a interface é quase do tamanho da implementação). A alavancagem para quem chama é perto de zero. A localidade melhora pouco, porque a ligação que dá trabalho (o serviço novo no `Ctx` e o falso nos testes) continua fora do módulo. Migrações por módulo piorariam: `materials` aponta para `users` e `subjects` (`006-materials.sql:5-6`), então a ordem entre módulos importa e pediria um grafo de dependências.

**O que proponho: três proteções no módulo de migrações.** O seam é `migrate()`/`openDb()` em `db.ts`: todo banco (testes, seed, produção) passa por ali. A interface por fora quase não muda:

```ts
export const MIGRATIONS: readonly string[];                          // agora exportada
export function migrate(db: Db, files?: readonly string[]): void;   // `files` só para testes
export function openDb(path: string): Db;                           // igual
```

O que quem mexe precisa saber (fica no comentário de `db.ts`):

- Só se acrescenta no fim; o número do arquivo é a posição; arquivo que chegou na `main` não muda de nome, conteúdo nem lugar.
- Cada migração roda numa transação com as FKs desligadas. No fim, `PRAGMA foreign_key_check` (lista as referências quebradas) tem de voltar vazio; senão a migração é desfeita e o erro diz o arquivo.
- Banco em arquivo com migração pendente ganha antes uma cópia `<arquivo>.antes-da-vN`, feita com `VACUUM INTO` (comando do SQLite que grava uma cópia consistente num arquivo novo).

Desligar as FKs e checar no fim é o procedimento que a documentação do SQLite indica para refazer tabela.

**Alternativas consideradas:**

- Ler a pasta (`readdirSync`) em vez de manter a lista: tira 1 linha por migração, mas some o conflito do git em `db.ts:8`, que hoje é o alarme mais barato. Não.
- Tabela com o nome de cada migração aplicada (como fazem knex e umzug): pegaria ordem trocada em produção na hora de subir. Custa uma tabela nova em produção e preencher os nomes das 7 antigas. Só vale se o grupo passar a ter várias branches com migração ao mesmo tempo.
- `Ctx` enxuto sem framework: `subjectRoutes(ctx: Pick<Ctx, 'db' | 'now' | 'config'>)`. `app.ts` não muda (o `Ctx` inteiro satisfaz o `Pick`) e cada rota documenta o que usa. Barato e gradual, mas hoje nenhum teste precisa disso.

## O que o spike provou

Arquivos (`spikes/candidato-7.patch`, commit local `702dba4` em `spike/candidato-7`):

- `apps/api/src/db/db.ts`: `MIGRATIONS` exportada (`db.ts:12`); `migrate` com FKs desligadas e `foreign_key_check` (`db.ts:20-38`); `backupBeforeMigrating` (`db.ts:44-49`), chamada em `openDb` (`db.ts:72`).
- `apps/api/test/migrations.test.ts`: 6 testes novos (lista × pasta, número = posição, banco novo e idempotência, refazer tabela sem cascata, migração com referência quebrada desfeita, cópia antes de migrar).
- `test/db.test.ts:24` e `test/grades.test.ts:241`: `MIGRATIONS.length` no lugar de 7.
- `docs/deploy.md` (seção Backup): como voltar a cópia. `.gitignore`: ignora as cópias.

Comandos e resultados:

- `cd apps/api && npx vitest run`: 23 arquivos, **319 passaram, 1 pulado** (base: 313 e 1; os 6 a mais são os novos).
- `cd apps/web && npx vitest run`: 35 arquivos, **259 passaram**.
- `npm run typecheck`: **exit 0**.
- O teste pega o defeito: com a linha `foreign_keys = OFF` comentada, o teste de refazer tabela falha com `expected [ 1, +0, +0 ] to deeply equal [ 1, 1, 1 ]`.
- Merge com dois 008 na lista: `posição 9: expected '008-coach.sql' to match /^009-[a-z0-9-]+\.sql$/`.
- Merge que deixou um arquivo fora da lista: o teste da lista falha (8 itens na lista contra 9 arquivos na pasta).

O que o spike NÃO provou:

- Não pega a ordem trocada se a pessoa renomear um arquivo que já está em produção para "fechar a conta": o teste não vê o histórico. Para isso serve a revisão do PR ou um passo de CI que recuse editar ou renomear `.sql` que já está na `main` (`git diff --diff-filter=DMR origin/main... -- 'apps/api/src/db/*.sql'` vazio; exige `fetch-depth: 0` no checkout).
- Não testei a cópia nem a restauração no Railway de verdade.
- Não sei o tamanho do banco de produção, então não medi o tempo do `VACUUM INTO` com dados reais.

## Custos e riscos

- Produção: cada deploy que traz migração deixa `/data/edumind.db.antes-da-vN` no volume, do tamanho do banco (os arquivos dos materiais ficam fora, em `/data/materials`). Alguém precisa apagar as cópias velhas.
- Se o app cair na migração e reiniciar em loop, a cópia não é refeita: fica a primeira, que é a de antes de tudo (testado).
- Restaurar perde o que os alunos gravaram depois da migração.
- `foreign_key_check` olha o banco inteiro. Se já houver referência quebrada em produção, a próxima migração para com erro. Como `openDb` sempre ligou as FKs (`db.ts:39`), isso não deveria existir.
- Migração de dados: nenhuma; o esquema não muda.
- Testes que mudam: 2 linhas. Curva de aprendizado: três regras no comentário de `db.ts`.
- O commit `d275458` (migração 007) ainda não está na `main` (`git merge-base --is-ancestor` → não). Se o spike entrar antes dele, o deploy da 007 já deixa uma cópia.

## Como isso ajuda a IA no app

- A IA vai trazer 3 ou 4 módulos. Pelo histórico do plano, ligar cada um custa umas 4 linhas; o número fixo dos testes deixa de entrar na conta.
- Tutor com ferramentas e cartões de proposta, e coach de trabalhos, devem pedir tabelas novas (propostas, comentários) e talvez um valor novo num CHECK (`chat_messages.role`, `schema.sql:115`; tipos de novidade, `002-change-events.sql:6-8`). Com o spike, refazer tabela fica seguro e cada deploy com migração deixa um ponto de volta.
- O seam do modelo já existe: `llm: LlmClient` em `AppDeps` (`context.ts:29`), com dois adapters (`DemoLlm` e `OpenRouterLlm`). O adapter do Claude entra por ali sem mexer no `Ctx` dos outros módulos.

## Plano em passos pequenos

1. `MIGRATIONS` exportada, `MIGRATIONS.length` nos 2 testes e teste da lista. Não muda nada em produção.
2. FKs desligadas durante a migração, `foreign_key_check` e os 2 testes de dados. Só age quando houver migração nova.
3. Cópia antes de migrar, o teste dela, as linhas do `deploy.md` e do `.gitignore`.
4. Ensaiar uma restauração no Railway com um banco de teste (sem código).
5. Opcional: passo na CI contra editar ou renomear migração que já está na `main`.
6. Reabrir este candidato se: `app.ts` passar de uns 25 módulos, dois merges seguidos tiverem conflito de migração, ou algum teste precisar montar só parte do `Ctx`.

## Decisões para o grupo

1. Aceitar a cópia automática no volume? Recomendo sim, apagando à mão as que tiverem mais de duas versões.
2. Adotar a regra "migração só acrescenta" (não apagar coluna ou tabela no mesmo deploy em que o código deixa de usá-la)? Recomendo sim: mantém seguro voltar ao deploy anterior no Railway.
3. Para a IA, tabela nova ou mudar o CHECK de uma tabela que já existe? Recomendo tabela nova sempre que a tabela tiver filhas (`users`, `subjects`, `chat_threads`).
4. Passo de CI contra editar migração antiga? Recomendo só quando duas pessoas estiverem fazendo migrações ao mesmo tempo.
5. Framework de módulos? Recomendo não agora; reabrir com os gatilhos do passo 6.

## Recomendação

Não construir o "módulo que se descreve". O custo medido de ligar um módulo do tipo que a IA vai trazer é de umas 4 linhas, e o conflito de migração entre branches nunca aconteceu e, quando simulado, o git avisa. Aplicar agora as três proteções do spike (tamanho P): elas tiram o número fixo dos testes, pegam merge mal resolvido e, principalmente, impedem que uma migração que refaz tabela apague em silêncio os dados dos alunos em produção.
