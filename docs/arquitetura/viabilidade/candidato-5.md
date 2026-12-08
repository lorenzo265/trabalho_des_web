# Candidato 5 · Eventos do chat em contrato e atualização da tela por domínio

| | |
|---|---|
| Veredito | Fazer agora (mapa domínio → consultas e união de eventos). Extrair o stream num hook: fazer depois que houver um segundo uso do stream |
| Viabilidade técnica | Alta |
| Esforço estimado | P (até 1 dia) para revisar e integrar o spike e extrair o hook. Suposição: o patch do spike é a base, e o servidor só passa a emitir eventos novos com os candidatos 3 e 4 |
| Risco | Baixo: nenhuma invalidação existente foi removida (diferença calculada por mutação), o formato do SSE no fio não mudou e há testes novos protegendo o Tutor |
| Depende de | nenhum para o mapa e a união. Candidatos 3 e 4 para o servidor emitir `changed` e propostas de ação |
| Spike | domínios e união de eventos em `contracts`, mapa central em `queries.ts` usado por 18 pontos de escrita, 18 testes novos · API 313 passaram (1 pulado) · web 277 passaram · typecheck ok |

## Resumo

Hoje o front decide "o que recarregar depois de uma escrita" em 25 lugares, e o protocolo do chat (SSE, o fluxo de eventos que o servidor manda enquanto a IA responde) só existe num comentário. Achei 4 bugs reais de dado velho na tela e provei cada um com um teste que falha no código atual. O spike põe a lista de domínios e a união de eventos do chat em `packages/contracts` e cria um mapa só ("cada consulta lê estes domínios"). Mutações locais e eventos do servidor passam pela mesma função. Os 4 testes passaram a verde sem nenhuma correção pontual, e todos os testes antigos seguem verdes. Recomendo fazer agora a parte do mapa e do contrato. O hook do stream pode esperar.

## O que existe hoje

Termos usados: **invalidar** uma consulta é avisar o TanStack Query que o dado em cache está velho. Se a consulta está na tela, ele busca de novo. Se não está, só marca como velha. **queryKey** é o nome da consulta no cache, por exemplo `['goals', '2026-11-06']`. **Mutação** é uma escrita (POST, PATCH, DELETE) feita pelo front.

Conferência do relatório (linhas do commit `d275458`):

| Afirmação do relatório | O que medi | Situação |
|---|---|---|
| Só 4 eventos, formato num comentário (`chat.ts:45-53`) | `user`, `token`, `done`, `error` em `packages/contracts/src/chat.ts:45-51`. O servidor envia com `send(event: string, data: unknown)` (`apps/api/src/modules/chat/routes.ts:122`): nada liga o nome do evento ao formato dos dados | Confirmado |
| Dispatch fechado (`sse.ts:79-98`) | Cadeia de `if/else`. Evento desconhecido é descartado em silêncio. Somar um evento exige mexer em 3 lugares sem ajuda do compilador | Confirmado |
| TutorPage com ~265 linhas e 6 papéis | `Tutor.tsx:79-345` = 267 linhas: conversa ativa pela rota, rascunho vindo de `?subject`/`?q`, estado do stream, parar/abortar, excluir conversa, desenho da tela | Confirmado |
| "~20 invalidações" em `queries.ts` | 37 chamadas a `invalidateQueries` em `queries.ts` (47 chaves, contando os laços das linhas 212 e 250), distribuídas em 20 pontos de decisão. Mais 3 em `materials.ts:37,45,53` e 4 em `Tutor.tsx:156,166-167`. Total em `apps/web/src`: 44 chamadas, 25 pontos de decisão. São 24 formatos de queryKey com 19 raízes distintas | "~20" vale para pontos de decisão em `queries.ts`. O total no front é 25 |
| Depois do stream o Tutor só atualiza a conversa (`Tutor.tsx:155`) | Linha 156: invalida `['thread', tid]` e `['threads']` | Confirmado (linha 156) |
| "Meta criada pela IA não aparece no Início" | Exagerado para hoje. A IA ainda não escreve nada fora do chat (`routes.ts:103-105` e `180-187` só gravam mensagens e título). E o `staleTime` (tempo em que o dado conta como novo) é 15 s (`apps/web/src/app/providers.tsx:13`): o Início busca de novo ao abrir se a última busca tem mais de 15 s | O risco real é menor: voltar ao Início em menos de 15 s, ou um componente que já está na tela. Nesse caso o dado fica velho até outro gatilho, porque `refetchOnWindowFocus` é `false` |

Quem invalida o quê hoje (`apps/web/src/lib/queries.ts`, commit `d275458`):

| Mutação (linha) | Invalida |
|---|---|
| disciplina criar/editar (56-62) | subjects, subject, stats, grades, study-plan |
| disciplina excluir (74-80) | as 5 acima + goals, threads, lessons, assignments |
| tópicos (93-100) | topics/id, subjects, subject/id, stats, study-plan |
| metas (123) e "levar o dia para as metas" (266-269) | goals, stats |
| sessão de estudo (145-148) | stats, study-plan |
| sync terminou, `refreshAfterSync` (211-213) | subjects, subject, lessons, assignments, stats, changes, grades, lex, study-plan |
| salvar diagnóstico (247-251) | study-profile (setQueryData), study-plan, stats, me |
| peso de trabalho (281-285) | grades, assignments, study-plan |
| perfil e meta semanal (352-355) | me (setQueryData), stats |
| novidades vistas (296), conversas (316, 320) | changes; threads |
| infraestrutura: sync (174, 205), LEX (186, 194), dispositivos (341-342), admin (372, 415) | sync; lex; me/sessions, me/access; admin |
| materiais (`materials.ts:37,45,53`) | materials/id |
| Tutor (`Tutor.tsx:156`, `166-167`) | thread/id, threads |

### Bugs de dado velho encontrados (provados com teste)

Arquivo `apps/web/src/lib/invalidation.test.tsx`, com o QueryClient de produção. No código de `d275458` os 4 falharam: `Tests 4 failed (4)` (saída guardada em `evidencias/c5/c5-red-baseline.txt`).

1. **Excluir disciplina deixa o selo de novidades errado.** `change_events` some em cascata (`apps/api/src/db/002-change-events.sql:5`), mas `remove` não invalida `changes` (`queries.ts:74-80`). O selo fica no menu, sempre montado (`AppShell.tsx:51-55`). Depois de excluir, a tela vai para `/disciplinas` (`SubjectDetail.tsx:179`) e o número velho continua lá.
2. **Mudar a meta semanal não recarrega o Plano de estudos.** Sem diagnóstico, o plano usa `users.weekly_goal_minutes` (`plan/repo.ts:47`, `snapshot.ts:65,116`). `useUpdateProfile` (`queries.ts:347-357`, usado em `Progress.tsx:204`) só invalida `stats`. O Início mostra o plano (`Dashboard.tsx:64`).
3. **Renomear disciplina não atualiza metas, aulas, trabalhos, conversas e novidades.** Todas essas leituras fazem join com `subjects` para nome e cor (`goals/routes.ts:13-15`, `lessons/routes.ts:29,40`, `changes/repo.ts:26`).
4. **O fim de um sync não recarrega as metas.** O sync renomeia disciplinas (`sync/import.ts:77,92`), mas `refreshAfterSync` não inclui `goals` nem `threads`.

Um quinto bug sem teste: enviar ou apagar materiais não recarrega o plano, que lê as pastas dos materiais (`snapshot.ts:93-99`, usado em `engine.ts:486`).

Os bugs são pequenos (nome, cor, selo, capacidade do plano). Mas são exatamente o tipo de erro que as ações da IA vão multiplicar.

**Evidência no histórico.** O commit `d275458` criou a consulta `study-plan` e teve de somá-la em 5 mutações existentes e numa nova (`git show d275458 -- apps/web/src/lib/queries.ts`). Esqueceu duas: a meta semanal (bug 2) e os materiais (bug 5). Com o mapa, seria uma linha.

## Proposta

**Domínio** é uma parte dos dados do aluno que uma escrita pode alterar (disciplinas, tópicos, metas...). Quem escreve diz QUAIS domínios mudou. Quem mostra sabe QUAIS consultas leem cada domínio. O servidor nunca conhece chaves de cache do front.

**União discriminada** é um tipo "um destes formatos", escolhido por um campo. Aqui o campo é `event`.

Interface (o que quem chama precisa saber):

```ts
// packages/contracts/src/domains.ts — a lista vive no contrato: servidor e front falam os mesmos nomes
export const DOMAINS = ['subjects','topics','goals','studySessions','assignments','lessons',
  'changes','profile','studyProfile','chat','materials'] as const;
export type Domain = (typeof DOMAINS)[number];
export const changedDomainsSchema: z.ZodType<{ domains: Domain[] }>; // pelo menos 1

// packages/contracts/src/chat.ts — no fio: `event: <event>\ndata: <JSON>\n\n` (igual a hoje)
export const chatEventSchema = z.discriminatedUnion('event', [user, token, done, error, changed]);
export type ChatEvent =
  | { event: 'user'; data: Message } | { event: 'token'; data: { t: string } }
  | { event: 'done'; data: Message } | { event: 'error'; data: { code: string; message: string } }
  | { event: 'changed'; data: { domains: Domain[] } };

// apps/web/src/lib/queries.ts — o seam do front
export const QUERY_READS: Record<QueryRoot, readonly Domain[]>; // consulta → domínios que o SQL dela lê
export function invalidateDomains(qc: QueryClient, domains: readonly Domain[]): Promise<void>;
export function useInvalidateDomains(): (domains: readonly Domain[]) => Promise<void>;

// apps/web/src/lib/sse.ts
export function toChatEvent(ev: SseEvent): ChatEvent | null;
```

Regras da interface:
- Evento desconhecido é ignorado. Isso importa no PWA (app instalável com o front em cache): um front antigo pode falar com um servidor novo.
- `error` com dados inválidos ainda vira erro, com a mensagem padrão (como hoje).
- `changed` com domínio fora da lista é ignorado.
- `invalidateDomains` só termina depois que as consultas na tela buscaram de novo. O Tutor espera isso antes de limpar a bolha do stream (`Tutor.tsx:157`).

**Como mutações locais e eventos do servidor dividem o mapa.** Os dois chamam `invalidateDomains`. A mutação local declara o domínio fixo, por exemplo `changed(['goals'])`. O evento do servidor traz os domínios no `data`, validados por `domainSchema`. Um teste prova que os dois caminhos invalidam exatamente as mesmas chaves (`invalidation.test.tsx`, "mutação local e evento do servidor usam o mesmo caminho").

**Por que o mapa vai de "consulta → domínios que lê".** A mudança mais comum no histórico é uma consulta nova, como a `study-plan`. Nesse sentido ela custa uma linha, e cada linha pode ser conferida contra o SQL de uma rota GET.

**Profundidade e teste de remoção.** A interface é pequena: uma lista e uma função. A implementação guarda um conhecimento grande: qual SQL lê quais tabelas, e o que apaga em cascata. Se o mapa for apagado, a complexidade volta para os 25 pontos de decisão de hoje, e cada ação nova da IA teria de adivinhar o que recarregar. Se a união for apagada, os nomes dos eventos voltam para o comentário e para 3 lugares sem checagem.

**Seam (o ponto onde a interface fica) e adapters.** `invalidateDomains` tem dois tipos de chamador reais: as mutações locais (18 pontos no spike) e os eventos do servidor (Tutor). Dois adapters: o seam é real. Já o hook do stream teria um só usuário hoje (`streamChat` só é chamado pelo Tutor). Um adapter só: o seam é hipotético. Por isso deixo o hook para depois.

Assinatura proposta para quando houver o segundo uso (por exemplo o coach de trabalhos, ou o Tutor dentro do Plano):

```ts
export function useChatStream(threadId: number | null): {
  state: { userText: string; userId?: number; assistant: string; doneId?: number; error?: string } | null;
  busy: boolean;
  send(threadId: number, content: string): Promise<void>; // invalida 'chat' e os domínios de `changed`
  stop(): void;
  adopt(threadId: number): void; // conversa criada por esta tela: não cancelar ao navegar para ela
  dismiss(): void;
};
```

Com o candidato 3, a proposta de ação entra na união: `{ event: 'proposal', data: { id, summary, action: studyActionSchema } }`. A confirmação deve ser um POST comum (por exemplo `POST /api/actions/:id/apply`), com resposta `{ changed: Domain[] }` e a mesma `invalidateDomains`. Assim a proposta sobrevive ao recarregar a página, porque fica gravada no servidor, não no stream.

**Alternativas consideradas.**
1. *Invalidar tudo depois de qualquer escrita* (`qc.invalidateQueries()` sem filtro). Não precisa de mapa. Não escolhi porque também força a busca de `config` e `me` (que têm `staleTime: Infinity`) e refaz o plano a cada caixinha marcada no Início (6 consultas no Dashboard e 2 no AppShell, contra 2 hoje). Também não diz à tela o que mudou. Serve de plano B só para o evento do chat.
2. *Servidor manda as chaves de cache.* Prende a API ao jeito do front guardar dados. Rejeitada.
3. *`MutationCache` global com `meta: { changes: [...] }`.* Usa o mesmo mapa e tira até a chamada das mutações. Não usei no spike porque faria todas as mutações esperarem a nova busca, o que muda o tempo de fechar modais. É um bom passo seguinte.

## O que o spike provou

Arquivos (patch em `spikes/candidato-5.patch`, 11 arquivos, +481 −96; commit local `e21d9ec` em `spike/candidato-5`):
- `packages/contracts/src/domains.ts` (novo), `chat.ts:45-67` (união), `index.ts`.
- `apps/api/src/modules/chat/routes.ts:123-188`: o `send` do servidor agora só aceita `ChatEvent`. Os mesmos 4 eventos, o mesmo formato no fio.
- `apps/web/src/lib/sse.ts:81-120`: `toChatEvent` com `switch` exaustivo.
- `apps/web/src/lib/queries.ts:44-88`: `QUERY_READS` e `invalidateDomains`, mais 13 mutações migradas. `materials.ts` tem 3; `Tutor.tsx:149,157,167` tem `onChanged` e `changed(['chat'])`.
- Testes: `invalidation.test.tsx` (8), `sse.test.ts` (+5), `Tutor.test.tsx` (+5).

Resultados (comandos do brief):
- `cd apps/api && npx vitest run`: **313 passaram, 1 pulado** (igual à base).
- `cd apps/web && npx vitest run`: **277 passaram** (259 da base + 18 novos).
- `npm run typecheck`: **exit 0**.

Provas específicas:
- Os 4 testes de bug falham na base e passam com o mapa, sem correção pontual.
- Um evento `changed: ["goals"]` no meio do stream faz o Tutor recarregar `goals` e `stats/week` (o que o Início mostra) e não recarrega `lessons` (`Tutor.test.tsx:242`). Se eu tiro o `onChanged` do Tutor, esse teste falha.
- **O compilador cobra o evento novo.** Somei um evento falso `action_proposed` à união. `tsc` falhou em `sse.ts(116,13): error TS2322 ... not assignable to type 'never'`. Depois desfiz.
- **Nenhuma invalidação foi removida.** Calculei, mutação por mutação, as raízes antes e depois. Ganharam raízes: disciplina criar/editar (+goals, lessons, assignments, changes, threads, thread), excluir (+topics, changes, thread, materials), sync (+goals, threads, thread), diagnóstico (+study-profile), conversas (+thread), meta semanal (+study-plan, me), materiais (+study-plan). As outras ficaram iguais.
- Chamadas diretas a `invalidateQueries` em `apps/web/src` caíram de 44 para 10: 1 dentro do mapa e 9 de infraestrutura (sync, LEX, dispositivos, admin), que deixei fora de propósito.

O que o spike NÃO provou:
- O servidor emitindo `changed` ou propostas (fica para os candidatos 3 e 4).
- O cartão de proposta na tela.
- A extração do hook (não fiz).
- Que o mapa bate com o SQL: a conferência é manual, com comentários. Só o plano tem teste próprio.
- O custo real das buscas extras no navegador (não medi). O e2e não foi rodado (regra do brief).

## Custos e riscos

- **Produção** (`docs/deploy.md`: uma imagem, uma instância, SQLite). O servidor só ganhou tipos e o formato do SSE é o mesmo. Não há migração de dados nem variável nova.
- **PWA.** Um front antigo em cache ignora eventos novos (teste em `sse.test.ts`). Um front novo com servidor antigo nunca recebe `changed`, e nada quebra.
- **Mais requisições.** Renomear uma disciplina agora recarrega até 6 consultas a mais. Só as que estão na tela buscam de novo; as outras ficam marcadas como velhas. Há duas buscas redundantes: salvar o diagnóstico refaz `GET /study-profile` logo depois do `setQueryData`, e salvar o perfil refaz `/me`. A invalidação agora é por raiz (`['subject']` inteiro) e não por id; isso é mais largo, mas barato pelo mesmo motivo.
- **O mapa pode errar.** Se alguém somar um JOIN numa rota GET sem atualizar `QUERY_READS`, nasce um bug igual aos de hoje. A diferença é que existe um lugar só para olhar. O candidato 1 (Situação do aluno) concentraria as leituras e ajudaria aqui.
- **Refatorar o Tutor (stream, abortar, histórico).** Medi com testes de mutação: quebrei de propósito uma regra por vez e rodei `Tutor.test.tsx`.
  - Nos 13 testes originais, só 1 de 7 quebras foi pega (o erro que some ao terminar).
  - Passavam sem perceber: sem a guarda `ownNavigation`, trocar de conversa sem abortar, sem recarregar ao fim do stream, "Parar" sem abortar, trocar de conversa sem limpar, e sem o filtro de mensagens duplicadas.
  - Somei 4 testes que só fixam o comportamento atual (passam no `Tutor.tsx` original). Com eles, 7 de 8 quebras são pegas, contando a do `onChanged`.
  - Sobrou o filtro de duplicadas (`Tutor.tsx:194`), que parece redundante com as condições das linhas 280 e 285. Não confirmei.
  - O e2e (`e2e/run.mjs:369-384`) cobre só o caminho feliz do stream.
- **Curva de aprendizado.** O grupo precisa aprender um conceito (domínio) e uma função. Falta escrever um glossário (CONTEXT.md) e uma regra de PR: "mudou um SELECT, confira o `QUERY_READS`".
- **Conflito com outros candidatos.** Os candidatos 3 e 4 também mexem em `chat/routes.ts`. Aqui a mudança no servidor tem 17 linhas, só de tipos.

## Como isso ajuda a IA no app

- **Tutor.** Quando a IA propõe "criar a meta Revisar joins hoje" e o aluno confirma, a resposta traz `changed: ['goals']`. O Início, o Progresso e o Plano se atualizam pela mesma função das telas comuns. Ninguém precisa lembrar quais consultas existem.
- **Coach do plano** ("tenho prova sexta"). Um ajuste vira `['studyProfile']` ou `['goals']`, e o plano recarrega sozinho, porque `QUERY_READS['study-plan']` já lista tudo o que ele lê.
- **Coach de trabalhos.** Etapas viram metas (`['goals']`). Se o coach usar o stream fora do Tutor, ele vira o segundo usuário do stream, e aí o hook `useChatStream` se paga.
- **Proposta de ação.** O evento `proposal` cabe na união com o tipo de ação do candidato 3. O compilador obriga o front a tratá-lo.

## Plano em passos pequenos

1. Integrar só os 4 testes de proteção do Tutor (`Tutor.test.tsx:274-361`). Não muda código.
2. Integrar `domains.ts` e o mapa com `invalidateDomains`, sem migrar nada. Somar os testes do mapa.
3. Migrar as mutações aos poucos, 1 ou 2 por commit, cada uma com o teste de bug correspondente: primeiro disciplina e sync (bugs 1, 3 e 4), depois o perfil (bug 2), depois materiais, depois o resto.
4. Pôr a união de eventos em `contracts`, `toChatEvent` com `switch` exaustivo e `send` tipado no servidor.
5. No Tutor: `onChanged` e `changed(['chat'])` (o teste do `changed: ["goals"]`).
6. Junto com o candidato 3: a resposta de "aplicar ação" traz `changed`, e o servidor emite `proposal`.
7. Quando aparecer o segundo usuário do stream: extrair `useChatStream`, com a rede do passo 1 já no lugar.

## Decisões para o grupo

1. **Nomes dos domínios: inglês (como as tabelas) ou português?** Recomendo inglês no código, com glossário em português no CONTEXT.md.
2. **A confirmação de ação da IA vai pelo stream ou por um POST comum?** Recomendo POST comum, com `changed` na resposta. O SSE fica só com `proposal` e `changed`. Assim a proposta sobrevive ao recarregar e é testada sem stream.
3. **Consultas de infraestrutura (sync, LEX, admin, dispositivos) entram no mapa?** Recomendo que não: ninguém as altera "por domínio".
4. **Aceitamos algumas buscas a mais em troca de não esquecer nenhuma?** Recomendo que sim, e otimizar só se alguém medir lentidão.
5. **Extrair o hook do stream agora?** Recomendo esperar o segundo uso. Os testes de proteção entram agora.
6. **Quem confere o `QUERY_READS` quando uma rota GET muda?** Recomendo um item no checklist de PR.

## Recomendação

Fazer agora o mapa domínio → consultas e a união de eventos no contrato. Os dois corrigem 4 bugs que já existem, sem depender da IA, e deixam pronto o caminho por onde as ações da IA vão atualizar a tela. O risco é baixo: o spike não removeu nenhuma invalidação, manteve o formato do SSE e deixou todos os testes verdes (API 313 + 1 pulado, web 277, typecheck ok). A extração do Tutor para um hook deve esperar um segundo usuário do stream. Antes dela, integrem os 4 testes de proteção: hoje os testes do Tutor pegam só 1 de 7 quebras deliberadas.
