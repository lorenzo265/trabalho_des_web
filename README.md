# EduMind — Organizador de Estudos com IA (Projeto G2)

PoC **local** (só `localhost`) em TypeScript, com foco no frontend. O projeto está dividido em três frentes:

| Frente | Pasta | O que faz |
|---|---|---|
| **1. Telas** | `apps/web` | Interface React (mobile-first): Login, **Hoje**, **Trabalhos** (e a trilha de cada trabalho), **Tutor** (propostas com confirmação), **Matérias**, Plano de estudos, Calendário, Desempenho, Perfil, Admin |
| **2. Acessos** | `apps/api` (módulos `auth`, `access`, `admin`) | Cadastro/login, sessão por dispositivo, **log de acesso**, área do administrador |
| **3. Aulas** | `apps/scraper` (+ `sync`/`lessons`/`changes`/`calendar` na API) | Scraper Playwright que lê disciplinas, aulas e trabalhos (com um portal mock para desenvolver), detecta o que mudou a cada sincronização e exporta a agenda em `.ics` |

Os três conversam só pelos schemas de `packages/contracts`. Detalhes, modelo de dados, API e fluxogramas:
[`docs/superpowers/specs/2026-10-23-poc-estrutura-stack.md`](docs/superpowers/specs/2026-10-23-poc-estrutura-stack.md).

## Como rodar

Requisitos: Node 22+. Na primeira vez: `npm install` e `npx playwright-core install chromium` (só para o scraper).

```bash
cp .env.example .env     # opcional
npm run seed             # dados de demonstração (aluno demo + admin)
npm run dev              # api (3001) + web (5173) + portal mock (4010)
```

Abra <http://localhost:5173>. Logins de demonstração criados pelo `seed`:
`aluno@edumind.local` / `aluno12345` e (admin) `admin@edumind.local` / `admin12345`.

Outros comandos: `npm test`, `npm run typecheck` (o GitHub Actions roda os dois, mais `build`, o `e2e`, o `e2e:pwa` e o `e2e:google`, em [`.github/workflows/ci.yml`](.github/workflows/ci.yml)), `npm run scrape` (roda o scraper pela linha de comando),
`npm run e2e` (teste de ponta a ponta no navegador, com a pilha no ar), `npm run e2e:shots` (também grava as capturas de tela em `docs/entrega/telas/`),
`npm run e2e:pwa` (app instalável e uso sem conexão, no build de produção; veja abaixo)
e `npm run e2e:google` (login com Google contra um Google de teste; depois de `npm run build`).

`npm run recon -- <endereço-do-portal> --mask "Seu Nome"` abre o portal real num navegador visível e salva as páginas que
você escolher, sem scripts e com dados pessoais mascarados, para escrever o adaptador da faculdade:
[`docs/recon/`](docs/recon/README.md).

## O que o app faz além do básico

- **Navegação em quatro itens:** *Hoje* (o que entregar e as provas próximas, com um resumo do dia gerado por regras, sem IA), *Trabalhos*, *Tutor* e *Matérias*. Plano de estudos, Calendário e Desempenho ficam em *Mais* (barra lateral) e no *Perfil* (celular). O app não planeja horários: o que importa é a data de cada entrega.
- **Tipo da atividade** ([ADR 0006](docs/adr/0006-tipo-da-atividade.md)): o LEX não diz se uma coluna de notas é prova, trabalho ou exercício, então o app deduz pelo **nome** (regras fixas em `packages/contracts/src/assignmentKind.ts`, sem IA) e mostra o tipo ao lado do prazo. Na dúvida fica sem tipo, para nunca tirar um trabalho da lista de entregas por engano. A prova vai para *Não deixe passar* em *Hoje* (junto com as que o aluno informou), não conta como entrega e abre com o atalho de estudar com o Tutor. O aluno corrige o tipo na tela da atividade e a correção não é desfeita pela sincronização. Limite: o prazo é o da coluna do LEX, que numa prova pode ser o fim da janela e não o dia da prova.
- **Trilha do trabalho** (`/trabalhos/:id`, [ADR 0005](docs/adr/0005-trilha-do-trabalho.md)): cada trabalho tem sete etapas (entender o enunciado, descobrir o que falta saber, aprender o que falta, planejar, fazer, conferir, entregar e fechar) que o aluno pode pular, uma **Política de IA** por atividade (Sem IA, Entender, Orientar) e o **Tutor em modo trabalho**: ele ensina a matéria e comenta o que o aluno fez, por uma **Escada de dicas** (pergunta, pista, passo parcial, exemplo análogo, encaminhamento ao professor) que só sobe depois de uma nova tentativa, e nunca escreve nem resolve o que vale nota. As garantias são três camadas (pedidos de "faz por mim" recusados no servidor sem chamar a IA, regras no texto do Tutor e limite de tamanho da resposta) e têm limite: não impedem quem reformula o pedido, e o comportamento com o modelo real não foi medido sem chave (na demonstração as respostas são fixas). O **Registro do processo** (só contagens) é do aluno; nada vai para professor ou faculdade.
- **Novidades da faculdade:** a cada sincronização o app compara com a anterior e mostra trabalho novo, prazo alterado, nota lançada, aula remarcada e sala alterada (cartão em *Trabalhos*, aviso em *Hoje* e selo no menu). A primeira sincronização é só a linha de base e não gera novidades. Para ver isso na demonstração: sincronize, rode `npm run portal:mudar` (o portal mock passa a mostrar mudanças) e sincronize de novo; `npm run portal:reset` desfaz. As datas do portal mock são relativas ao dia de hoje em Brasília, e os dois comandos congelam esse dia (até o próximo `portal:reset` ou até o portal reiniciar): assim a virada da meia-noite entre uma sincronização e outra não aparece como novidade.
- **Lembretes de prazo** em *Hoje*: o que vence hoje, amanhã, em até 3 dias ou venceu há até 7 dias; dá para dispensar, e o lembrete volta se a urgência aumentar. Não há push nem e-mail (fora do PoC). A regra de quais prazos contam é uma só, em `packages/contracts/src/deadlines.ts`, usada pelo front (lembretes, *Prazos próximos*) e pela API (Tutor, plano): trabalho a fazer que venceu há mais de 7 dias sai dessas listas e continua na tela *Trabalhos*; o Tutor só recebe quantos são, para sugerir marcá-los como "entreguei fora do LEX".
- **Calendário** (mês e semana) com aulas e prazos nas cores das disciplinas e **exportação `.ics`** para Google Agenda, Outlook ou Calendário da Apple. O arquivo é um download autenticado (não é um feed assinável: o app roda só em `localhost`).
- **Notas e projeção** por disciplina (aba *Trabalhos*): média ponderada, meta de média e *quanto preciso tirar* nos trabalhos que faltam. Meta e pesos são do aluno e o sync não os sobrescreve; a nota, o prazo e a situação vêm da faculdade. Mudar um peso marca o trabalho como "peso informado": é isso que libera o plano a dizer "vale X% da média".
- **Modelo do Tutor:** o padrão é a **demonstração** (respostas simuladas, sem chave e sem custo). Com `TUTOR_ANTHROPIC_API_KEY` o Tutor usa o Claude pelo SDK oficial da Anthropic (modelo e esforço em `TUTOR_ANTHROPIC_MODEL` e `TUTOR_ANTHROPIC_EFFORT`, cache de prompt, recusa e corte tratados); com `OPENROUTER_API_KEY`, o OpenRouter (modelo em `LLM_MODEL`; com modelo grátis, ponha reservas em `LLM_FALLBACK_MODELS`, porque o provedor grátis recusa pedidos nos horários de pico). Se as duas chaves existirem, vale a da Anthropic e o log avisa. O nome da variável do Claude é próprio para que um `ANTHROPIC_API_KEY` do seu terminal não ligue a IA paga sem querer. Com IA real, a tela do Tutor avisa o aluno do que é enviado (inclusive notas e trechos dos materiais). O custo com chave real ainda não foi medido (ver `docs/deploy.md`). Cada turno é um módulo (`runTutorTurn`, em `apps/api/src/modules/chat/turn.ts`) que devolve os eventos do contrato SSE; a rota só os emoldura.
- **Tutor com contexto:** além do nome da disciplina, o Tutor recebe tópicos em aberto, próximas aulas, trabalhos a fazer com prazo e, na conversa de uma disciplina, a média atual e quanto precisa tirar nos trabalhos sem nota (limitados, e tratados como dados, nunca como instruções). Tudo vem da *Situação do aluno* (`apps/api/src/modules/situation/`), lida uma vez por mensagem e a mesma que o Plano de estudos usa. Na tela e no texto do Tutor, trabalho `pendente` do LEX aparece como **a fazer**, e entregue sem nota como **aguardando nota**.
- **Tutor que propõe, você confirma:** quando você pede uma mudança no chat ("terminei normalização", "tenho prova de Redes na sexta"), o Tutor não altera nada sozinho: ele prepara uma **proposta** (concluir um tópico, criar ou mover uma meta dos próximos 7 dias, marcar um trabalho como entregue fora do LEX, avisar uma prova, pouco tempo na semana ou foco) que você confirma ("Confirmar") ou recusa ("Agora não") num cartão dentro da conversa, que continua lá ao recarregar e, depois de confirmado, mostra "Feito" com o link para o Plano de estudos, a matéria ou a tela Hoje; vale por 24 h e é conferida de novo na hora de aplicar. O Tutor nunca apaga nada nem mexe em notas, pesos, tempo estudado ou dados do LEX. A API é `GET /api/chats/:id/proposals` e `POST /api/proposals/:id/confirm|reject`. Funciona com o Claude (ferramentas) e na demonstração (frases fixas, sem custo); o OpenRouter é só texto.
- **Materiais da disciplina (PoC):** na aba *Materiais* da disciplina o aluno envia o .zip que o favorito do LEX baixou. Os arquivos ficam guardados na conta dele, organizados pelas pastas do LEX, e abrem no navegador. O texto de PDF, PPTX, DOCX, HTML e TXT é extraído em segundo plano e indexado (SQLite FTS5, sem acento); a cada pergunta, o Tutor recebe os trechos mais relevantes daquela disciplina e cita a fonte (`[aula1.pdf, p. 3]`). Os trechos vão no prompt como dados, nunca como instruções, e com uma IA real saem para o serviço de IA; o aluno desliga isso no Tutor ou no Perfil (`users.ai_share_materials`).

- **Diagnóstico e Plano de estudos** (*Plano de estudos* no menu, cartão *Plano de hoje* em *Hoje*, quando há plano):
  - **Diagnóstico** (`/plano/diagnostico`): 13 perguntas sobre tempo, foco, hábitos, prazos, ansiedade e distrações. Não mede "estilo de aprendizagem", que não tem evidência.
  - **Plano dos próximos 7 dias:** montado com os dados do aluno (notas e quanto falta para a meta, prazos e o peso de cada trabalho, tópicos, aulas e tempo estudado) e com técnicas comprovadas:
    - revisão espaçada;
    - prática de recuperação;
    - prática intercalada;
    - autoexplicação;
    - trabalhos em etapas com prazo interno;
    - autoavaliação com critérios.
  - **Em cada tarefa:** o porquê, a técnica e um atalho para fazer com o Tutor IA (o pedido já vem escrito, e o tutor faz perguntas em vez de entregar a resposta).
  - **Sem passar das horas:** cada dia tem um tempo de estudo (blocos inteiros que cabem nas horas por semana) e a soma da semana nunca passa do que o aluno informou. As etapas de um trabalho têm tamanho em minutos (não dependem do foco) e se espalham pelos dias com tempo livre antes do prazo; quando mesmo assim não cabe, o dia fica com um aviso amarelo. O "% da média" só aparece quando o aluno informou os pesos da disciplina.
  - **Ajustar a semana** (formulário na tela do plano, funciona sem chave de IA): *prova* (questões, simulado e revisão dos erros nos dias antes, até 60 dias à frente), *tempo* (horas por semana só por um período, no máximo 14 dias) e *foco* (mais tempo para uma matéria, no máximo 14 dias). A lista de tipos é fechada: não existe ajuste de nota, peso ou prazo. Os ajustes ficam guardados, aparecem numa lista com "Remover" e somem sozinhos quando vencem. O formulário também tem **"Entreguei um trabalho fora do LEX"** (e-mail, papel): não é ajuste do plano, é uma anotação no próprio trabalho (`PATCH /api/assignments/:id` com `deliveredOutside`, ou o botão no trabalho na tela *Trabalhos*); o plano para de marcar etapas dele, o LEX segue dono da situação e a anotação se desfaz com um clique.
  - **Levar para as metas do dia:** copia as tarefas de um dia para as Metas.
  - **Tutor IA:** com o diagnóstico feito, o tutor também recebe o modelo de estudo e o plano de hoje.
  - **Pesquisa com as fontes:** [`docs/pesquisa/tecnicas-de-estudo.md`](docs/pesquisa/tecnicas-de-estudo.md). Código: `apps/api/src/modules/plan/` (motor puro em `engine.ts`) sobre `apps/api/src/modules/situation/` (leitura e regras).

## App instalável (PWA)

O EduMind se instala na tela inicial do celular (e no computador) e abre sem internet:

- **Instalar:** no Android/Chrome, pelo botão **Instalar app** em *Perfil* (ou no menu do navegador); no iPhone, Safari → Compartilhar →
  *Adicionar à Tela de Início*. No computador, também aparece **Instalar app** na barra lateral. Ícones e manifesto em `apps/web/public/`
  (`npm run icons -w @edumind/web` gera os ícones de novo a partir do logo).
- **Sem conexão:** o service worker (`apps/web/src/pwa/sw.ts`, gerado como `/sw.js` no build) guarda os arquivos do app na instalação e,
  com conexão, a última resposta de cada consulta da conta. Sem internet o app abre com esses dados e mostra a faixa *Sem conexão*;
  alterações pedem conexão. Área do admin, sessão do LEX, estado da sincronização e arquivos `.ics`/`.csv` **nunca** são guardados, e os
  dados guardados são apagados no login, no logout e quando a sessão expira.
- **Versão nova:** depois de um deploy, o app mostra *Há uma versão nova do EduMind* com o botão **Atualizar**.
- **Onde funciona:** só no build de produção (em `npm run dev` o service worker fica desligado) e só em HTTPS ou `localhost`
  (o deploy em [`docs/deploy.md`](docs/deploy.md) já usa HTTPS). Para testar localmente:

```bash
npm run build && npm run seed
WEB_DIST=$PWD/apps/web/dist npm run start -w @edumind/api   # abre em http://localhost:3001
npm run e2e:pwa                                            # em outro terminal
```

## Login com Google

Com `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` configurados, o botão **Entrar com Google** do login e do cadastro fica ligado
(sem eles, aparece "em breve"). O fluxo é todo no servidor (OAuth 2.0 + OpenID Connect com PKCE, em
`apps/api/src/modules/auth/google*.ts`) e o login entra no log de acessos com o método **Google**.

- Primeiro acesso pelo Google cria a conta (sem senha). Quem já tem conta com senha conecta o Google em *Perfil → Conta Google*;
  o Google nunca se liga sozinho a uma conta existente só porque o e-mail é igual.
- Como criar as credenciais no Google Cloud e o endereço de retorno: [`docs/deploy.md`](docs/deploy.md#login-com-google).
- `npm run e2e:google` testa o fluxo inteiro no navegador sem o Google real: o script sobe um Google de teste e uma API própria
  (porta 3002) apontando para ele.

## Entrega da aula (23/10)

[`docs/entrega/`](docs/entrega/) reúne o documento **ProjetoG2_261023** (`.docx` e `.pdf`), com a equipe, as telas de acesso,
o modelo de dados do acesso e do log, o fluxograma de acesso e registro do log e a área do administrador. As capturas
(`telas/`) e os diagramas (`diagramas/`) são gerados por `npm run e2e:shots` e pelos arquivos `.mmd`.

## Relatório final

[`docs/entrega/RelatorioFinal_EduMind.docx`](docs/entrega/RelatorioFinal_EduMind.docx) (e `.pdf`): proposta × entregue, arquitetura,
telas, modelo de dados, segurança, testes, deploy e limitações. Gerado por `python3 docs/entrega/build_relatorio_final.py`, com os
diagramas `docs/entrega/diagramas/*-final.mmd` / `fluxo-acesso-google.mmd` e as capturas 19–25 de `docs/entrega/telas/`
(23–25 por `node docs/entrega/capturas_final.mjs`, com o build de produção no ar).

## Proposta do trabalho final (26/10)

[`docs/proposta/`](docs/proposta/) tem a proposta em PDF (`PropostaTrabalhoFinal_EduMind.pdf`: grupo, identidade visual, escopo,
responsáveis, cronograma e objetivos), o logo (`logo-edumind.svg`/`.png`) e o texto para o fórum (`post-forum.txt`).
Para regerar o PDF depois de editar `proposta.html`: `node docs/proposta/build_pdf.mjs`.

## LEX (Blackboard Learn Ultra da La Salle)

O adaptador do LEX está em `apps/scraper/src/adapters/blackboard.ts`. Como o LEX exige senha e MFA, o EduMind **nunca** faz login no
LEX por conta própria. Há dois jeitos de trazer os dados:

**1. Favorito "EduMind ← LEX" (recomendado, não instala nada).** Em *Trabalhos → Conta do LEX*, o aluno arrasta o botão
**EduMind ← LEX** para a barra de favoritos uma vez. Depois, com o LEX aberto e logado normalmente, clica no favorito: o mesmo adaptador,
empacotado no build do front (`apps/scraper/src/browser/`, plugin `lexBookmarklet` em `apps/web/vite.config.ts`), lê o LEX **dentro
da página do LEX**, só com GET na própria origem, e abre `/importar-lex` com o resultado no fragmento do endereço (`#dados=`, que não vai
a servidor nenhum). O aluno confere a prévia e clica em **Importar** (`POST /api/lex/import`, vira uma sincronização com novidades).
Senha, MFA, cookies e sessão do LEX não saem do navegador; o servidor do EduMind nem fala com o LEX.

**Materiais:** no aviso do favorito, **Baixar materiais (.zip)** percorre aulas e pastas de cada disciplina pela mesma API (só GET),
baixa os anexos (o LEX redireciona para o servidor de arquivos do Blackboard, que libera a leitura) e salva **um .zip por disciplina**
no computador do aluno, com as pastas do LEX. Documentos do Ultra sem anexo viram `.html` (sem scripts), links externos vão para
`Links externos.txt`, vídeos ficam de fora e o `LEIA-ME.txt` lista o que não entrou. Os arquivos não passam pelo servidor do EduMind
(`apps/scraper/src/browser/lex-materials.ts` e `zip.ts`). `npm run e2e:lex` testa tudo contra um LEX de teste (com CSP restritiva,
`<base href>` para outra origem como o Ultra real e um servidor de arquivos separado).

**Materiais no EduMind:** o aluno envia esse .zip na aba **Materiais** da disciplina (`POST /api/subjects/:id/materials`). O servidor
guarda cada arquivo em `MATERIALS_DIR/<aluno>/<id>` (índice na tabela `materials`), tira a pasta da disciplina e o `LEIA-ME.txt`, e
reenviar o mesmo .zip só atualiza o que mudou (sha256). O texto vai para `material_chunks` (FTS5) e o Tutor busca ali a cada pergunta
(`apps/api/src/modules/materials/`). Cota por aluno: `MATERIALS_QUOTA_MB` (1 GB); maior .zip aceito: `MATERIALS_UPLOAD_MAX_MB` (300 MB).
O `e2e:lex` baixa o .zip pelo favorito, envia na aba Materiais e confere que o Tutor responde com o texto dos PDFs.

**2. Sincronização pelo servidor (avançado).** Com `SCRAPER_SOURCE=portal`, o login é **assistido**: você entra uma vez no navegador
e o scraper reaproveita só a sessão. Rode **na sua máquina** (precisa de tela):

```bash
npm run lex:login   # abre o navegador: você entra com senha e MFA; só a sessão é gravada em data/lex-session.json
npm run lex:probe   # (opcional) lê só GETs e grava um resumo SEM valores pessoais em data/lex-probe.txt
# em .env: SCRAPER_SOURCE=portal  e  PORTAL_URL=https://lex.lasalle.edu.br
npm run scrape      # lê as disciplinas do semestre em curso e grava data/scrapes/latest.json
```

O que o LEX entrega: disciplinas do período em curso, professor, e os **trabalhos** (colunas de nota com prazo) com situação e nota
(0–10). **Aulas não vêm**: o LEX não publica horário nem sala, então `lessons` fica vazio e o EduMind esconde a interface de aulas (agenda, "próximas aulas", aba da disciplina) enquanto não houver nenhuma; não há cadastro manual (ADR 0004). A antiga tela *Aulas* virou *Trabalhos* (`/aulas` redireciona para `/trabalhos`).
Se a sessão vencer, o sync avisa para rodar `npm run lex:login` de novo.

A senha nunca passa pelo app. O arquivo de sessão vale como senha enquanto estiver ativo: fica em `data/` (fora do git) e não deve ser enviado a ninguém.

## Deploy

Imagem Docker única (API + front, LEX por HTTP, sem navegador no servidor): veja [`docs/deploy.md`](docs/deploy.md) (VPS com Docker Compose + HTTPS, ou PaaS com volume).

## Apresentação

[`docs/apresentacao/`](docs/apresentacao/): os slides da apresentação final em PDF
([`Apresentacao_EduMind.pdf`](docs/apresentacao/Apresentacao_EduMind.pdf)), o roteiro do apresentador
([`ROTEIRO.md`](docs/apresentacao/ROTEIRO.md)) e as fontes dos slides (`node docs/apresentacao/build_pdf.mjs` gera os dois de novo).

## Documentação

- [Estrutura e tech stack do PoC](docs/superpowers/specs/2026-10-23-poc-estrutura-stack.md) ← **comece aqui**
- [Vocabulário do projeto](CONTEXT.md): os termos do domínio (Situação do aluno, Plano de estudos, Ajuste do plano, Proposta...) e onde moram no código
- [Reconhecimento do portal da faculdade](docs/recon/README.md) (`npm run recon`)
- [Técnicas de estudo com evidência](docs/pesquisa/tecnicas-de-estudo.md): base do Diagnóstico e do Plano de estudos
- [Revisão de arquitetura](docs/arquitetura/revisao-arquitetura-2026-12-08.html) e [avaliação de viabilidade dos 7 candidatos](docs/arquitetura/viabilidade/README.md), com os protótipos em `docs/arquitetura/viabilidade/spikes/`
- [Fluxograma: o que a IA faz no app](docs/arquitetura/fluxo-da-ia.html): o caminho de uma pergunta ao Tutor, o que vai para o modelo, os três modos (Claude, OpenRouter, demonstração) e as propostas que o aluno confirma. Abra o arquivo no navegador; ele é gerado por `node docs/arquitetura/fluxo-da-ia.build.mjs`
- [Revisão da informação](docs/arquitetura/revisao-informacao.html): de onde vem cada dado, quem manda nele, para onde vai e quando é apagado. Traz os problemas com o arquivo e a linha onde se conferem e as 10 decisões propostas ao grupo. A primeira seção diz como cada um dos 22 problemas foi corrigido e em que commit; as decisões estão em `docs/adr/`. Abra o arquivo no navegador
- [Decisões de arquitetura](docs/adr/README.md) (`docs/adr/`): os ADRs que registram essas decisões, com contexto e alternativas descartadas
- [Briefing](docs/superpowers/specs/2026-10-09-studypilot-briefing-design.md) e [SDD](docs/superpowers/specs/2026-10-09-studypilot-sdd-design.md) — visão de longo prazo (escala)

## Contribuindo

- **Antes de nomear algo, leia o [vocabulário](CONTEXT.md)** ("a fazer", "aguardando nota", Situação do aluno, Ajuste do plano, Proposta...) e use os mesmos termos na tela, nos prompts e no código.
- **Consulta nova (um `GET` lido com `useQuery`)? Some a raiz dela em `QUERY_READS`, em `apps/web/src/lib/queries.ts`**, com os domínios que o SQL da rota lê (a lista de domínios é `DOMAINS`, em `packages/contracts/src/domains.ts`). É assim que uma escrita (formulário, evento `changed` do Tutor, sync) sabe o que recarregar. Consulta de sync, LEX, dispositivos ou administração entra em `INFRASTRUCTURE_QUERIES`. Um teste (`invalidation.test.tsx`) falha se a consulta não estiver em nenhuma das duas listas.
- **Mudou um `SELECT` de uma rota `GET`?** Confira se `QUERY_READS` ainda diz o que ela lê. Uma escrita nova invalida pelo domínio (`useInvalidateDomains()`), nunca por chave de consulta.
- **Evento novo no chat (SSE)?** Nasce em `chatEventSchema` (`packages/contracts/src/chat.ts`): o compilador cobra o turno do Tutor (`runTutorTurn` devolve esse mesmo tipo) e o `dispatch` de `apps/web/src/lib/sse.ts`.
- **Escrita nova de metas ou tópicos (rota, plano, seed, futuramente a IA)?** Passa por `applyStudyActions` (`apps/api/src/modules/actions/apply.ts`), nunca por `insert`/`update` solto: o módulo valida com o schema de `packages/contracts/src/actions.ts` (`goal.create`, `goal.update`, `topic.create`, `topic.update`), confere o dono, usa data de calendário real, mantém `done_at` e a posição do tópico, aplica o lote numa transação só e devolve o resultado de cada ação e os domínios alterados (`changed`, a lista única `DOMAINS`). Ação nova = um caso no `switch` e um schema na união. O que a IA pode propor é o recorte `tutorActionSchema` (e a lista do que ela nunca faz está escrita ao lado dele). Erro de regra de negócio em módulo é `DomainError` (`not_found`, `invalid`, `conflict`): só o `errorHandler` o traduz para 404, 422 e 409.
- **Regra nova sobre o que o aluno tem a fazer ("a fazer", "em aberto", "hoje")?** Vai em `apps/api/src/modules/situation/rules.ts`, pura, e quem lê recebe a `StudentSituation` (Plano e Tutor não fazem consulta própria). Prazos: `packages/contracts/src/deadlines.ts`.
- **Fato novo no contexto do Tutor?** Entra em `TutorRequest` (`apps/api/src/modules/chat/llm.ts`), que é o pedido único; cada modelo (demonstração, OpenRouter, Claude) o traduz. As regras fixas ficam em `TUTOR_RULES` (`prompt.ts`): texto igual para todo aluno, porque é o primeiro bloco do cache de prompt do Claude. Quem recebe ignora evento que não conhece (o PWA pode estar com um front antigo).

## Segredos

Nunca commite credenciais, `.env`, HAR, traces ou o banco `data/`.
