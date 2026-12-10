# Deploy do EduMind (com o LEX real)

Uma imagem Docker só: a API Express serve o front (build do Vite) na mesma origem e lê o LEX por HTTP, **sem navegador**
no servidor. Os dados ficam num SQLite em `/data` (precisa de volume).

## Como o LEX funciona em produção

O LEX (Blackboard Learn Ultra da La Salle) exige senha e MFA, e o EduMind **não** automatiza nem guarda isso.

**Favorito "EduMind ← LEX" (recomendado).** Em *Aulas → Conta do LEX*, o aluno arrasta o botão **EduMind ← LEX** para a barra de
favoritos (uma vez). Com o LEX aberto e logado, clica no favorito: a leitura acontece no navegador dele, na própria página do LEX, e o
EduMind abre com a prévia para importar. Não precisa de `LEX_SESSION_KEY` para isso, o servidor não guarda sessão do LEX e não fala com
o LEX. Para atualizar, o aluno clica no favorito de novo. No mesmo aviso, **Baixar materiais (.zip)** salva os arquivos de cada
disciplina no computador do aluno, direto do LEX (nada fica guardado no servidor, e o volume não cresce com isso).

**Sincronização pelo servidor (avançado).** Para o botão Sincronizar ler o LEX pelo servidor, cada aluno:

1. No próprio computador, com o projeto, roda `npm run lex:login`. Abre um navegador: entra no LEX (usuário, senha, MFA).
   Só a sessão (cookies) é gravada em `data/lex-session.json`.
2. Na tela **Aulas → Conta do LEX**, envia esse arquivo.
3. Clica em **Sincronizar**. O servidor lê só por GET (disciplinas do semestre, professor, trabalhos, status e nota).

No servidor a sessão fica **cifrada** (AES-256-GCM, chave `LEX_SESSION_KEY`), guarda só os cookies do domínio do LEX e pode ser
apagada pelo aluno em **Desconectar**. Quando o LEX recusa a sessão, ela é marcada como vencida e a tela pede para reconectar.

Limites conhecidos:

- A sessão vence depois de um tempo (medimos 45+ minutos de uso; o limite real é do LEX). Reconectar é rápido, mas é manual.
- O LEX **não publica horário nem sala de aula**: `Aulas` ficam vazias na importação (trabalhos e prazos vêm normalmente).
- É **uma instância só**: SQLite em arquivo, e os limites de tentativa (login, cadastro, chat, importação e o teto diário de IA) ficam nesse mesmo banco, na tabela `rate_limit_hits`: um deploy não os zera. Não escale horizontalmente sem trocar o SQLite.

## Variáveis de ambiente

| Variável | Obrigatória | Para quê |
|---|---|---|
| `SCRAPER_SOURCE=portal` | já é o padrão da imagem | `mock` = portal de demonstração, que só existe no `npm run dev` (precisa de navegador) |
| `PORTAL_URL=https://lex.lasalle.edu.br` | já é o padrão da imagem | tem de ser `https://` |
| `LEX_SESSION_KEY` | **sim** | cifra as sessões; mín. 16 caracteres; **se trocar, todos reconectam**. Sem ela a API não sobe |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | recomendado | cria o administrador ao subir (senha com 8+ caracteres). Se já existir uma conta com esse e-mail, ela só é promovida quando a senha confere com a dela; senão a API avisa no log e segue sem promover |
| `TUTOR_ANTHROPIC_API_KEY` | opcional | Professor Tutor com Claude, pela API da Anthropic (SDK oficial, com cache de prompt). Tem prioridade sobre `OPENROUTER_API_KEY` (se as duas estiverem definidas, o log avisa e vale a da Anthropic). **O nome não é `ANTHROPIC_API_KEY` de propósito:** quem usa ferramentas da Anthropic costuma ter essa variável no terminal, e o app ligaria a IA paga sem querer. Sem chave, o Claude fica desligado |
| `TUTOR_ANTHROPIC_MODEL` | opcional | modelo do Claude (padrão `claude-opus-5-5`; trocar por um mais barato é decisão de custo, e o pedido só serve a modelos atuais, com raciocínio adaptativo) |
| `TUTOR_ANTHROPIC_EFFORT` | opcional | quanto o modelo raciocina antes de responder: `low` (padrão), `medium`, `high`, `xhigh` ou `max`. Valor fora da lista impede a API de subir. Mais alto custa mais e demora mais |
| `OPENROUTER_API_KEY` | opcional | tutor de IA real pelo OpenRouter; sem esta e sem `TUTOR_ANTHROPIC_API_KEY` roda em modo demonstração (o padrão) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | opcional (juntos) | login com Google; sem eles o botão fica "em breve" (veja abaixo) |
| `PUBLIC_URL` | recomendado em PaaS | endereço público (`https://seu.dominio`): retorno do Google e origem aceita nos formulários, mesmo se o proxy trocar o `Host` |
| `AI_DAILY_LIMIT` | opcional | teto diário de perguntas ao Tutor por aluno (padrão `30`), só com IA real (Claude ou OpenRouter); gravado no banco, não zera com deploy nem ao apagar a conversa. A pergunta que a IA não chegou a responder (erro antes de qualquer texto) não conta. Valor que não seja um inteiro de 1 em diante impede a API de subir. Veja `docs/adr/0003-cadastro-aberto-com-teto-de-ia.md` |
| `LLM_MODEL` | opcional | modelo do tutor no OpenRouter (padrão `anthropic/claude-haiku-4.5`) |
| `LLM_FALLBACK_MODELS` | recomendado com modelo grátis | modelos de reserva, separados por vírgula, que o OpenRouter tenta na ordem quando o `LLM_MODEL` está ocupado ou fora do ar. Com `LLM_MODEL` terminado em `:free`, toda reserva também tem de ser `:free`: uma paga impede a API de subir, porque cobraria sempre que o grátis estivesse ocupado. `/api/config` mostra a contagem (`(+2 reservas)`). Veja [O Tutor responde "IA muito ocupada"](#o-tutor-responde-ia-muito-ocupada) |
| `DB_PATH`, `WEB_DIST`, `PORT`, `TRUST_PROXY`, `COOKIE_SECURE` | já definidos na imagem | `/data/edumind.db`, `/app/apps/web/dist`, `3000`, `true`, `true` |
| `MATERIALS_DIR` | não (padrão `/data/materials`) | onde ficam os arquivos que os alunos enviam na aba Materiais; fica no mesmo volume do banco |
| `MATERIALS_QUOTA_MB`, `MATERIALS_UPLOAD_MAX_MB` | não | cota por aluno (padrão `1024`) e maior .zip aceito por envio (padrão `300`). O volume precisa ter espaço para os materiais |
| `DOMAIN` | só no compose | domínio público para o HTTPS do Caddy |

A API **não sobe** com `SCRAPER_SOURCE=portal` sem `LEX_SESSION_KEY`, com `PORTAL_URL` fora de https, ou com só um dos dois
`GOOGLE_CLIENT_*` (falha cedo, com mensagem).

Gere a chave: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

## Opção A: VPS com Docker Compose (HTTPS automático)

Precisa de um domínio apontando para a VPS e das portas 80 e 443 abertas.

```bash
git clone https://github.com/lorenzo265/trabalho_des_web && cd trabalho_des_web
cp .env.example .env     # preencha DOMAIN, LEX_SESSION_KEY, ADMIN_EMAIL, ADMIN_PASSWORD (e TUTOR_ANTHROPIC_API_KEY ou OPENROUTER_API_KEY, se quiser)
docker compose up -d --build
```

Abra `https://<seu domínio>`, entre com o administrador e crie/ convide os alunos (eles se cadastram na tela de login).
Atualizar: `git pull && docker compose up -d --build`. Logs: `docker compose logs -f app`.

## Opção B: PaaS com Dockerfile (Fly.io, Render, Railway…)

- Build pelo `Dockerfile` da raiz; porta `3000` (a imagem também lê `PORT`).
- **Volume persistente em `/data`** (sem ele, o banco some a cada deploy). Uma instância só.
- Defina as variáveis da tabela acima como segredos. O HTTPS vem do provedor (`TRUST_PROXY` e `COOKIE_SECURE` já estão `true`).
- Health check: `GET /api/health`.

### Railway, passo a passo

O Railway constrói pelo `Dockerfile` da raiz e faz deploy a cada push na `main`. O endereço `https://<nome>.up.railway.app`
já vem com HTTPS, então não precisa comprar domínio.

1. **Projeto:** em <https://railway.com>, entre com o GitHub → **New Project** → **Deploy from GitHub repo** →
   `lorenzo265/trabalho_des_web`. O primeiro deploy falha por falta das variáveis: siga os passos abaixo e faça **Redeploy**.
   - **Monorepo:** o Railway detecta os pacotes e propõe um serviço para cada um (`api`, `web`, `scraper`). Fique **só com
     o `api`** (a imagem roda a API e serve o site) e apague os outros. No `api`, em **Settings**, deixe **vazios** o
     *Root Directory*, o *Custom Build Command*, o *Custom Start Command* (o comando que vale é o do `Dockerfile`; se o campo
     não aceitar vazio, use `node --import tsx apps/api/src/server.ts`) e os *Watch Paths*. Sintoma de esquecer:
     `npm error No workspaces found: --workspace=@edumind/web` no log.
2. **Volume (obrigatório):** no canvas do projeto, botão direito (ou `Ctrl+K` / `⌘K`) → **Volume**, ligado ao serviço do EduMind,
   com *mount path* **`/data`**. Sem ele, o banco some a cada deploy.
3. **Endereço:** em **Settings → Networking → Public Networking → Generate Domain**. Se pedir a porta, use **3000**.
4. **Healthcheck:** em **Settings → Deploy → Healthcheck Path**, coloque **`/api/health`**.
5. **Variáveis** (aba **Variables**; dá para colar várias de uma vez no **Raw Editor**):

   ```
   PORT=3000
   RAILWAY_RUN_UID=0
   PUBLIC_URL=https://<nome>.up.railway.app
   ADMIN_EMAIL=<e-mail do administrador>
   ADMIN_PASSWORD=<senha forte, 8+ caracteres>
   LEX_SESSION_KEY=<gerada com o comando da seção "Variáveis de ambiente">
   TUTOR_ANTHROPIC_API_KEY=<opcional: tutor de IA real com Claude>
   OPENROUTER_API_KEY=<opcional: tutor de IA real pelo OpenRouter>
   LLM_MODEL=<com OPENROUTER_API_KEY: o modelo, ex.: google/gemma-4-31b-it:free>
   LLM_FALLBACK_MODELS=<com modelo grátis: google/gemma-4-26b-a4b-it:free,nvidia/nemotron-3.5-super-vl:free>
   GOOGLE_CLIENT_ID=<opcional: login com Google>
   GOOGLE_CLIENT_SECRET=<opcional: login com Google>
   ```

   - `RAILWAY_RUN_UID=0`: o Railway monta o volume como `root` e a imagem roda como usuário comum, que não conseguiria gravar
     o banco (a API para com a mensagem *Sem permissão para gravar o banco*). É a correção que a documentação do Railway indica.
   - `PUBLIC_URL`: o endereço do passo 3, sem `/` no fim. Fixa o retorno do Google e a origem aceita nos formulários, mesmo que
     o proxy do Railway troque o `Host`.
   - `SCRAPER_SOURCE=portal` e `PORTAL_URL` já vêm na imagem. Não use `mock` no servidor: o portal de demonstração precisa de
     navegador e só existe no `npm run dev` (o sintoma é *Navegador do scraper não encontrado* ao sincronizar).
   - O Railway guarda as mudanças de variáveis como **pendentes**: clique em **Deploy** (ou **Apply changes**) para valerem.
6. **Conferir:** abra `https://<nome>.up.railway.app/api/health` (`{"ok":true}`) e `/api/config`: precisa mostrar
   `"scraperSource":"portal"`, `"googleEnabled":true` (se configurou o Google) e `"aiMode":"anthropic"` ou `"aiMode":"openrouter"` (conforme a chave que pôs). Entre com o administrador. Em **Perfil → Dispositivos conectados**, confira se aparece o **seu IP**
   (e não um IP interno: se for interno, o limite de tentativas por IP vira um só para todos; avise para ajustarmos o `TRUST_PROXY`).
   No celular Android, abra o endereço no Chrome e instale pelo **Perfil → Instalar app**.
7. **Google:** com o endereço pronto, crie o cliente OAuth (seção [Login com Google](#login-com-google)) com o retorno
   `https://<nome>.up.railway.app/api/auth/google/callback`, preencha as duas variáveis e o Railway faz o redeploy.

Cada redeploy com volume tem alguns segundos fora do ar (o Railway não sobrepõe versões quando há volume). Logs: aba
**Deployments → View logs**.

### O Tutor responde "IA muito ocupada"

A mensagem quer dizer que o OpenRouter devolveu **429**. Há duas origens, e o log de cada falha diz qual foi: procure em
**Deployments → View logs** a linha que começa com `[tutor] OpenRouter`. Ela traz o status, os modelos tentados, o provedor e a
mensagem do OpenRouter, nunca a chave.

- **Provedor do modelo grátis sem capacidade** (o caso comum; a linha cita `rate-limited upstream` ou o nome do provedor). Quem
  serve um modelo `:free` popular recusa pedidos nos horários de pico, mesmo com a cota da conta sobrando. A API já espera o
  `Retry-After` (até 3 s) e tenta mais uma vez; o que resolve de fato é `LLM_FALLBACK_MODELS`, com outros modelos grátis para o
  OpenRouter tentar na ordem. Os modelos sugeridos acima não exigem raciocínio, o que importa porque a resposta do Tutor é
  limitada a 700 tokens e um modelo que raciocina pode gastá-los todos antes de escrever.
- **Cota grátis da conta esgotada** (a linha mostra `remaining=0`). Conta do OpenRouter que comprou menos de 10 créditos tem
  50 pedidos por dia a modelos grátis, somando todos os alunos; com 10 créditos comprados uma vez, passa a 1000. A cota zera
  à 00:00 UTC (21h em Brasília), e o Tutor diz ao aluno a hora em que volta. Baixar `AI_DAILY_LIMIT` evita que poucos alunos
  esgotem a conta.

Nos dois casos a pergunta que falhou não conta no teto diário do aluno.

## App instalável (PWA)

Com HTTPS no ar, o app já pode ser instalado no celular (Perfil → **Instalar app**, ou Safari → *Adicionar à Tela de Início* no iPhone).
A cada deploy o service worker muda de versão e quem estiver com o app aberto vê *Há uma versão nova* com o botão **Atualizar**.
O `/sw.js` é servido com `Cache-Control: no-cache` (a CI confere); não coloque um CDN que guarde esse arquivo por mais tempo.

## Login com Google

O login é feito todo no servidor (OAuth 2.0 + OpenID Connect, fluxo de código com PKCE): o navegador nunca vê o segredo nem o
token do Google. O método `google` aparece no log de acessos do administrador.

1. Em <https://console.cloud.google.com>, crie um projeto (ex.: *EduMind*).
2. Em **Google Auth Platform** (antes: *APIs e serviços → Tela de consentimento OAuth*): público **Externo**, nome *EduMind* e e-mail
   de suporte. Os escopos padrão bastam (`openid`, `email`, `profile`). Enquanto o app estiver em **Teste**, só entra quem estiver
   em **Usuários de teste**: cadastre os e-mails do grupo e do professor.
3. Em **Clientes** (antes: *Credenciais → Criar credenciais → ID do cliente OAuth*): tipo **Aplicativo da Web**. Em
   **URIs de redirecionamento autorizados**, cadastre exatamente:
   - `https://<seu domínio>/api/auth/google/callback` (produção);
   - `http://localhost:5173/api/auth/google/callback` (para testar com `npm run dev`, opcional).
4. Copie o **ID do cliente** e a **chave secreta** para `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (no `.env` da VPS ou como segredos
   no PaaS) e reinicie o app. Confira: `GET /api/config` responde `"googleEnabled":true` e o botão perde o "em breve".

Como funciona para o aluno:

- **Primeiro acesso pelo Google** cria a conta sem senha (ela entra sempre pelo Google).
- **Quem já tem conta com senha** entra com e-mail e senha e conecta o Google em *Perfil → Conta Google*. O Google **não** se
  liga sozinho a uma conta com o mesmo e-mail: o cadastro por senha não confirma o e-mail, então quem criou a conta pode não ser
  o dono dele.
- Conta bloqueada pelo admin não entra pelo Google; contas novas pelo Google contam no mesmo limite de cadastros por IP.

Erros comuns: `redirect_uri_mismatch` no Google = o endereço cadastrado não é idêntico ao do app (confira `https`, domínio e o
caminho `/api/auth/google/callback`; se o proxy troca o `Host`, defina `PUBLIC_URL`). `Acesso bloqueado` / app em teste = o e-mail
não está em **Usuários de teste**.

## Backup

O banco é `/data/edumind.db` (+ `-wal`/`-shm`); os materiais enviados pelos alunos ficam em `/data/materials` (copie a pasta junto
com o banco: o índice está no banco e os arquivos, na pasta). Backup consistente com a aplicação rodando:

```bash
docker compose exec app node -e "const D=require('better-sqlite3');new D('/data/edumind.db').backup('/data/backup.db').then(()=>console.log('ok'))"
docker compose cp app:/data/backup.db ./backup-$(date +%F).db
```

Guarde também a `LEX_SESSION_KEY` (sem ela as sessões gravadas não são lidas; os alunos só precisam reconectar).

**Cópia automática antes de migrar.** Quando um deploy traz migração nova, a API grava `/data/edumind.db.antes-da-vN` (N = primeira
migração nova) antes de mexer no banco. Para voltar: pare o app, troque `edumind.db` por essa cópia, apague `edumind.db-wal` e
`edumind.db-shm` e suba a versão anterior do app. O que foi gravado depois da migração se perde. A API mantém só as 2 cópias mais
recentes (as mais velhas são apagadas ao subir, ADR 0002); para guardar uma por mais tempo, copie-a para fora do volume.

**Regra das migrações.** Migração só acrescenta: tabela nova, coluna nova, índice novo. Não apague coluna ou tabela no mesmo deploy em
que o código deixa de usá-la (assim dá para voltar ao deploy anterior), e prefira tabela nova a refazer uma tabela que tem filhas
(`users`, `subjects`, `chat_threads`). O teste `apps/api/test/migrations.test.ts` confere a lista e a numeração.

## Antes de abrir para os alunos

- **Cadastro aberto:** qualquer pessoa com o endereço pode criar conta, e o tutor de IA gasta a sua chave (Anthropic ou OpenRouter). Se o
  endereço for público, avalie limitar o acesso (rede da faculdade, convite) ou deixar o tutor em modo demonstração.
- **Privacidade (LGPD):** a sessão do LEX equivale a uma senha enquanto vale. Informe os alunos do que é guardado e que podem
  desconectar a qualquer momento. Com o Tutor em IA real (Claude ou OpenRouter), cada pergunta envia ao provedor: primeiro nome, nível,
  disciplina, tópicos, aulas, trabalhos **com as notas**, plano de hoje, **trechos dos materiais** da disciplina e as últimas 12 mensagens;
  e-mail, sobrenome e senha não vão. A tela do Tutor mostra esse aviso ao aluno, com o nome do provedor (`aiNotice`, em `apps/web/src/lib/help.ts`): a lista vem de
  `AI_DATA_FIELDS` (`packages/contracts/src/ai.ts`), e um teste da API a compara com o pedido montado em `apps/api/src/modules/chat/turn.ts`. Confira nos termos do provedor escolhido a retenção dos dados da API.
- **Custo do Tutor com Claude (estimativa, não medida):** com `claude-opus-5-5` e `effort` `low`, cerca de US$ 0,02 a 0,04 por pergunta
  (US$ 24 a 44 por mil), de 3 a 6 vezes o padrão atual do OpenRouter (Haiku). A estimativa vem de uma amostra de prompt de ~3.700 tokens de
  entrada e ~600 a 1.400 de saída, a preços da lista de novembro de 2026. **A medição com chave real está pendente para o grupo:** antes de
  abrir para os alunos, com uma chave de teste e orçamento aprovado, confira `usage.cache_read_input_tokens` (o cache de prompt deve acertar
  a partir do segundo turno), o custo por pergunta e a qualidade das respostas, e então decida modelo e `TUTOR_ANTHROPIC_EFFORT`. O teto de
  cada resposta é 8192 tokens (resposta maior sai marcada como cortada).
- **Termos de uso da faculdade (D10):** confirme que ler a própria conta do aluno é permitido. O EduMind só faz GET, com
  identificação própria no `User-Agent`, e espera entre requisições.
- Troque as senhas de demonstração (`admin12345`, `aluno12345`): o `npm run seed` **não** deve ser rodado em produção.

## O que a CI valida

`.github/workflows/ci.yml` tem o job **Imagem Docker**: constrói a imagem, sobe com configuração do LEX e confere `/api/health`, o
front, o CSP, o PWA, que o login com Google fica desligado sem credenciais e que a API recusa subir sem `LEX_SESSION_KEY` ou com
só metade das credenciais do Google. O fluxo completo do login com Google roda no job de checagem (`npm run e2e:google`), contra um
Google de teste que confere PKCE, segredo e endereço de retorno.
