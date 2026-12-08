# Avaliação de viabilidade dos 7 candidatos de arquitetura

Data: 08/12/2026. Base: commit `d275458` da branch `claude/elegant-einstein-mx68vg`.

Origem: a [revisão de arquitetura](../revisao-arquitetura-2026-12-08.html) propôs 7 mudanças (candidatos) para preparar o EduMind para a IA dentro do app.

## Situação: implementado

As 7 propostas e a etapa 2 (a IA propõe e o aluno confirma) entraram nesta branch em 08/12/2026, na ordem recomendada abaixo. Cada etapa passou nos testes da API e da web, na checagem de tipos, no build e no teste de ponta a ponta (`npm run e2e`). As decisões para o grupo seguiram as recomendações dos agentes.

| Etapa | Candidato | Commits | O que o aluno nota |
|---|---|---|---|
| A | 7 · migrações | `34051ae` | Nada. Antes de migrar, a API copia o banco para `<banco>.antes-da-vN`. |
| B | 2 · Plano de estudos | `3e37466` | Formulário "Ajustar a semana" (prova, mais ou menos tempo, foco, trabalho pronto). O plano respeita as horas informadas e só cita "% da média" quando o aluno informou os pesos. |
| C | 6 · prazos e limites | `cbcb84a` | Início e Tutor deixam de mostrar trabalhos vencidos há mais de 7 dias. O cronômetro acima de 12 h abre o registro manual com 720 min. |
| D | 5 · domínios | `3863826` | As telas param de mostrar dado velho depois de uma mudança. |
| E | 4 · turno do Tutor e Claude | `8a2a914`, `b3621ce` | Aviso "O que o Tutor envia ao serviço de IA". Uma resposta interrompida mostra um aviso em vez de texto pela metade. |
| F | 1 · Situação do aluno | `17bb005`, `ef4d053` | "A fazer" e "Aguardando nota" no lugar de "Pendente" e "Entregue" nos trabalhos. |
| G | 3 · ações de estudo | `b85d8d4`, `90f28ef` | Nada. Metas e tópicos passam por um caminho de escrita só. |
| H | propostas da IA | `d0af2a7`, `ada8162` | O Tutor propõe metas, tópicos concluídos e ajustes do plano num cartão. Nada muda até o aluno confirmar, e a proposta vence em 24 h. |
| — | acabamento | `7fcdb1a`, `b3bfa36`, `b1e390c` | Glossário em [`CONTEXT.md`](../../../CONTEXT.md), faixa do modo demonstração no celular e rótulo das provas. |

Resultado final: API com 490 testes passando (1 pulado), web com 315, checagem de tipos e build sem erro, e2e 35/35.

**Fica para o grupo:**

- **Ligar o Claude.** Ele fica desligado até alguém definir `TUTOR_ANTHROPIC_API_KEY`. Nenhum teste chamou a API real. Falta medir custo e cache com uma chave de teste (item 11 da ordem) e conferir as ferramentas junto com o modelo reserva (`server-side-fallback`).
- **LGPD.** Revisar o texto do aviso "O que o Tutor envia ao serviço de IA" e os termos de retenção do provedor.
- **Apresentação.** `docs/apresentacao` ainda cita só o OpenRouter.

**Limites conhecidos:**

- Uma meta proposta para hoje e confirmada no dia seguinte falha (a data já passou) e o cartão mostra o erro.
- As revisões espaçadas podem passar a capacidade de um dia.
- O status de tópico "Pendente" na tela da disciplina continua com esse nome. A troca para "a fazer" valeu só para trabalhos.

As seções abaixo são a avaliação feita antes da implementação, sobre `d275458`.

## Como foi feito

1. **Um agente por candidato.** Cada agente trabalhou numa cópia separada do projeto (um *worktree* do git). As instruções que todos receberam estão em [evidencias/brief-dos-agentes.md](evidencias/brief-dos-agentes.md).
2. **O que cada agente fez:**
   - conferiu no código o que a revisão afirma;
   - desenhou o módulo proposto;
   - construiu um protótipo pequeno (um *spike*) que prova a ideia em 1 ou 2 lugares reais, mantendo os testes verdes;
   - escreveu a avaliação.
3. **O que eu conferi depois.** Rodei de novo, em cada cópia:
   - os testes da API;
   - os testes da web;
   - a checagem de tipos.

   Também conferi no código as afirmações mais fortes (os defeitos abaixo) e se cada patch se aplica sem erro sobre `d275458`.
4. **Limites do que foi testado:**
   - Nenhum agente rodou o e2e nem servidores, porque as 7 cópias dividiam as mesmas portas.
   - Ninguém chamou uma IA de verdade: não havia chave e isso custaria dinheiro.

Arquivos desta pasta:

| Arquivo | O que é |
|---|---|
| `candidato-1.md` … `candidato-7.md` | A avaliação completa de cada candidato |
| `spikes/candidato-N.patch` | O protótipo de cada candidato, como diferença sobre `d275458` |
| `evidencias/` | Saídas de testes que falharam antes da correção, scripts de medida e as instruções dos agentes |

## Resultado

| # | Candidato | Veredito | Esforço (estimativa) | Risco | Testes do spike: API · web |
|---|---|---|---|---|---|
| 1 | [Situação do aluno](candidato-1.md) | Fazer agora | P | Baixo | 324 (+11) · 259 |
| 2 | [Plano de estudos e ajustes](candidato-2.md) | Fazer agora o motor, os ajustes e um formulário. A IA propõe ajustes só depois do 3 e do 4 | M | Baixo | 327 (+14) · 259 |
| 3 | [Ações de estudo](candidato-3.md) | Fazer agora o núcleo. As propostas da IA vêm depois do 4 | P (núcleo), M com propostas | Baixo | 323 (+10) · 259 |
| 4 | [Turno do Professor Tutor e Claude](candidato-4.md) | Fazer agora o turno como módulo. O Claude entra em produção só depois de medir o custo com uma chave de teste | M | Baixo na reorganização, médio ao ligar o Claude | 339 (+26) · 259 |
| 5 | [Eventos do chat e atualização por domínio](candidato-5.md) | Fazer agora o mapa e os eventos no contrato. Extrair o stream do Tutor para um hook fica para depois | P | Baixo | 313 · 277 (+18) |
| 6 | [Regras de prazo repetidas no front](candidato-6.md) | Fazer agora, só prazos e limites | P | Baixo | 332 (+19) · 260 (+1) |
| 7 | [Custo de ligar um módulo novo](candidato-7.md) | Não montar o framework de módulos. Aplicar já as 3 proteções de migração | P | Baixo | 319 (+6) · 259 |

**Base de comparação** (`d275458`): API com 313 testes passando e 1 pulado, web com 259. Nos 7 spikes:
- a checagem de tipos terminou sem erro;
- o teste pulado continua pulado;
- os números acima são os que eu obtive ao rodar de novo.

**Testes antigos que mudaram:**
- No 4, mudou o corpo de 13 testes. Em 11 foi só troca mecânica de chamada. Em 2 a mudança é de propósito: a numeração das regras do prompt ficou fixa, para o cache funcionar.
- No 2, mudou 1 teste, que fixava 125 min por dia.
- Nos outros, nenhum.

**Escala de esforço:** P é até 1 dia e M é de 2 a 4 dias, para uma pessoa que já conhece o código.
- Somando as estimativas dos agentes, os 7 dão de 8,5 a 11,5 dias de trabalho, mais o tempo de juntar os spikes (veja "Conflitos" abaixo).
- A etapa de propostas da IA (tabela de propostas, cartão de confirmação e ferramenta no Tutor) soma mais 2 a 4 dias.
- São estimativas, não medidas.

## Defeitos que já existem no app

Os agentes acharam defeitos reais. Cada um foi provado por um teste que falha em `d275458` e passa no spike. Também conferi o código de cada um.

1. **Trabalhos antigos escondem o próximo prazo** (candidatos 1 e 6). O LEX importa "Em atraso" e "Não enviado" como `pendente`.
   - O contexto do Tutor lista até 8 pendentes, do mais antigo para o mais novo, sem janela de datas (`apps/api/src/modules/chat/study-context.ts:105-111`).
   - O card "Prazos próximos" do Início faz o mesmo com os 3 primeiros (`apps/web/src/pages/Dashboard.tsx:124`).
   - Resultado: com 3 trabalhos antigos o Início não mostra o que vence amanhã, e com 8 o Tutor também não. Os lembretes e o Plano já cortam vencidos há mais de 7 dias, por isso discordam do Tutor e do Início.
2. **O Plano de estudos da última entrega tem 3 erros e um limite** (candidato 2). Esse código foi feito por mim, e o spike corrige os 3 erros:
   - **Passa das horas informadas.** O motor reserva no mínimo 1 bloco por dia (`apps/api/src/modules/plan/engine.ts:148`). Com 3 h por semana em 7 dias e blocos de 50 min, o plano marca 350 min, contra 180 informados.
   - **Tópico com prazo vencido some do plano.**
   - **"Vale 100% da média" sem o aluno ter informado os pesos.** O peso padrão é 1, então um trabalho sozinho numa disciplina aparece como 100% da média. Isso aparece na captura do Plano enviada na entrega anterior.
   - **Sobrecarga (o limite).** Com 3 trabalhos para amanhã, o dia de hoje chega a 480–1.200 min, contra 100–120 de capacidade. Hoje só existe o aviso amarelo. O spike não resolve isso; a avaliação 2 propõe como resolver.
3. **Tela com dado velho** (candidato 5). Quatro casos foram provados:
   - excluir uma disciplina não atualiza as novidades do menu;
   - mudar a meta semanal não recarrega o plano;
   - renomear uma disciplina deixa o nome antigo em metas, aulas, trabalhos e conversas;
   - o fim de uma sincronização não recarrega as metas.

   Um quinto caso não tem teste: enviar materiais não recarrega o plano.
4. **Limites de formulário diferentes dos do contrato** (candidato 6):
   - O cronômetro não tem teto. Uma sessão de 13 h manda 780 min, a API recusa com 422 (o máximo é 720) e o tempo fica preso no aparelho.
   - A meta semanal vai até 100 h no front e até 168 h no contrato.
5. **"Hoje" em UTC** (candidato 1). `/stats/week` sem data, às 22h30 de domingo em São Paulo, devolve a semana seguinte, enquanto o Plano diz que hoje é domingo. As telas atuais não são afetadas, porque a web sempre manda a data.
6. **Escritas sem conferência** (candidato 3):
   - A regra "a disciplina é do aluno" de `insertGoal` existia só num comentário.
   - "Levar para as metas" gravava sem validar.

   Os dois funcionam hoje por coincidência.

**Dois riscos ainda escondidos:**

- **Migração que apaga dados** (candidato 7). As migrações rodam com as chaves estrangeiras ligadas (`apps/api/src/db/db.ts:39`). Mudar um `CHECK` no SQLite exige recriar a tabela. Com as chaves ligadas, isso apaga em cascata, sem erro, as linhas que dependem dela. Recriar `users` apagaria os dados de todos os alunos.
  - Conferi as 7 migrações atuais: elas só adicionam colunas, então nada se perdeu.
  - Os candidatos 2 e 3 vão trazer migrações novas, por isso a proteção do spike 7 deve entrar antes delas.
- **Gasto com IA sem querer** (candidato 4). Os testes `e2e/google.mjs` e `e2e/lex.mjs` limpavam `OPENROUTER_*`, mas não `ANTHROPIC_*`. Uma chave no terminal faria esses testes gastarem dinheiro.
  - O spike corrige os dois testes.
  - O `npm run dev` continua exposto. A proposta é usar um nome de variável próprio, como `TUTOR_ANTHROPIC_API_KEY`.

## Onde a revisão de arquitetura errou ou exagerou

- **Candidato 7.** "8 arquivos por módulo" só vale para módulos que trouxeram um serviço externo (Google com 8, materiais com 9). O plano precisou de 5, e 2 deles eram só um número fixo em testes. Nenhum dos 15 merges teve migração dos dois lados.
- **Candidato 1.** "Pendente = sem nota" na Projeção não é divergência: é outro conceito, documentado. A divergência real são 5 janelas de datas diferentes para "pendente". O "hoje" em UTC não afeta as telas atuais.
- **Candidato 5.**
  - "~20 invalidações" na verdade são 44 chamadas em 25 lugares, com 19 chaves.
  - "Uma meta criada pela IA não aparece no Início" é exagero hoje: a IA não grava nada, e o Início busca de novo ao abrir (os dados valem só 15 s).
- **Candidato 6.** O rótulo de prazo e o progresso não discordam entre front e servidor. O que discorda é **quais** prazos contam (defeito 1).
- **Candidato 4.**
  - O que quebra o cache do prompt não é o "Hoje é…". São três coisas: o primeiro nome do aluno na primeira linha, a numeração das regras que muda conforme o caso e os trechos de materiais no mesmo texto.
  - O seam do modelo já tinha 2 adapters. O problema era a forma do pedido.
- **Candidato 2.** O "antes" estava desatualizado: o prompt e o Tutor de demonstração já usam o plano.
- **Candidato 3.** "Agendar revisão" e "ajustar o plano" não existem como dados gravados hoje. Por isso ficam fora da primeira versão das ações.
- **Linhas de código.** Vários números de linha da revisão vinham do commit `be34d8d` e estavam desatualizados.

## Conflitos: os spikes se encaixam?

Cada spike foi feito sozinho sobre `d275458`. Testei os 21 pares com `git merge-tree`:
- 7 pares dão conflito de merge;
- o candidato 7 não conflita com nenhum;
- os conflitos se concentram em poucos arquivos.

| Arquivo | Candidatos que mexem nele |
|---|---|
| `apps/api/src/modules/plan/engine.ts` | 1, 2, 6 |
| `apps/api/src/modules/chat/routes.ts` | 1, 4, 5 |
| `apps/api/src/modules/chat/study-context.ts` | 1, 6 |
| `apps/api/src/modules/plan/routes.ts` | 1, 3 |
| `packages/contracts/src/index.ts` | 3, 6 (só as linhas de export) |

Quatro ideias aparecem em dois spikes com nomes diferentes. Ao juntar, cada uma deve virar uma só:

| Ideia | Onde aparece | Proposta |
|---|---|---|
| Janela de prazos vencidos (7 dias) | `OVERDUE_WINDOW_DAYS` no 1, `DEADLINE_OVERDUE_DAYS` no 6 | Fica a do 6, em `packages/contracts`. O 1 passa a chamá-la. Os dois agentes concordam |
| Lista de domínios alterados | `StudyDomain` no 3, `DOMAINS` no 5 | Uma lista só em `packages/contracts` |
| Eventos do chat | Eventos do turno no 4, `chatEventSchema` no 5 | Uma união só em `packages/contracts` |
| O que a IA pode propor | `tutorActionSchema` no 3, `planAdjustmentSchema` no 2 | Uma tabela de propostas e uma confirmação para os dois tipos |

## Ordem recomendada

**Etapa 0 · Consertos e proteção** (sem IA nova; corrige o que o aluno já vê):

1. **Candidato 7:** proteções de migração. Ele não conflita com nada e precisa vir antes de qualquer migração nova.
2. **Candidato 2:** correções do plano e ajustes no motor.
3. **Candidato 6:** regras de prazo em `packages/contracts` (defeito 1) e limites de formulário.
4. **Candidato 5:** mapa de atualização por domínio e eventos no contrato (defeito 3).

**Etapa 1 · Base para a IA:**

5. **Candidato 4:** turno do Tutor como módulo, com o Claude ainda desligado.
6. **Candidato 1:** Situação do aluno, usando as regras do 6. Fica mais simples sobre o turno do 4.

**Etapa 2 · A IA propõe e o aluno confirma:**

7. Candidato 3: núcleo das ações.
8. Tabela de propostas, que vale para as ações do 3 e os ajustes do 2.
9. Ferramenta de propor no turno do Tutor (4).
10. Eventos `proposal` e `changed` no chat (5).
11. Medir custo e cache com uma chave de teste e só então ligar o Claude em produção.

Essa ordem segue as dependências entre os candidatos e reduz os conflitos. O 2 entra antes do 6 e do 1 porque os três mexem em `engine.ts`. O 1 entra depois do 6, para adotar a regra dele, e depois do 4, porque o Tutor passa a ler a situação num lugar só. O 3 entra no fim, porque conflita com o 1 em `plan/routes.ts`.

## Decisões para o grupo

As mais importantes, juntando as avaliações. Cada uma traz a recomendação do agente. A lista completa está no fim de cada avaliação.

1. **Trabalho vencido há mais de 7 dias sai do Início e do Tutor?** Recomendação dos agentes 1 e 6: sim, como já fazem os lembretes e o Plano. Depois, o Tutor pode receber só uma contagem, para sugerir marcar como entregue.
2. **Pesos dos trabalhos.** O plano deixa de citar "% da média" quando o aluno não informou pesos. Recomendação do agente 2: pedir os pesos na tela de Notas e criar uma coluna "peso informado".
3. **Provedor e modelo do Tutor.** Recomendação do agente 4:
   - usar Claude direto pelo SDK oficial;
   - modelo `claude-opus-5-5` com esforço `low`;
   - decidir só depois de medir o custo.

   A estimativa do agente é de US$ 0,024 a 0,044 por pergunta, 3 a 6 vezes o Haiku 4.5 de hoje no OpenRouter. O cache economiza só de 8 a 14%.
4. **Nome da variável da chave.** Usar um nome próprio, como `TUTOR_ANTHROPIC_API_KEY`, para o `npm run dev` não ligar a IA paga sem querer.
5. **LGPD.** Atualizar o aviso aos alunos com o que vai para o provedor de IA (notas e trechos dos materiais incluídos) e conferir nos termos a retenção dos dados.
6. **Propostas da IA:**
   - sempre com confirmação do aluno;
   - vencem em 24 h;
   - a IA nunca apaga nada e nunca mexe em nota, peso, sessão de estudo, conta ou dados do LEX (lista completa na avaliação 3).
7. **Cópia do banco antes de migrar.** Recomendação do agente 7: aceitar a cópia automática no volume e apagar à mão as antigas. Adotar também a regra "migração só acrescenta".
8. **Nomes no código.** Ações e domínios em inglês (`goal.create`, `goals`), como o resto do código. As telas continuam em português.

## Como usar um spike

Os patches valem sobre `d275458`, o commit atual desta branch, e cada um foi testado sozinho. Para experimentar um:

```bash
git apply docs/arquitetura/viabilidade/spikes/candidato-7.patch
```

Para juntar vários, siga a ordem acima e resolva os conflitos da tabela. As branches locais `spike/candidato-N` existiam só no ambiente onde os agentes trabalharam. Os patches são a cópia que fica.
