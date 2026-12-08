# Candidato 3 · Ações de estudo: um caminho de escrita para rotas, seed e IA

| | |
|---|---|
| Veredito | Fazer agora o núcleo (o spike). A tabela de propostas da IA fica para depois do candidato 4 |
| Viabilidade técnica | Alta |
| Esforço estimado | P para o núcleo (estimativa: cerca de 1 dia partindo do spike, para completar `topic.create` e o seed). M com propostas e confirmação (mais 1 a 2 dias, estimativa) |
| Risco | Baixo: é refatoração dentro do processo, sem migração e sem dependência nova; muda só o texto de 2 mensagens e a ordem 422/404 em 2 rotas |
| Depende de | núcleo: nenhum. Propostas da IA: candidato 4 (ferramentas no turno do Tutor) e candidato 5 (evento no SSE e invalidação por domínio) |
| Spike | módulo `applyStudyActions` com 3 ações; POST /goals, PATCH /goals, PATCH /topics, POST /study-plan/apply e as metas do seed passam por ele · API 323 passaram, 1 pulado · web 259 passaram · typecheck ok |

## Resumo

As regras de escrita de metas e tópicos (dono, data real, `done_at`, sem duplicar) estão dentro das rotas Express. O Plano de estudos e o seed gravam por fora dessas regras. A proposta é um módulo, `applyStudyActions`, que recebe uma lista de ações de estudo, valida, confere o dono, aplica tudo numa transação e devolve o resultado de cada ação e os domínios alterados. O spike construiu o módulo com 3 ações e migrou 4 rotas e o seed. Todos os testes antigos continuam verdes e há 10 testes novos que não usam HTTP. Recomendo juntar o núcleo agora: é barato e fecha furos reais. A parte da IA (propostas confirmadas pelo aluno) só se paga quando o Tutor tiver ferramentas (candidato 4).

## O que existe hoje

Termos: uma **rota** é a função que atende uma URL (ex.: `POST /api/goals`). Uma **closure** é uma função criada dentro de outra; aqui, helpers como `ownedGoal` só existem dentro da rota e ninguém de fora consegue usá-los.

**Contagem.** A API tem 32 rotas de escrita (POST, PATCH, PUT, DELETE); comando: `grep -n "r\.\(post\|patch\|put\|delete\)(" -r apps/api/src/modules`. Dessas, 13 são do domínio de estudo (disciplinas, tópicos, metas, sessões, peso de trabalho, diagnóstico, plano). As outras são conta, admin, chat, LEX, materiais e sync.

**Inventário das escritas de estudo (commit d275458):**

| Caminho | Onde | Regras que aplica |
|---|---|---|
| POST /goals | goals/routes.ts:39-46 | zod, `assertRealDate` (:42), dono da disciplina via `requireSubject` (:43), `insertGoal` |
| PATCH /goals/:id | goals/routes.ts:48-66 | dono via closure `ownedGoal` (:22-26), data real (:52), `done_at` (:53-54) |
| POST /subjects/:id/topics | topics/routes.ts:34-49 | dono, prazo real (:37), `position = max + 1` (:38-42) |
| PATCH /topics/:id | topics/routes.ts:51-70 | dono via closure `ownedTopic` (:18-26), prazo real (:55), `done_at` (:57-58), notas vazias viram null (:63) |
| POST /study-plan/apply | plan/routes.ts:52-78 | dia dentro do plano (:57-59), não duplica (:64-68), transação (:62), `insertGoal` (:73) |
| POST /study-sessions | study/routes.ts:15-33 | zod, dia real (:18), dono (:19) |
| PATCH /assignments/:id | lessons/routes.ts:48-60 | só o peso; dono conferido em linha (:52) |
| POST e PATCH /subjects | subjects/routes.ts:27-63 | nome único sem caixa e com acentos (:30, :48) |
| PUT /study-profile | plan/routes.ts:35-43 e plan/repo.ts:29-41 | filtra disciplinas alheias (:39-40); grava também `users.weekly_goal_minutes` (repo :38-39) |
| Seed de demonstração | seed/demo.ts:194-242 | nenhuma validação; posição = índice (:201), `done_at` de tópico no passado (:206), `done_at` de meta (:221-222) |

**Regras duplicadas:**
- `done_at` ("preenche ao concluir, mantém se já estava concluído, limpa ao reabrir") está escrito 2 vezes: goals/routes.ts:54 e topics/routes.ts:58. O seed monta o mesmo resultado à mão (demo.ts:206 e :222).
- Dono do recurso: 4 formas diferentes. Closure `ownedGoal` (goals/routes.ts:22), closure `ownedTopic` (topics/routes.ts:18), `requireSubject` (subjects/repo.ts:16, 14 chamadas) e SQL em linha (lessons/routes.ts:52).
- Limites da meta: o motor do plano redeclara `MAX_TITLE = 200` e `MAX_MINUTES = 600` (plan/engine.ts:28-29), que são os mesmos `LIMITS.goalDescriptionMax` e `goalMinutesMax` de contracts/src/common.ts:34-35.
- Meta semanal de 30 a 10 080 minutos: em contracts/src/auth.ts:45 e de novo como números soltos em plan/repo.ts:38.

**Regras que faltam:**
- `insertGoal` (goals/repo.ts:10-14) diz num comentário: "Quem chama já validou a entrada e confirmou que a disciplina é do usuário". Nada no código garante isso. O banco também não: `daily_goals` tem `user_id` e `subject_id` sem nenhuma ligação entre eles (db/schema.sql:80-89). Um chamador novo que esqueça a conferência grava meta na disciplina de outro aluno.
- POST /study-plan/apply chama `insertGoal` sem zod, sem data real e sem conferir o dono. Hoje funciona por coincidência: o motor só lê disciplinas do próprio aluno e corta título e minutos com as constantes duplicadas acima.
- O contrato `dateOnly` só confere o formato AAAA-MM-DD (common.ts:6). A data real (`2026-02-30` é recusada) só existe nas rotas, via `assertRealDate`.

**O que o relatório acerta e o que corrijo:**
- Certo: as regras moram nas rotas; o seed repete o resultado delas; `topics/routes.ts:18-42,58` está exato.
- Linhas desatualizadas: "goals/routes.ts:21,58". A closure está em :22-26 e o `done_at` em :53-54; a linha 58 é só um campo do UPDATE.
- "HttpError em repo": confirmado, mas é um caso só (subjects/repo.ts:18). Como `requireSubject` tem 14 chamadas, esse caso pesa.
- "Agendar revisão" e "ajustar o plano" como ações: hoje não existe entidade "revisão". O motor calcula as revisões a partir do `done_at` dos tópicos (engine.ts:31, `REVIEW_OFFSETS`). Então "agendar revisão" é criar uma meta num dia. O plano também não é gravado: `planFor` recalcula a cada pedido (plan/repo.ts:44-49). "Ajustar o plano" precisa de algo gravado, que é assunto do candidato 2. Não entra na v1.
- "A IA teria de voltar por HTTP": vale para o futuro. Hoje o Tutor não tem ferramentas (`LlmRequest` em chat/llm.ts:9-24 não tem campo de ferramentas; `grep -i tool apps/api/src/modules/chat` não encontra nada).
- Histórico: os arquivos de escrita mudaram pouco (goals/routes.ts: 2 commits; topics/routes.ts: 1; seed: 2; num total de 48 commits). A dor de manutenção hoje é pequena. O ganho principal é preparar a escrita da IA e fechar os furos acima.

## Proposta

**Módulo:** `apps/api/src/modules/actions/apply.ts`. **Interface** (tudo o que quem chama precisa saber):

```ts
// packages/contracts/src/actions.ts (zod; tipos inferidos)
type StudyAction =
  | { type: 'goal.create'; subjectId: number; goalDate: string; description: string;
      targetMinutes?: number | null; ifExists?: 'create' | 'skip' }   // skip = não duplica
  | { type: 'goal.update'; goalId: number; description?: string; targetMinutes?: number | null;
      goalDate?: string; done?: boolean }
  | { type: 'topic.update'; topicId: number; title?: string; notes?: string | null;
      dueDate?: string | null; status?: 'pendente' | 'estudando' | 'concluido' };
type StudyDomain = 'subjects' | 'topics' | 'goals' | 'study_sessions' | 'assignments' | 'study_profile';
interface StudyActionsResult {
  results: { type: StudyAction['type']; id: number; outcome: 'created' | 'updated' | 'skipped' }[];
  changed: StudyDomain[];   // sem repetição; ação "skipped" não conta
}

// apps/api/src/modules/actions/apply.ts
function applyStudyActions(db: Db, userId: number, actions: readonly StudyActionInput[],
                           opts: { now: string }): StudyActionsResult;
class StudyActionError extends DomainError { kind: 'not_found' | 'invalid' | 'conflict'; index: number }
```

Invariantes, ou seja, o que o módulo garante sempre:
1. Toda ação passa pelo schema zod, com no máximo 50 por lote, e por data de calendário real.
2. Disciplina, meta ou tópico de outro aluno dá `not_found`, como as rotas já faziam com 404.
3. O lote é **atômico**, isto é, tudo ou nada. Se a ação 3 falha, as ações 1 e 2 são desfeitas. O erro traz o `index` da ação.
4. A regra do `done_at` existe num lugar só (`doneAtAfter`).
5. `now` vem de fora. As rotas passam `ctx.now()` e o seed passa o "agora" da demonstração.
6. O módulo pode rodar dentro de outra transação; o better-sqlite3 usa savepoint. O seed precisa disso.

**Erro de domínio, não HttpError.** `DomainError` (lib/errors.ts) não conhece HTTP. Só o `errorHandler` traduz: `not_found` vira 404, `invalid` vira 422 `validation_error` e `conflict` vira 409. O código e o formato da resposta continuam iguais para o front.

**Seam e adapters.** O seam, isto é, o lugar onde a interface mora, é a assinatura de `applyStudyActions` mais a união de ações no pacote de contratos. Não há porta para o banco: o SQLite é substituído localmente por `:memory:` nos testes, e isso basta. Os adapters de entrada traduzem algo para ações:
- rota HTTP: corpo da requisição para ação;
- Plano: item do plano para `goal.create` com `ifExists: 'skip'`;
- seed: dados fixos para ações;
- no futuro, o Tutor: JSON da ferramenta, conferido por `tutorActionSchema`, para ações.

Já existem 3 adapters reais, então o seam é real, não hipotético.

**Teste da deleção.** Se o módulo for apagado, as 6 regras (zod, data real, dono, `done_at`, não duplicar, transação) voltam para 5 chamadores: 3 rotas, o plano e o seed. Com o Tutor seriam 6. A complexidade reaparece; ela não some. A interface é uma função e uma união de tipos. A implementação esconde SQL, dono, datas e transação. Por isso o módulo é **profundo**.

**Alavancagem** (o que quem chama ganha): uma linha por escrita, lote atômico de graça e domínios alterados prontos. **Localidade** (o que quem mantém ganha): mudar a regra do `done_at` ou do dono mexe num arquivo.

**Ações na v1:** `goal.create`, `goal.update` e `topic.update`, já no spike. Falta `topic.create`, com a regra de posição, para o seed e a rota de tópicos. `study_session.create` pode entrar para as rotas, mas nunca para a IA.

**Recorte da IA** (`tutorActionSchema`, já no spike). É um subconjunto estrito, em que campo a mais é recusado:
- `goal.create` sem `ifExists`;
- `goal.update` só com `done` e `goalDate`;
- `topic.update` só com `status` e `dueDate`.

Isso cobre "tenho prova sexta" (prazo do tópico), "terminei normalização" (status) e "coloca revisão amanhã" (meta).

**O que NUNCA deve ser ação da IA:**
- Apagar qualquer coisa. Apagar uma disciplina leva junto tópicos, metas, aulas, trabalhos, conversas e materiais (subjects/routes.ts:65-70), e não há lixeira.
- Nota, situação, título e prazo de trabalho. Esses dados vêm da faculdade (lessons/routes.ts:47).
- O peso do trabalho, porque muda a Projeção de notas.
- Sessão de estudo. Registrar tempo que o aluno não estudou falsifica o Progresso e a prioridade do plano, que lê esses minutos (plan/snapshot.ts:90).
- Respostas do diagnóstico e meta semanal.
- Conta, sessões de login, admin, LEX, materiais e sync.
- Reescrever o texto do aluno (descrição de meta, anotações de tópico).

**Alternativa considerada: uma função de serviço por domínio, sem união** (`createGoal()`, `updateTopic()`). Ela é mais familiar e tem tipos simples. Não escolhi porque a IA e o registro de propostas precisam de uma forma **serializável** da ação, ou seja, algo que vira JSON, é guardado e é reaplicado depois. Com serviços soltos, essa união apareceria de qualquer jeito na camada da IA, junto com o lote e o cálculo de "domínios alterados". Quando houver mais de 6 ações, o `switch` pode ser dividido em `goals/actions.ts` e `topics/actions.ts` sem mudar a interface.

Também descartei:
- a IA chamar a própria API por HTTP: exigiria forjar o cookie e não teria lote atômico;
- um barramento de comandos com log de eventos: é grande demais para uma instância com SQLite (docs/deploy.md:30).

## O que o spike provou

Arquivos (patch: `spikes/candidato-3.patch`, 11 arquivos, +473 −83, dos quais 181 linhas de teste e 86 de contrato):
- novos: `packages/contracts/src/actions.ts`, `apps/api/src/modules/actions/apply.ts` (151 linhas) e `apps/api/test/actions.test.ts` (10 testes);
- alterados: `lib/errors.ts` (+`DomainError`), `middleware/errors.ts`, `goals/routes.ts`, `topics/routes.ts`, `plan/routes.ts` e `seed/demo.ts`;
- apagado: `goals/repo.ts`. O `insertGoal` e o comentário de pré-condição deixaram de existir, porque a pré-condição agora é garantida pelo módulo.

Comandos e resultados (worktree c3):
- `cd apps/api && npx vitest run`: **23 arquivos, 323 passaram, 1 pulado**. A base era 313 passaram e 1 pulado; os 10 a mais são os novos.
- `cd apps/web && npx vitest run`: **35 arquivos, 259 passaram** (igual à base).
- `npm run typecheck`: **saída 0**.

Os testes novos chamam o módulo sem HTTP e cobrem:
- dono gravado;
- recurso alheio dá `not_found` sem gravar nada, para as 3 ações;
- `2026-02-30` dá `invalid`, com a mesma mensagem de antes;
- tipo desconhecido (`subject.delete`) e lote de 51 ações são recusados;
- **atomicidade**: a 3ª ação falha e as 2 primeiras são desfeitas;
- `skip` sem duplicar, inclusive dentro do mesmo lote;
- `done_at` preenche, mantém e limpa, em metas e tópicos;
- o módulo roda dentro da transação do seed;
- mapeamento HTTP (422 e 404);
- recorte da IA recusa campos extras;
- `z.toJSONSchema(tutorProposalInputSchema, { io: 'input' })` gera o schema da ferramenta: um objeto com `oneOf` de 3 variantes e cerca de 2,4 KB.

Os testes antigos que já cobriam essas rotas (isolamento entre alunos em core.test.ts:72-106, metas em core.test.ts:155-169, plano em plan.test.ts:128-153 e seed em seed.test.ts:45-47) passaram sem mudança.

Mudanças de comportamento (nenhum teste dependia delas):
1. Em PATCH /goals/:id e PATCH /topics/:id, um corpo inválido para id alheio agora dá 422 antes do 404. Isso não revela nada, porque o 422 vem para qualquer id.
2. As mensagens "Meta não encontrado." e "Disciplina não encontrado." viraram "...encontrada.", mas só nos caminhos que passam pelo módulo.
3. "Levar para as metas" agora valida o dono, a data e os limites de cada item. Se o motor um dia gerar título com mais de 200 caracteres, a resposta será 422 em vez de gravar o dado inválido.

O spike **não** provou:
- `topic.create` e posição;
- o seed de tópicos, que precisa de `now` no passado; a interface já aceita;
- tabela de propostas e confirmação;
- `changed` chegando ao front, porque não mudei nenhuma resposta HTTP;
- uso real do schema numa chamada de modelo (proibido no brief);
- desempenho: há uma consulta a mais por item no "levar para as metas". Não medi, mas um dia do plano tem poucos itens.

## Custos e riscos

- **Produção** (docs/deploy.md): o núcleo não muda nada. Não há migração nem dependência nova, e continua uma instância só. A tabela de propostas seria a migração 008, na lista por posição de db/db.ts:8. Duas branches criando a migração 008 ao mesmo tempo dão conflito; o candidato 7 trata disso.
- **Dados:** nenhuma migração de dados no núcleo.
- **Testes:** nenhum teste antigo mudou. Testes de regra podem migrar aos poucos de supertest para chamadas diretas ao módulo, que são mais rápidas.
- **Curva de aprendizado:** é um padrão novo. A união discriminada é uma lista de tipos marcada pelo campo `type`, e um erro de domínio é traduzido no fim. São cerca de 150 linhas para ler.
- **Riscos:**
  - O módulo virar um "serviço-deus" com toda escrita do app. Regra proposta: só escritas de estudo que o aluno ou a IA fazem. Sync, conta e materiais ficam fora.
  - Duas formas de escrever conviverem por um tempo. DELETE e POST de tópico ainda gravam direto.

## Como isso ajuda a IA no app

Fluxo pensado (seção final do relatório):
1. O Tutor chama a ferramenta "propor ações".
2. A entrada é validada por `tutorProposalInputSchema`, que já existe no spike.
3. A proposta é gravada.
4. O front mostra um cartão.
5. O aluno confirma.
6. O servidor chama `applyStudyActions` e devolve `changed`.

O coach do plano ("tenho prova sexta") vira `topic.update { dueDate }`. O motor do plano já usa esse prazo para marcar estudo na véspera, então o plano muda sozinho no próximo GET. "Levar para as metas" usa o mesmo caminho e o mesmo lote atômico. No modo demonstração, o Tutor de mentira pode propor ações fixas pelo mesmo caminho, e os testes não precisam de chave.

**Proposta, confirmação e aplicação (desenho, não construído):**

```sql
create table study_proposals (            -- migração 008
  id integer primary key autoincrement,
  user_id   integer not null references users(id) on delete cascade,
  thread_id integer references chat_threads(id) on delete set null,
  summary   text not null,                 -- frase do cartão
  actions   text not null,                 -- JSON validado por tutorActionSchema
  status    text not null default 'pending'
            check (status in ('pending','applied','rejected','expired','failed')),
  created_at text not null, expires_at text not null, decided_at text,
  result    text, error text               -- StudyActionsResult em JSON, ou a mensagem do erro
);
```

Como funciona:
- **Confirmar** (`POST /api/proposals/:id/confirm`) roda numa transação. Primeiro troca o status de `pending` para `applied` com `where status = 'pending'`; se nenhuma linha mudar, é clique duplo e a resposta é 409. Depois chama `applyStudyActions`, que confere de novo dono e datas, porque a meta pode ter sido apagada depois da proposta. Por fim grava o `result`.
- **Se falhar:** o status vira `failed` e a mensagem volta ao aluno.
- **Quem confirmou:** só o dono pode confirmar (`user_id`). Como uma conta é de um aluno só, `decided_at` basta. Um campo `decided_by` só faria sentido se o admin agisse por alguém.
- **Expiração:** sugiro 24 h, verificada na leitura (expiração preguiçosa). Não precisa de rotina agendada, porque é uma instância só.
- **Custo estimado:** migração, repo, 3 rotas (confirmar, recusar, listar por conversa) e testes, cerca de 1 dia. O cartão no front, mais 0,5 a 1 dia. Sem o candidato 4, a tabela não teria quem crie propostas.

**Ligação com o cache do front (candidato 5, não construído).** Hoje o saber "esta escrita afeta quais telas" está repetido em cada hook:
- metas atualizam `goals` e `stats` (web/src/lib/queries.ts:123);
- tópicos atualizam `topics`, `subjects`, `subject`, `stats` e `study-plan` (queries.ts:93-100);
- "levar para as metas" atualiza `goals` e `stats` (queries.ts:264-269).

Como `StudyDomain` está no pacote de contratos, o candidato 5 pode ter um mapa só, `Record<StudyDomain, QueryKey[]>`, com essas mesmas listas. O TypeScript obriga a mapear todo domínio novo. O servidor diz **quais dados** mudaram, e o front decide **quais consultas** dependem deles. O `changed` chega por 3 caminhos:
- na resposta de "confirmar proposta";
- num evento do SSE quando a ação vem do Tutor;
- opcionalmente, nas rotas atuais.

Sem isso, uma meta criada pela IA não aparece no Início até recarregar.

## Plano em passos pequenos

1. Juntar o spike como está: módulo, 3 ações, 4 rotas, metas do seed e `DomainError`.
2. Motor do plano: trocar `MAX_TITLE` e `MAX_MINUTES` (engine.ts:28-29) por `LIMITS`.
3. `topic.create`, com a regra de posição: migrar `POST /subjects/:id/topics` e os tópicos do seed, passando `now` no passado para o `done_at` histórico.
4. `requireSubject` passa a lançar `DomainError`. Ele tem 14 chamadas, e o comportamento HTTP fica igual.
5. Opcional: `study_session.create` para a rota do cronômetro (fora do recorte da IA).
6. Depois do candidato 4: migração 008 `study_proposals`, repo e rotas de confirmar e recusar, com testes pelo módulo.
7. Com o candidato 5: o evento `proposal` e o evento ou resposta com `changed`, e o mapa de invalidação no front.

Cada passo mantém `npx vitest run` e o typecheck verdes e pode ser um commit.

## Decisões para o grupo

1. **Nomes das ações em inglês (`goal.create`) ou português (`meta.criar`)?** Recomendo inglês, como o resto do código (`insertGoal`, `requireSubject`). Mensagens e telas continuam em português.
2. **As rotas PATCH também passam pelo módulo, ou só a IA?** Recomendo que passem, como no spike. Senão a regra do `done_at` continua em dois lugares.
3. **`changed` diz dados ou telas?** Recomendo dados (domínios). O mapa para as telas fica no front (candidato 5).
4. **Proposta em tabela própria ou dentro da mensagem do chat?** Recomendo a tabela. Ela guarda o que a IA propôs de verdade, impede o front de ampliar a proposta, torna a confirmação idempotente (repetir o clique não aplica duas vezes) e sobrevive ao recarregar.
5. **Expiração da proposta?** Recomendo 24 h. Ao confirmar, revalidar tudo.
6. **A IA pode propor "concluído" num tópico?** Recomendo que sim, só com confirmação, porque é o aluno quem diz que terminou.
7. **A IA pode criar meta em qualquer data?** Recomendo limitar a hoje até hoje + 6, o horizonte do plano. Isso entra na criação da proposta, que conhece "hoje"; o módulo não conhece.
8. **O seed de aulas e trabalhos passa pelo módulo?** Recomendo que não. Esses dados imitam o LEX, e o caminho deles é o sync (sync/import.ts).

## Recomendação

Fazer o núcleo agora. O custo é baixo: 151 linhas de módulo, nenhum teste antigo mudou e não há migração. O núcleo fecha dois furos reais: a pré-condição de `insertGoal` que só existia num comentário e o "levar para as metas" sem validação. Também deixa uma regra de `done_at` num lugar só. A parte que motivou o candidato (ações da IA com proposta e confirmação) deve esperar o candidato 4, porque antes dele ninguém cria propostas. Quando o candidato 4 chegar, o schema da ferramenta (`tutorActionSchema`) e o ponto de aplicação já estarão prontos e testados.
