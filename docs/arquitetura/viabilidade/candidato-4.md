# Candidato 4 · Turno do Professor Tutor como módulo, com o seam do modelo embaixo

| | |
|---|---|
| Veredito | Fazer agora o módulo do turno e o pedido único; ligar o Claude em produção só depois de medir custo e cache com uma chave de teste |
| Viabilidade técnica | Alta |
| Esforço estimado | M (2 a 4 dias). Suposição: 1 dia para revisar e integrar o patch, 1 a 2 dias para medir com chave real e ajustar a tela do Tutor |
| Risco | Baixo no refactor (contrato SSE igual, todos os testes verdes). Médio ao ligar o Claude: custo e texto do prompt mudam e não foram medidos com chave real |
| Depende de | nenhum. Facilita o 1 (a Situação do aluno passa a ter um só ponto de chamada no Tutor) e é a base do 3 e do 5 (evento de proposta) |
| Spike | turno como módulo + pedido único + adapter Claude com `@anthropic-ai/sdk` 1.18.0 · API 339 passaram (1 pulado) · web 259 passaram · typecheck ok |

## Resumo

A rota `POST /chats/:id/messages` faz tudo num handler de 106 linhas e monta o pedido ao modelo duas vezes: um texto para a IA real e uma estrutura paralela para a demonstração. O spike tirou o turno da rota (`runTutorTurn`, que devolve eventos tipados), deixou a rota com 34 linhas que só emolduram eventos em SSE e trocou o pedido por uma forma só, com os fatos do turno, que cada adapter traduz. Um terceiro adapter, Claude pelo SDK oficial, entrou sem mudar a rota nem o turno, com cache de prompt, recusa e reserva. Recomendo integrar agora o módulo e o pedido único, e ligar o Claude só depois de o grupo decidir modelo e custo com números medidos.

## O que existe hoje

Termos: **SSE** (Server-Sent Events) é o formato em que o servidor manda a resposta aos pedaços pela mesma conexão HTTP. **Seam** é o lugar onde mora a interface que permite trocar a implementação; **adapter** é cada implementação que encaixa nele.

- Handler: `apps/api/src/modules/chat/routes.ts:88-193` (106 linhas; o relatório diz 89-185). Ele faz limites (`:95-101`), grava pergunta e título (`:103-106`), lê o histórico de 12 (`:107-111`), abre o SSE (`:113-128`), carrega estudo e plano (`:136-138`), busca materiais (`:140-146`), monta o pedido (`:147-164`), faz o streaming (`:165-168`) e trata erro, cancelamento e gravação (`:169-192`).
- **Pedido montado duas vezes: confirmado.** `llm.ts:9-24` tem `system` ("usado pela IA real") e `context` ("usado pelo tutor de demonstração"). Em `routes.ts:147-162` os mesmos fatos entram duas vezes: estudo como texto (`renderStudyContext`) e como resumo (`summarizeStudy`), materiais como bloco (`renderMaterialsContext(hits)`) e como dica (`materialsHint`, `:146`), e nome, disciplina e nível repetidos.
- **Cada adapter lê metade do pedido.** Demo lê só `context` e `history` (`demo.ts:24, 38, 49-54`). OpenRouter lê só `system` e `history` (`openrouter.ts:44`).
- **Custo de mudança medido no git:** os 3 commits que deram contexto novo ao Tutor (`1dbe62f` estudo, `9c51ef6` materiais, `d275458` plano) mudaram `routes.ts`, `demo.ts` e `prompt.ts` nos 3 casos e `llm.ts` em 2.
- **Testes pela rota:** 21 testes fazem o turno inteiro por HTTP e leem o SSE (`chat.test.ts` 9, `chat-materials.test.ts` 6, `study-context.test.ts` 4, `plan.test.ts` 1, `contracts.test.ts` 1). Desses, 16 testam regras do turno (prompt, histórico, materiais, falhas) e só 5 testam coisas de HTTP (cabeçalhos, limite, desconexão, stream ocupado, schemas). Outros 3 batem na rota e param antes do stream (422 e 404).

Correções ao relatório:

1. "Hoje é … quebraria o cache" está exagerado. A data muda uma vez por dia e o cache vive 5 minutos. O que impede o cache hoje é outra coisa: o primeiro nome do aluno na primeira linha do system (`prompt.ts:25`), a numeração condicional das regras (`prompt.ts:46`, regra 8 ou 9) e os trechos dos materiais, que mudam a cada pergunta, dentro da mesma string do system (`prompt.ts:43-48`). Numa string única não há onde pôr um ponto de cache entre regras e dados.
2. "Dois adapters reais: o seam se paga": o seam já existe (`llm.ts:27-31`) com dois adapters (Demo e OpenRouter). O problema é a forma do pedido, não a falta de seam.
3. "Evento novo muda um módulo" é parcial. Um tipo novo de evento muda o turno, a moldura SSE da rota, o contrato e o front. Um fato novo no contexto ainda muda 2 a 3 arquivos (carga, texto e, se quiser, a demo). O que sai da lista é a rota.
4. LGPD "sem e-mail": já é assim hoje (`routes.ts:134` manda só o primeiro nome). O spike transforma isso em propriedade da interface: o pedido não tem campo para e-mail.

## Proposta

**O módulo** (`chat/turn.ts`): recebe a pergunta e devolve eventos. Um **gerador assíncrono** (`async function*`) é uma função que entrega valores um a um enquanto trabalha; quem chama usa `for await`.

```ts
export type TutorEvent =
  | { type: 'user'; message: Message }   // pergunta gravada
  | { type: 'text'; text: string }       // pedaço da resposta
  | { type: 'done'; message: Message }   // resposta gravada
  | { type: 'error'; code: string; message: string };
// depois (candidatos 3 e 5): | { type: 'proposal'; action: AcaoDeEstudo }

export function runTutorTurn(
  deps: { db: Db; llm: LlmClient; clock: Clock },
  input: { student: { id: number; name: string; level: StudyLevel }; thread: ThreadRow;
           question: string; today?: string; signal?: AbortSignal },
): AsyncGenerator<TutorEvent>;
```

Invariantes da interface: um `user`, zero ou mais `text`, e um `done` **ou** um `error`. Cancelado pelo `signal`, grava o parcial com "_[resposta interrompida]_" e termina sem evento final. Falha da IA nunca vira exceção, só `error`. Recusa do modelo não grava o parcial.

**O seam do modelo** (`chat/llm.ts`): um pedido só, com fatos, e cada adapter traduz.

```ts
export interface TutorRequest {
  student: { firstName: string; level: StudyLevel };  // sem e-mail, sem sobrenome
  subjectName: string | null;
  study: StudyData;          // tópicos, aulas, trabalhos, plano de hoje; study.today = data local
  materials: MaterialHit[];  // até 4 trechos
  history: LlmTurn[];        // até 12; a última é a pergunta
}
export interface LlmClient {
  readonly mode: 'demo' | 'openrouter' | 'anthropic';
  stream(req: TutorRequest, signal?: AbortSignal): AsyncIterable<string>;
}
export class LlmError { code; message; discardPartial }
```

**A tradução para modelos de texto** (`chat/prompt.ts`): `renderTutorPrompt(req)` devolve as partes na ordem do cache: `rules` (texto fixo, igual para todo aluno), `situation` (nome, nível, disciplina e `<dados_do_aluno>`), `earlier` (conversa), `turnData` (`<materiais_da_disciplina>` desta pergunta) e `question`. Demo lê os fatos direto; OpenRouter junta tudo com `toPlainChat`; Claude manda blocos.

**Onde ficam as peças:** a janela de 12 mensagens, a busca nos materiais (com falha tolerada) e o plano de hoje (`studyPlanContext`) ficam em `turn.ts` (`buildRequest`). Limite de 20 por minuto e "um stream por aluno" ficam na rota, porque precisam responder 429 em JSON antes de abrir o SSE. Quando o candidato 1 existir, `loadStudyData` + `studyPlanContext` viram uma chamada só, num lugar só.

**Teste de remoção:** apagar `turn.ts` faz a ordem de gravação, a marca de interrompido, o descarte na recusa e a normalização de erros voltarem para cada chamador. Hoje há um chamador (a rota), então o ganho imediato é de **localidade** (o que quem mantém ganha: um lugar e testes sem HTTP). A **alavancagem** (o que quem chama ganha) cresce com os próximos chamadores: modos do Tutor, coach de trabalhos, prática com os materiais. O seam passa no teste com folga: três adapters reais.

**Alternativas consideradas:**
- *Só acrescentar um adapter Claude ao `LlmRequest` atual.* É o mais barato, mas o `system` em string única não permite pontos de cache entre regras e dados, e o pedido ganharia uma terceira representação. Não escolhi.
- *Managed Agents* (a Anthropic hospeda o loop e um contêiner). Está em beta, cobra tempo de sessão e guarda o histórico da sessão fora do SQLite do app. Para um turno de chat sem ferramentas é demais. Não escolhi.
- *Biblioteca multi-provedor ou camada compatível com OpenAI.* Perde o que interessa no Claude (cache por bloco, reserva em recusa, `stop_reason`). Não escolhi.

## O que o spike provou

Construído (patch em `spikes/candidato-4.patch`, commit local `d934c83` no worktree):

- `apps/api/src/modules/chat/turn.ts` (novo, 125 linhas): o turno.
- `routes.ts`: handler de 106 para 34 linhas. O contrato SSE (`user`, `token`, `done`, `error`) não mudou; o front não foi tocado.
- `llm.ts`, `prompt.ts`, `demo.ts`, `openrouter.ts`: pedido único e tradução por adapter.
- `anthropic.ts` (novo, 113 linhas): adapter Claude com `@anthropic-ai/sdk` 1.18.0, `client.beta.messages.stream`, modelo `claude-opus-5-5` (via `ANTHROPIC_MODEL`), raciocínio adaptativo (`thinking: {type: 'adaptive'}`), `output_config.effort: 'low'`, `max_tokens: 8192`, `cache_control` nos dois blocos do system, `fallbacks: 'default'` com o beta `server-side-fallback-2026-07-01` (se os classificadores recusarem, a API tenta de novo num modelo de reserva no mesmo stream). Depois do stream ele olha o `stop_reason` (o motivo de parada): `refusal` vira `ai_refused` e descarta o parcial; `max_tokens` vira `ai_truncated`. Erros do SDK são mapeados pelas classes tipadas (401/403, 402, 429, 529, 5xx, rede).
- `server.ts` e `config.ts`: `ANTHROPIC_API_KEY` > `OPENROUTER_API_KEY` > demonstração. `packages/contracts/src/auth.ts:55`: `aiMode` ganhou `'anthropic'`.
- `docs/deploy.md` e `.env.example`: novas variáveis. `e2e/google.mjs:93` e `e2e/lex.mjs:180`: passam a apagar `ANTHROPIC_*` do ambiente, como já faziam com `OPENROUTER_*`; sem isso, uma chave no terminal faria o e2e gastar dinheiro.

Testes novos (26), sem HTTP:
- `test/tutor-turn.test.ts` (8): ordem dos eventos e gravação, janela de 12, nada de e-mail ou sobrenome no pedido, falha com parcial, recusa sem gravar parcial, erro inesperado, resposta vazia, cancelamento, e "Demo e IA veem os mesmos fatos".
- `test/anthropic.test.ts` (18): forma do pedido, bloco de regras idêntico para alunos diferentes, materiais junto da pergunta e fora do system, conversa começando no aluno, regra de integridade em todo pedido, só texto repassado (raciocínio ignorado), recusa, corte, 6 erros do SDK, cancelamento. Dois testes usam o **SDK de verdade** contra um servidor falso em 127.0.0.1: o SDK mandou `POST /v1/messages`, `anthropic-beta: server-side-fallback-2026-07-01`, `anthropic-version: 2026-10-21`, `Authorization: Bearer` e o corpo esperado, e o adapter leu o stream e a recusa.

Testes que mudaram: 13 corpos de teste em 5 arquivos, mais 5 classes de IA falsa. Nenhum foi apagado. Onze só trocaram `req.system` / `req.context` por `renderTutorPrompt(req)` / `req.study`. Dois mudaram de sentido de propósito: a numeração condicional das regras 8 e 9 virou texto fixo (por causa do cache).

Comandos (no worktree `c4`):
- `cd apps/api && npx vitest run` → **339 passed, 1 skipped** (base: 313 + 1; os 313 seguem passando).
- `cd apps/web && npx vitest run` → **259 passed**.
- `npm run typecheck` → **exit 0**.

O spike **não** provou: nenhuma chamada real foi feita. Não medi se o cache acerta (`usage.cache_read_input_tokens`), quantos tokens têm as regras (2.033 caracteres; estimo 450 a 580 tokens, perto do mínimo de 512 do Opus 5.5 para cachear), a qualidade das respostas com o prompt reorganizado, a demora até o primeiro pedaço com raciocínio ligado (no Opus 5.5 ele não desliga), nem a reserva em recusa de verdade. A imagem Docker não foi construída e o e2e não rodou (proibido pelo brief).

## Custos e riscos

**Custo por turno (estimativa).** Suposições: amostra realista medida com `renderTutorPrompt` (regras 2.033 caracteres, situação 1.456, 4 trechos 2.988), mais 11 mensagens de histórico (~8.100 caracteres) e cerca de 4 caracteres por token. Isso dá ~3.700 tokens de entrada, ~870 cacheáveis. Saída: ~400 tokens de texto mais 200 a 1.000 de raciocínio em `low`. Preços da tabela da skill (cache de 2026-11-03).
- `claude-opus-5-5` ($4/$20 por milhão; leitura de cache $0,20): ~US$ 0,011 de entrada + US$ 0,012 a 0,028 de saída ≈ **US$ 0,024 a 0,044 por turno**, ou US$ 24 a 44 por mil perguntas. O cache economiza ~US$ 0,003 por turno (8 a 14%): o histórico e a saída pesam mais que as regras.
- Padrão atual (`anthropic/claude-haiku-4.5` no OpenRouter, `config.ts:111`; preço Anthropic $1/$5, o do OpenRouter não conferi): ≤ US$ 0,007 por turno. O Opus 5.5 sai de 3 a 6 vezes mais caro.
- `ANTHROPIC_MODEL` troca o modelo sem código, mas o pedido só serve para modelos atuais (raciocínio adaptativo e `effort`); `claude-haiku-4-5`, por exemplo, recusaria o pedido (400). O Claude Haiku 5.5 aceita, mas não tem reserva no servidor: recusa volta como `ai_refused`.

**Riscos.**
- Gasto acidental: `ANTHROPIC_API_KEY` é um nome comum no terminal de quem usa ferramentas da Anthropic. Com ele exportado, `npm run dev` passa a usar o Claude pago. O e2e foi protegido; o dev, não.
- Prompt reorganizado: regras sem o nome do aluno e com numeração fixa; materiais junto da pergunta e não no system. Pode mudar o tom das respostas. Precisa de uma rodada manual com chave antes de ligar.
- Recusa no meio da resposta: o servidor descarta o parcial, mas a tela continua mostrando os pedaços já recebidos até recarregar (`apps/web/src/pages/Tutor.tsx:149-152`). O aviso do modo demonstração ainda cita só `OPENROUTER_API_KEY` (`Tutor.tsx:233`).
- `max_tokens: 8192` é um teto de custo (a skill sugere 64.000 em streaming). Resposta longa demais vira `ai_truncated` com o parcial gravado.
- Produção: duas variáveis novas (`ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`) e uma dependência nova (`@anthropic-ai/sdk` 1.18.0, que traz 6 pacotes no lockfile). Sem migração de dados. `/api/config` pode responder `"aiMode":"anthropic"`.
- Curva de aprendizado: gerador assíncrono (`async function*`), o SDK e testes com cliente falso. O `turn.ts` tem 125 linhas e um comentário com as invariantes.

**Privacidade (LGPD).** Vai ao provedor: primeiro nome, nível, nomes das disciplinas, tópicos, aulas (data e sala), trabalhos com notas, plano de hoje, trechos dos materiais e as últimas 12 mensagens. Não vai: e-mail, sobrenome, id do aluno (os testes conferem). Notas são dado pessoal: o aviso aos alunos precisa dizer isso.

**Integridade acadêmica.** A regra 4 ("Nos trabalhos, ajude a planejar, pesquisar e revisar, mas não escreva o trabalho por ele") ficou no bloco fixo e um teste garante que ela vai em todo pedido ao Claude. O coach de trabalhos com saída estruturada (critério → comentário) não foi feito.

## Como isso ajuda a IA no app

- **Modos do Tutor** (socrático, prática com materiais, coach de trabalhos, coach do plano): viram um campo `mode` no `TutorRequest`, com um bloco de regras fixo por modo. Cada modo continua cacheável e a rota não muda.
- **Plano de estudos:** o plano de hoje entra no pedido em um lugar só (`turn.ts`), e a demo mostra o mesmo plano que a IA vê (teste em `tutor-turn.test.ts`).
- **Ações propostas pela IA** (candidatos 3 e 5): o adapter Claude passa a repassar uso de ferramenta, o turno valida contra o schema das ações e emite `{ type: 'proposal' }`, e a rota ganha uma linha na moldura SSE.
- **Botão "Fazer com o Tutor"** e outros pontos de entrada usam o mesmo turno, testado sem HTTP.

## Plano em passos pequenos

1. Pedido único: `TutorRequest`, `LlmClient.stream(req, signal)`, `renderTutorPrompt`; Demo e OpenRouter traduzem; migrar os 13 testes. (commit)
2. Extrair `runTutorTurn`; rota vira moldura SSE; somar `tutor-turn.test.ts`. (commit)
3. Opcional: passar os 16 testes de regra do turno que hoje vão por HTTP para a interface do turno, deixando 5 testes de HTTP. (commit)
4. Adapter Claude, config, contrato `aiMode`, `docs/deploy.md`, `.env.example` e a proteção no e2e. Fica dormente sem chave. (commit)
5. Front: texto do aviso de demonstração e limpar o balão parcial quando chegar `ai_refused`. (commit)
6. Com chave de teste e orçamento aprovado: `count_tokens` nas regras, dois turnos seguidos para ver `cache_read_input_tokens` maior que zero, registrar `usage` por turno, 10 perguntas reais para comparar respostas. Decidir modelo e `effort`.
7. Depois: evento `proposal` (com 3 e 5) e o modo coach de trabalhos com saída estruturada.

Os passos 1 a 4 já estão no patch; o 5 e o 6 não.

## Decisões para o grupo

1. **Provedor em produção: Claude direto ou OpenRouter?** Recomendo Claude direto quando houver chave: cache por bloco, reserva em recusa e `stop_reason` vêm do SDK oficial. Manter o OpenRouter como opção custa um arquivo (`openrouter.ts`).
2. **Modelo e esforço.** Padrão do spike: `claude-opus-5-5` com `effort: low` (o que o relatório e a skill indicam). É 3 a 6 vezes o custo do Haiku 4.5 atual pela estimativa acima. A escolha de um modelo mais barato é do grupo; recomendo decidir depois do passo 6, com números.
3. **Nome da variável da chave.** `ANTHROPIC_API_KEY` é o nome padrão, mas pode ligar o Claude sem querer no `npm run dev`. Recomendo um nome próprio, por exemplo `TUTOR_ANTHROPIC_API_KEY` (muda 1 linha em `config.ts`).
4. **As duas chaves definidas.** Hoje vale a da Anthropic, com aviso no log. Recomendo manter.
5. **Teto da resposta.** `max_tokens: 8192` como teto de custo. Recomendo manter e rever com os dados de `usage`.
6. **LGPD.** Recomendo atualizar o aviso aos alunos com a lista do que vai ao provedor (notas e trechos dos materiais incluídos) e conferir nos termos da Anthropic a retenção dos dados da API.
7. **"Um stream por aluno" no turno ou na rota?** Recomendo deixar na rota por enquanto: precisa responder 429 em JSON antes do SSE.

## Recomendação

Integrar agora os passos 1 a 4 do patch: o comportamento visível não muda, a demonstração continua o padrão, a rota deixa de crescer a cada contexto novo, e os testes do turno passam a rodar sem HTTP. Deixar o Claude desligado em produção até o grupo escolher o nome da variável, o modelo e o esforço, e até uma rodada curta com chave de teste mostrar o cache funcionando e o custo por pergunta. O candidato 1 fica mais simples depois disto, porque o Tutor passa a ler a situação do aluno em um lugar só (`turn.ts`).
