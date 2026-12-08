# EduMind — PoC local: estrutura e tech stack

> **Status:** proposta para revisão · **Data:** 2026-10-23 · **Escopo:** PoC simples, só `localhost`, foco no **frontend**.
> **Origem:** PDF "Projeto G2" (16/10 — protótipos das 5 telas), slides da aula de 23/10 (acesso, log, admin) e a decisão
> do grupo de **deixar o Dart de lado** e usar a stack "normal" (TypeScript).
> **Relação com os outros documentos:** este arquivo **simplifica** o [SDD](./2026-10-09-studypilot-sdd-design.md) para um
> PoC. O SDD continua sendo o destino de longo prazo (§10 mostra o caminho de escala).

## 1. O que é o PoC (e o que ele não é)

**É:** um app web para o aluno organizar os estudos — login, painel do dia, disciplinas, **Professor Tutor IA**,
progresso — que também **lê as aulas da faculdade com scrapers** e registra **quem acessou e quando** (log de acesso),
com uma área de administrador. Tudo roda na sua máquina com `npm run dev`.

**Não é (por enquanto):** nada de Docker/containers, filas, Postgres, deploy, multiusuário em produção, login com
Google, notificações push. Cada item tem um lugar reservado no §10.

**Nome do app:** **EduMind** (como no PDF da equipe). Fica em uma constante/variável (`APP_NAME`).

## 2. Divisão do projeto em três frentes

A divisão que você pediu: **telas**, **acessos do site** e **aulas (extração com scrapers)**. Cada frente tem uma
pasta, uma responsabilidade e fala com as outras **só pelos contratos** (`packages/contracts`).

```mermaid
flowchart LR
  subgraph F1["Frente 1 · TELAS (apps/web)"]
    UI[React + Vite<br/>mobile-first]
  end
  subgraph F2["Frente 2 · ACESSOS (apps/api: auth, access, admin)"]
    AUTH[Cadastro, login, sessões<br/>por dispositivo]
    LOG[Log de acesso]
    ADM[Área do administrador]
  end
  subgraph F3["Frente 3 · AULAS (apps/scraper + api: sync)"]
    SCR[Scraper Playwright]
    PORT[Portal mock local<br/>stand-in da faculdade]
  end
  CORE[apps/api: núcleo<br/>disciplinas, metas, estudo, tutor IA]
  DB[(SQLite)]
  C[[packages/contracts<br/>schemas zod]]
  UI <-->|HTTP /api + cookie| AUTH
  UI <--> CORE
  AUTH --> LOG --> DB
  ADM --> DB
  CORE --> DB
  SCR --> PORT
  SCR -->|ScrapeResult| CORE
  C -.-> UI
  C -.-> AUTH
  C -.-> SCR
```

| Frente | Pasta | Entrega | Telas / rotas principais |
|---|---|---|---|
| **1. Telas** | `apps/web` | Toda a interface, responsiva (celular → desktop), estados de carregando/vazio/erro | Login, Dashboard, Disciplinas, Tutor IA (com cartão de confirmação das propostas), Progresso, Aulas, Perfil, Admin |
| **2. Acessos** | `apps/api/src/modules/{auth,access,admin}` + telas Login/Perfil/Admin | Cadastro, login e senha, **sessão por dispositivo**, **log de acesso** (nome, data, hora de login, hora de logout), área do admin | `/api/auth/*`, `/api/me/*`, `/api/admin/*` |
| **3. Aulas** | `apps/scraper` + `apps/api/src/modules/{lessons,sync,changes,calendar}` + telas Aulas e Calendário | Scraper Playwright que lê disciplinas, aulas e trabalhos; portal mock para desenvolver sem a faculdade; botão "Sincronizar"; **novidades** a cada sync; **calendário** e exportação `.ics` | `/api/sync`, `/api/lessons`, `/api/assignments`, `/api/changes`, `/api/calendar.ics` |
| *Núcleo* | `apps/api/src/modules/{subjects,topics,goals,study,chat,grades}` | Dados do estudo, o Professor Tutor (com contexto de estudos) e **notas e projeção** (o que o Tutor e o Plano sabem do aluno vem de `modules/situation`, abaixo) | `/api/subjects`, `/api/goals`, `/api/stats/week`, `/api/chats/*`, `/api/subjects/:id/grades` |

**Caminho de escrita do estudo (`modules/actions`):** `POST/PATCH /api/goals`, `POST /api/subjects/:id/topics`, `PATCH /api/topics/:id`, `POST /api/study-plan/apply` e as metas e tópicos do seed de demonstração gravam por `applyStudyActions(db, userId, ações, { now })`. As ações (`goal.create`, `goal.update`, `topic.create`, `topic.update`) são uma união zod em `contracts/src/actions.ts`; o módulo confere o dono, a data real e os limites, mantém `done_at` e a posição do tópico num lugar só, aplica o lote atomicamente (no máximo 50 ações) e devolve `{ results, changed }`, em que `changed` usa a lista única de domínios (`contracts/src/domains.ts`). Falhas são `DomainError` (`not_found` → 404, `invalid` → 422 `validation_error`, `conflict` → 409), traduzidas só pelo `errorHandler`; o código HTTP e o formato `{ error: { code, message } }` não mudam. `tutorActionSchema` é o recorte que a IA poderá propor (a lista do que ela nunca faz está no código, ao lado). Excluir, notas, pesos, sessões de estudo, diagnóstico, conta, LEX e materiais ficam fora do módulo.

**Regra de fronteira:** o front só conhece `/api`; o scraper só devolve um `ScrapeResult` (formato em
`contracts/src/scrape.ts`); o backend nunca conhece seletores HTML. Trocar a fonte (mock → faculdade real) mexe
**somente** em `apps/scraper/src/adapters`.

## 3. Tech stack

| Camada | Escolha | Por quê (para um PoC) | Ao escalar (§10) |
|---|---|---|---|
| Linguagem | **TypeScript** (Node 22) em tudo | Um idioma só; tipos compartilhados | — |
| Repositório | **npm workspaces** (monorepo simples) | Sem ferramenta extra | Turborepo se crescer |
| Frontend | **React 19 + Vite + React Router** | Padrão de mercado, hot reload instantâneo | Next.js (SSR/PWA) |
| Estado do servidor | **TanStack Query** | Cache e recarga sem boilerplate. Depois de uma escrita, o front recarrega por **domínio** (`DOMAINS` em `contracts`; `QUERY_READS` em `web/src/lib/queries.ts` diz o que cada consulta lê) | — |
| Estilo | **CSS próprio** com *design tokens* (variáveis) | Controle total do visual do protótipo, zero dependência | Tailwind/design system |
| Ícones / gráficos | **lucide-react** / **SVG feito à mão** | Ícones consagrados; gráfico de barras simples sem biblioteca | Biblioteca de gráficos |
| Markdown do chat | **react-markdown** | Seguro por padrão (sem HTML cru) | — |
| Backend | **Node + Express 5** | O "normal"; poucas peças | Fastify/NestJS se precisar |
| Validação | **zod** (em `contracts`) | Mesmo schema no front, na API e no scraper | — |
| Banco | **SQLite** via **better-sqlite3** (um arquivo, sem servidor) | Zero instalação; SQL explícito | Postgres 16 |
| Senhas / sessão | `crypto.scrypt` (nativo) + **cookie de sessão opaco**, hash no banco | Sem dependência; permite encerrar sessão e registrar logout | OAuth/Google, MFA |
| Tutor IA | Um turno (`runTutorTurn`) com um pedido único (`TutorRequest`) e três modelos atrás de `LlmClient`: **Claude** (SDK oficial `@anthropic-ai/sdk`, com `TUTOR_ANTHROPIC_API_KEY`), **OpenRouter** via `fetch` e **modo demonstração** (padrão, sem chave); resposta por **SSE**. Só o Claude e a demonstração **propõem** mudanças (ver *Propostas da IA*); o OpenRouter é só texto, sem ferramentas | Streaming real; cache de prompt, recusa e corte no Claude; funciona sem custo para demonstrar | Cotas, RAG |
| Scraper | **Playwright** (`playwright-core`, Chromium) | Lê páginas com login e JavaScript | Worker + fila (pg-boss) |
| Testes | **Vitest** (+ Supertest na API, Testing Library no web) | Rápido, mesmo runner | CI |
| Execução | `npm run dev` (concurrently: api + web + portal mock) | "Um comando" | Docker/PaaS |

Portas locais: **web 5173** (Vite, com *proxy* de `/api` → mesma origem, sem CORS), **api 3001**, **portal mock 4010**.

## 4. Estrutura de pastas

```
.
├── package.json                  # workspaces + scripts (dev, test, seed, scrape)
├── .env.example                  # variáveis (nunca commitar .env)
├── packages/
│   └── contracts/                # schemas zod + tipos: auth, access, subjects, study, chat, lessons, scrape, admin, domínios (domains.ts)
├── apps/
│   ├── web/                      # FRENTE 1 — telas
│   │   └── src/{app, pages, components, features, lib, styles}
│   ├── api/                      # FRENTES 2 e núcleo
│   │   └── src/
│   │       ├── server.ts · app.ts · config.ts
│   │       ├── db/{schema.sql, 002-change-events.sql … 008-plan-adjustments.sql, db.ts}   # migrações em ordem (user_version)
│   │       ├── middleware/{auth, errors, rate-limit, security}.ts
│   │       └── modules/{auth, access, admin, subjects, topics, goals, actions, study, chat, lessons, sync, changes, calendar, grades, plan, situation}/
│   └── scraper/                  # FRENTE 3 — extração de aulas
│       └── src/{adapters, portal-mock, recon, normalize.ts, scrape.ts, cli.ts}   # recon = `npm run recon` (reconhecimento do portal real)
└── docs/superpowers/specs/       # estes documentos
```

## 5. Modelo de dados (SQLite)

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : "abre (1 por dispositivo)"
  USERS ||--o{ ACCESS_LOGS : gera
  SESSIONS ||--o| ACCESS_LOGS : "registrada em"
  USERS ||--o{ SUBJECTS : possui
  SUBJECTS ||--o{ TOPICS : tem
  SUBJECTS ||--o{ DAILY_GOALS : agrupa
  USERS ||--o{ STUDY_SESSIONS : registra
  SUBJECTS ||--o{ STUDY_SESSIONS : refere
  USERS ||--o{ CHAT_THREADS : abre
  SUBJECTS ||--o{ CHAT_THREADS : contextualiza
  CHAT_THREADS ||--o{ CHAT_MESSAGES : contem
  SUBJECTS ||--o{ LESSONS : "tem aulas"
  SUBJECTS ||--o{ ASSIGNMENTS : "tem trabalhos"
  USERS ||--o{ SYNC_RUNS : dispara
  SYNC_RUNS ||--o{ CHANGE_EVENTS : "origina (novidades)"
  SUBJECTS ||--o{ CHANGE_EVENTS : refere
  USERS ||--o| STUDY_PROFILES : "responde (diagnóstico)"
  USERS ||--o{ PLAN_ADJUSTMENTS : "ajusta o plano"
```

Tabelas (DDL completa em `apps/api/src/db/schema.sql`; timestamps em ISO-8601 UTC como `text`, datas AAAA-MM-DD locais):

| Tabela | Colunas principais |
|---|---|
| `users` | `id, email (único, sem caixa), name, password_hash, level, role (user/admin), is_active, weekly_goal_minutes, created_at, last_login_at` |
| `sessions` | `id, user_id → users, token_hash (único; sha256, o token nunca é guardado), device, user_agent, ip, created_at, last_seen_at, expires_at, revoked_at, revoke_reason` |
| `access_logs` | `id, user_id → users (set null), user_name, user_email` (cópias: o log sobrevive à exclusão da conta), `session_id → sessions, method, device, ip, login_at, logout_at (null = em andamento), logout_reason (manual/expired/revoked/admin)` |
| `subjects` | `id, user_id, name, professor, room, color, source (manual/scraper), external_id, created_at, target_average` (meta de média, 0–10, padrão 7 — **local**, o sync não altera) — único `(user_id, name)` e `(user_id, external_id)` |
| `topics` | `id, subject_id, title, notes, position, status (pendente/estudando/concluido), due_date, done_at` |
| `daily_goals` | `id, user_id, subject_id, goal_date, description, target_minutes, done, done_at` |
| `study_sessions` | `id, user_id, subject_id, started_at, day (data local), minutes` |
| `chat_threads` / `chat_messages` | conversa (`user_id, subject_id?, title, created_at, updated_at`) e mensagens (`role, content, created_at`) |
| `lessons` | `id, user_id, subject_id, external_id, date, start, end, topic, room, updated_at` — único `(user_id, external_id)` |
| `assignments` | `id, user_id, subject_id, external_id, title, description, due_date, status, grade, updated_at, weight, weight_informed` (peso na média, > 0 e ≤ 100, padrão 1 — **local**, o sync não altera; `weight_informed` = 1 quando o aluno mudou o peso, migração 008) — único `(user_id, external_id)` |
| `change_events` | `id, user_id, subject_id, sync_run_id, kind, title, old_value, new_value, created_at, seen_at` — o que mudou entre duas sincronizações (`kind`: disciplina nova, trabalho novo, prazo alterado, nota lançada/alterada, situação alterada, aula nova, aulas novas (várias), aula remarcada, sala alterada); `seen_at` nulo = ainda não vista |
| `sync_runs` | `id, user_id, source, status (running/ok/error), started_at, finished_at, stats_json, error` |
| `study_profiles` | `user_id → users (chave), answers (JSON validado por studyAnswersSchema), created_at, updated_at` — respostas do diagnóstico (migração 007); o perfil e o plano são derivados a cada leitura, nada do plano é gravado |
| `proposals` | `id, user_id → users (cascata), thread_id → chat_threads (nulo ao apagar a conversa), kind (study_actions/plan_adjustment), summary (a frase da IA), payload (JSON gravado: {actions} validado por tutorProposalInputSchema ou {adjustment} validado por planAdjustmentSchema), status (pending/applied/rejected/expired/failed), created_at, expires_at (+24 h), decided_at, result (JSON ProposalResult), error` — propostas da IA que o aluno confirma ou recusa (migração 009). Vencidas viram `expired` ao ler ou confirmar (sem tarefa agendada) |
| `plan_adjustments` | `id, user_id → users (cascata), payload (JSON de um PlanAdjustment, validado por planAdjustmentSchema), source (aluno/tutor), ends_on (último dia em que vale: data da prova, fim do período, ou prazo do trabalho + 7), created_at` — ajustes do plano (migração 008). Só os com `ends_on ≥ hoje` e que o motor aceita (`checkAdjustment`) são lidos; vencidos há mais de 30 dias são apagados ao gravar um novo; no máximo 20 valendo por aluno |

**Progresso da disciplina** = tópicos concluídos ÷ total (Tela 2). **Disciplina concluída** = ≥ 1 tópico e todos concluídos.

**Média e projeção** (por disciplina): média atual = Σ(nota × peso) ÷ Σ(peso dos trabalhos com nota); *necessária* = (meta × Σ(todos os pesos) − Σ(nota × peso)) ÷ Σ(peso dos que ainda não têm nota). Estados: meta garantida (necessária ≤ 0), no ritmo (≤ média atual), possível (≤ 10), fora de alcance (> 10); sem trabalhos sem nota, vira *meta atingida* ou *abaixo da meta*.

**Situação do aluno** (`apps/api/src/modules/situation/`; a interface é o `index.ts`). É a leitura única que o Plano e o Tutor usam, com regras puras ao lado:
- `loadStudentSituation(db, userId, today)`: 7 consultas fixas, só do próprio aluno (`load.ts`);
- regras (`rules.ts`): `isToDo` (trabalho **a fazer** = status `pendente` do LEX), `isOpenTopic`, `isActionable` e `actionableAssignments` (a fazer e vencido há no máximo 7 dias; a janela é `DEADLINE_OVERDUE_DAYS` de `packages/contracts/src/deadlines.ts`, não há uma segunda constante) e `studentToday` (data do aparelho ou, sem ela, a de São Paulo);
- palavras: o valor `pendente` fica nos dados e no contrato; na tela e no prompt é **a fazer**, e `entregue` é **aguardando nota**;
- o Tutor lê a situação uma vez por turno (`chat/turn.ts`) e `studyDataFrom` (`chat/study-context.ts`) faz o recorte: tópicos em aberto, aulas até hoje + 14, trabalhos a fazer, a contagem dos antigos e, na conversa de uma disciplina, a linha de notas (média atual e quanto precisa tirar). O mesmo objeto alimenta o plano de hoje.

**Plano de estudos** (`apps/api/src/modules/plan/`). A *Situação do aluno* traz:
- disciplinas com a projeção de nota;
- tópicos, trabalhos e aulas próximas;
- minutos estudados nos últimos 14 dias;
- pastas de materiais.

O motor puro `buildPlan` (`engine.ts`) transforma essa situação mais o perfil (derivado do diagnóstico, ou o padrão) no plano dos próximos 7 dias:
- prioridades por disciplina;
- etapas de trabalho com prazo interno;
- revisões espaçadas (1/3/7/14/30 dias);
- revisão de aula no dia seguinte;
- tempo livre em blocos, alternando disciplinas.

Regras e fontes: [`docs/pesquisa/tecnicas-de-estudo.md`](../../pesquisa/tecnicas-de-estudo.md).

**Novidades:** `importScrape` compara cada aula e trabalho com o que já estava salvo, na mesma transação do upsert. A **primeira sincronização com sucesso** é a linha de base (não gera novidades); uma disciplina nova gera um aviso só (não um por aula/trabalho); mais de 3 aulas novas numa disciplina viram um aviso agrupado; mudar só o tópico de uma aula não é novidade. Rodar de novo com os mesmos dados não gera nada.
Toda consulta é filtrada pelo `user_id` da sessão (isolamento entre alunos).

## 6. API (REST/JSON, cookie `edumind_session`, prefixo `/api`)

Erros: `{ "error": { "code", "message" } }` com o HTTP certo (400/401/403/404/409/422/429). Listas: `{ "items": [...] }`;
paginadas: `{ "items": [...], "total": n }`. Rotas marcadas 🔒 exigem sessão; 🛡️ exigem `role = admin`.

| Frente | Método e rota | Corpo → resposta |
|---|---|---|
| — | `GET /api/health` · `GET /api/config` | `AppConfig` |
| Acessos | `POST /api/auth/register` | `RegisterInput` → 201 `AuthResponse` + cookie |
| Acessos | `POST /api/auth/login` | `LoginInput` → `AuthResponse` + cookie (401 genérico se errar; 403 `account_disabled`; 429 limite) |
| Acessos | 🔒 `POST /api/auth/logout` | 204; encerra a sessão e fecha o log (`logout_at`) |
| Acessos | 🔒 `GET /api/me` · `PATCH /api/me` | `AuthResponse` · `ProfilePatch` → `AuthResponse` (meta semanal de `LIMITS.weeklyGoalMinutesMin` a `Max` = 30 min a 100 h) |
| Acessos | 🔒 `GET /api/me/access-log?limit&offset` | `Page<AccessLogEntry>` (acessos do próprio usuário) |
| Acessos | 🔒 `GET /api/me/sessions` · `DELETE /api/me/sessions/:id` | `List<DeviceSession>` · 204 (desconecta outro dispositivo) |
| Acessos | 🛡️ `GET /api/admin/overview` | `AdminOverview` |
| Acessos | 🛡️ `GET /api/admin/users?q&limit&offset` · `PATCH /api/admin/users/:id` · `DELETE /api/admin/users/:id` | `Page<AdminUserRow>` · `AdminUserPatch` → `AdminUserRow` · 204 |
| Acessos | 🛡️ `GET /api/admin/access-logs?userId&q&from&to&limit&offset` | `Page<AccessLogEntry>` |
| Acessos | 🛡️ `GET /api/admin/access-logs.csv?…&tzOffsetMinutes` | CSV (`Content-Disposition: attachment`) |
| Acessos | 🛡️ `GET /api/admin/sessions` · `DELETE /api/admin/sessions/:id` | `Page<DeviceSession>` · 204 |
| Núcleo | 🔒 `GET/POST /api/subjects` · `GET/PATCH/DELETE /api/subjects/:id` | `List<Subject>` · `SubjectInput` → 201 `Subject` (409 nome repetido) · … |
| Núcleo | 🔒 `GET/POST /api/subjects/:id/topics` · `PATCH/DELETE /api/topics/:id` | `List<Topic>` · `TopicInput` → 201 · `TopicPatch` → `Topic` · 204 |
| Núcleo | 🔒 `GET /api/goals?date=` · `POST /api/goals` · `PATCH/DELETE /api/goals/:id` | `List<Goal>` · `GoalInput` → 201 · `GoalPatch` → `Goal` · 204 |
| Núcleo | 🔒 `POST /api/study-sessions` | `StudySessionInput` → 201 `StudySession` (1 a `LIMITS.studyMinutesMax` = 720 min; o cronômetro que passa disso abre o registro manual já com 720) |
| Núcleo | 🔒 `GET /api/stats/week?weekStart=&today=` | `WeekStats`. Sem `today`, o "hoje" é a data no fuso do app (`America/Sao_Paulo`), o mesmo do plano e do Tutor, nunca a data UTC |
| Núcleo | 🔒 `GET /api/chats?subjectId=` · `POST /api/chats` · `GET /api/chats/:id/messages` · `DELETE /api/chats/:id` | `List<Thread>` · `ThreadInput` → 201 `Thread` · `ThreadWithMessages` · 204 |
| Núcleo | 🔒 `POST /api/chats/:id/messages` | `MessageInput` (`content`, `today?` AAAA-MM-DD local) → **SSE** (união `chatEventSchema` em `contracts/src/chat.ts`: `user`, `token`, `proposal`, `done`, `error`; `changed` está previsto no contrato mas o turno não o emite, porque quem altera dados é a confirmação da proposta). `proposal` = `{id, kind, summary, expiresAt}`: a IA pediu uma mudança, o servidor já a validou e gravou como `pending`, e o aluno decide pelas rotas de propostas abaixo; vem depois dos `token` (a resposta termina com uma frase mandando conferir o cartão) e antes do `done`; no máximo um por turno. `runTutorTurn` (`chat/turn.ts`) devolve esses mesmos eventos e a rota só os emoldura como SSE; falha, recusa (`ai_refused`) ou corte (`ai_truncated`) chegam como `error`. O prompt inclui um bloco `<dados_do_aluno>` com tópicos pendentes, próximas aulas e prazos e, se houver diagnóstico, o modelo de estudo e o plano de hoje (limites e `clean()` contra injeção de prompt) |
| Aulas | 🔒 `GET /api/lessons?from&to&subjectId` · `GET /api/assignments` · `PATCH /api/assignments/:id` | `List<Lesson>` · `List<Assignment>` · `{ weight }` → `Assignment` (só o peso é do aluno; o resto é somente leitura) |
| Aulas | 🔒 `GET /api/changes?limit` · `POST /api/changes/seen` | `{ items: ChangeEvent[], unseen }` (mais recentes primeiro; `unseen` conta todas) · 204 |
| Aulas | 🔒 `GET /api/calendar.ics?from&to` | arquivo `text/calendar` (download; aulas com `TZID=America/Sao_Paulo`, prazos como evento de dia inteiro, `UID` estável) |
| Núcleo | 🔒 `GET /api/subjects/:id/grades` · `PATCH /api/subjects/:id` (`targetAverage`) | `GradeProjection` · `Subject` |
| Núcleo | 🔒 `GET /api/study-profile` · `PUT /api/study-profile` | `StudyProfileResponse` · `StudyAnswers` → `StudyProfileResponse` (salva o diagnóstico e põe a meta semanal = horas × 60; disciplinas alheias em `hardSubjects` são ignoradas) |
| Núcleo | 🔒 `GET /api/chats/:id/proposals?today=` | `{ items: Proposal[] }` (todas as propostas da conversa, em ordem; `404` se a conversa não é do aluno). `Proposal` (`contracts/src/proposals.ts`): `id, threadId, kind, summary, details[] (uma linha por mudança, montada pelo servidor com os nomes do aluno), status, createdAt, expiresAt, decidedAt, error, changed[]` |
| Núcleo | 🔒 `POST /api/proposals/:id/confirm` · `POST /api/proposals/:id/reject` | Corpo opcional `{ today? }`. Confirmar → `200 { proposal, changed: Domain[] }` (o front recarrega as telas desses domínios; `plan_adjustments` para ajustes). Numa transação: `pending` → `applied`, confere tudo de novo e aplica por `applyStudyActions` ou `addAdjustment` (origem `tutor`). `409` já decidida (clique duplo), `410` vencida (24 h; fica `expired`), `422 proposal_failed` se a aplicação falha (fica `failed` com o motivo e nada é gravado), `404` de outro aluno. Recusar → `200 { proposal }` (`409`/`410`/`404` como acima) |
| Núcleo | 🔒 `GET /api/study-plan/adjustments?today=` · `POST /api/study-plan/adjustments?today=` · `DELETE /api/study-plan/adjustments/:id` | `{ items: PlanAdjustmentItem[] }` (só os que valem hoje, com `label` montado pelo servidor e `endsOn`) · `PlanAdjustment` (`prova`, `tempo`, `trabalho_pronto` ou `foco`) → `201` com o item (`200` se o mesmo ajuste já existia; `422` com o motivo em português se o motor recusa: disciplina ou trabalho que não é do aluno, data inválida, janela maior que 60 dias para provas e 14 para tempo e foco) · `204` (`404` se não existe ou é de outro aluno) |
| Núcleo | 🔒 `GET /api/study-plan?today=` · `POST /api/study-plan/apply` | `StudyPlan` (7 dias; `personalized: false` sem diagnóstico) · `{ today, date }` → `{ created, skipped }` (copia as tarefas do dia para as Metas, sem duplicar; `date` de `today` a `today + 6`) |
| Aulas | 🔒 `GET /api/sync` · `POST /api/sync` | `SyncStatus` · 202 `SyncRun` (409 se já estiver rodando) |

### 6.1 Propostas da IA (o Tutor propõe, o aluno confirma)

O Tutor nunca altera dados sozinho. Quando o aluno pede uma mudança ("terminei normalização", "tenho prova de Redes na sexta"), o modelo devolve um **pedido de proposta** no mesmo fluxo da resposta (o `LlmClient.stream` entrega pedaços de texto e, no máximo uma vez por turno, `{ proposal: { kind, input } }`). O turno (`chat/turn.ts`) o entrega a `createProposal` (`modules/proposals`), que valida, grava em `proposals` e devolve o evento SSE `proposal`; o aluno decide por um `POST` comum.

- **Dois tipos:** `study_actions` (ações de `tutorProposalInputSchema`: criar meta de hoje até hoje + 6, marcar meta como feita ou mudar o dia, mudar status ou prazo de tópico, inclusive concluído) e `plan_adjustment` (`planAdjustmentSchema`: prova, tempo, trabalho pronto, foco; conferido por `checkAdjustment`). A IA nunca apaga, nem mexe em nota, peso, sessão de estudo, conta, LEX ou textos do aluno.
- **Criar:** formato, ids (tudo do próprio aluno), datas reais e janela de metas. Inválido não vira proposta: o Tutor só avisa em uma frase e o motivo vai para o log. **Confirmar:** numa transação `pending` → `applied` só se ainda pendente e dentro das 24 h, confere tudo de novo e aplica por `applyStudyActions` ou `addAdjustment` (origem `tutor`); falha = `failed` + 422 e nada é gravado. `details` do cartão é montado pelo servidor a partir do que foi gravado, não da frase da IA.
- **Ids para o modelo:** o pedido (`TutorRequest.refs`, `modules/proposals/refs.ts`) leva os ids do próprio aluno (disciplinas, tópicos em aberto, metas dos próximos 7 dias, trabalhos a fazer), renderizados no bloco `<referencias_das_propostas>` (dado, nunca instrução), junto da pergunta e fora do cache.
- **Claude:** duas ferramentas do cliente, `propose_study_actions` e `propose_plan_adjustment` (schema = o do contrato via `z.toJSONSchema`, `eager_input_streaming`, sem `tool_choice` forçado). Uma rodada só: com `stop_reason: tool_use` o adapter entrega o pedido e termina, sem `tool_result`; só o texto vai para o histórico. Recusa, corte por tamanho e JSON de ferramenta quebrado nunca viram proposta.
- **Demonstração (sem chave):** reconhece "terminei/concluí/finalizei/acabei de estudar `<tópico>`" (um tópico em aberto do aluno) e "tenho prova de `<disciplina>` `<sexta | quarta-feira | 30/10>`"; o resto responde como sempre. **OpenRouter:** só texto, sem ferramentas (as regras mandam dizer que não dá para mudar por ali).

- **A tela (cartão de confirmação):** `apps/web/src/components/ProposalCard.tsx`, dentro da conversa do Tutor (`pages/Tutor.tsx`), logo depois da primeira resposta do Tutor gravada a partir de `createdAt` da proposta (o servidor grava a proposta antes de fechar a resposta); sem essa resposta ainda, no fim. A conversa carrega `GET /api/chats/:id/proposals` junto com as mensagens (`useProposals`, raiz `proposals` em `QUERY_READS`, lê `chat`), então o cartão sobrevive ao recarregar. O evento SSE `proposal` mostra o cartão na hora, pendente e só com o resumo, e recarrega a lista para trazer as linhas do que muda (`details`). Texto: o resumo como título, as linhas, "Nada muda até você confirmar. Vale até …" e os botões **Confirmar** e **Agora não** (desabilitados enquanto a chamada está a caminho). Estados: `pending` (botões), `applied` ("Feito", com link para o Plano de estudos, para a disciplina ou para o Início, conforme o `changed`), `rejected`, `expired` e `failed` (com o motivo do servidor). Depois de confirmar, `invalidateDomains(changed)` recarrega as telas que leem os domínios alterados; confirmar ou recusar, e também o `409`/`410`/`422`, recarregam a lista (o servidor diz o estado final) e os erros viram aviso (toast). O foco vai para o resultado quando os botões somem.

## 7. Fluxograma de acesso e registro do log

```mermaid
flowchart TD
  A([Usuário abre o app]) --> B{Cookie de sessão<br/>válido?}
  B -- sim --> APP([Entra no app])
  B -- não --> L[Tela de Login / Cadastro]
  L --> C[Envia e-mail + senha]
  C --> D{Muitas tentativas<br/>seguidas?}
  D -- sim --> E[429: aguarde]
  D -- não --> F{Credenciais ok<br/>e conta ativa?}
  F -- não --> G[Erro genérico 401/403<br/>nada é registrado no log]
  F -- sim --> H[Transação: cria SESSÃO do dispositivo<br/>+ abre linha do LOG com login_at]
  H --> I[Grava cookie HttpOnly] --> APP
  APP --> J{Como a sessão termina?}
  J -- Sair --> K[Revoga sessão<br/>log.logout_at = agora, motivo manual]
  J -- Passaram 7 dias --> M[Varredura fecha o log<br/>logout_at = validade, motivo expired]
  J -- Usuário desconecta outro aparelho --> N[Motivo revoked]
  J -- Admin encerra / bloqueia --> O[Motivo admin]
  J -- Fecha o navegador sem sair --> P[Log fica em andamento<br/>até a sessão expirar]
```

Regras do log: (1) todo login **bem-sucedido** cria 1 sessão + 1 linha de log na mesma transação; (2) `logout_at` é gravado
**uma única vez**; (3) tentativas falhas não geram log (só contam no limitador); (4) o log **não** é apagado ao excluir o usuário.

**Acesso em qualquer dispositivo:** os dados ficam no servidor, ligados à conta (não ao aparelho). Cada aparelho que faz
login ganha a sua própria sessão; a tela *Perfil → Dispositivos* lista e permite desconectar cada um.

## 8. Fluxo de extração de aulas (scrapers)

```mermaid
sequenceDiagram
  actor U as Aluno
  participant W as Web (Aulas)
  participant A as API /api/sync
  participant S as Scraper (Playwright)
  participant P as Portal (mock ou faculdade)
  U->>W: Sincronizar
  W->>A: POST /api/sync
  A-->>W: 202 SyncRun(running)
  A->>S: scrape(config)
  S->>P: abre /login e autentica
  loop cada disciplina
    S->>P: lê professor, sala, aulas e trabalhos
  end
  S-->>A: ScrapeResult (validado com zod)
  A->>A: upsert idempotente por externalId (transação)
  W->>A: GET /api/sync (polling)
  A-->>W: SyncRun(ok, stats) → recarrega Aulas e Disciplinas
```

- **Somente leitura**: o scraper nunca envia, edita ou apaga nada na plataforma.
- **Adaptadores** (`apps/scraper/src/adapters`): `mock` (portal local de demonstração, com HTML parecido com um LMS) e, no futuro,
  `portal` (a faculdade real — depende do **reconhecimento da plataforma**, ver §9, D1/D2).
- Rodar de novo **não duplica** (chave `externalId`); itens que mudam de prazo/horário são atualizados, e cada mudança vira uma **novidade** (ver §5).
- **Demonstração das novidades:** o portal mock aceita `POST /__demo/mudancas` (e `/__demo/reset`) para simular a faculdade mudando prazo, nota, aula e sala; `npm run portal:mudar` / `npm run portal:reset` fazem isso. Esses caminhos só existem no mock.
- **Atualização depois do sync em qualquer tela:** o `AppShell` observa as sincronizações (`useRefreshOnSyncFinish`) e recarrega aulas, trabalhos, novidades e notas quando uma nova termina, mesmo que a pessoa tenha saído da tela Aulas durante a leitura.

### 8.1 Decisão: Playwright é a melhor ferramenta?

Para um portal acadêmico **com login e JavaScript**, Playwright é uma boa escolha (espera automática, lida com cookies/SSO,
TypeScript nativo, grava HAR para investigar a plataforma). Mas **não é sempre a melhor**; a ordem de preferência é:

| # | Opção | Quando usar | Custo |
|---|---|---|---|
| 1 | API oficial / token / feed `.ics` / RSS da plataforma | Se a faculdade oferecer (Moodle, Canvas etc.) | Mais estável e barato |
| 2 | Endpoints JSON internos (`fetch` com o cookie de sessão) | Se o portal é uma SPA que já chama JSON | Leve, sem navegador |
| 3 | HTTP + parser de HTML (ex.: cheerio) | Se as páginas são renderizadas no servidor | Leve |
| 4 | **Playwright** (navegador real) | Login com JavaScript/SSO, conteúdo montado no cliente, login assistido | Mais pesado, mais lento |

**Plano:** manter Playwright como padrão (é o que já está pronto e testado) e usá-lo no **reconhecimento** do portal real.
Se o reconhecimento mostrar endpoints JSON, o adaptador passa a usar Playwright só para o login e `fetch` para os dados.
Puppeteer/Selenium não trazem vantagem aqui; Crawlee/Scrapy são para rastreamento em larga escala (excesso para o PoC).

### 8.2 Do portal mock para o portal oficial

O **mock** continua útil: permite testar e **demonstrar sem credenciais** e sem depender da faculdade estar no ar. Para
apontar para o portal oficial só falta o adaptador `apps/scraper/src/adapters/portal.ts` (hoje um esqueleto) e
`SCRAPER_SOURCE=portal`. Para escrevê-lo é preciso **ver o portal**: URL, tipo de login (usuário/senha, SSO, MFA/captcha) e
o HTML (ou HAR sanitizado) de 3 páginas: login, lista de disciplinas e uma disciplina. O comando `npm run recon`
([`docs/recon/`](../../recon/README.md)) captura essas páginas já sem scripts e com dados pessoais mascarados, e diz qual
parece ser a plataforma e o tipo de login. Credenciais **nunca** no chat nem
no repositório: ficam em variáveis de ambiente (`PORTAL_URL`, `PORTAL_USER`, `PORTAL_PASSWORD`) e o domínio precisa estar
liberado no acesso de rede do ambiente.

## 9. Decisões em aberto (defaults adotados)

| # | Dúvida | Default no PoC |
|---|---|---|
| D1 | Qual é a plataforma da faculdade (Moodle, LEX, portal próprio)? | Desconhecida → **portal mock**; o adaptador real entra depois do reconhecimento |
| D2 | Login da faculdade tem MFA/captcha? | Assumido usuário/senha simples; credenciais só por variável de ambiente local |
| D3 | Login com Google (previsto no PDF) | Fora do PoC; botão aparece desabilitado ("em breve"). **Feito no trabalho final (03/12):** OAuth no servidor com PKCE, ligado por `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` ([deploy](../../deploy.md#login-com-google)) |
| D4 | IA real no tutor | Sem `TUTOR_ANTHROPIC_API_KEY` nem `OPENROUTER_API_KEY` → **modo demonstração**, rotulado na tela. Com as duas, vale a da Anthropic (com aviso no log). Custo do Claude ainda não medido com chave real |
| D5 | Web em vez de app móvel (PDF cita Android/iOS) | Web **mobile-first**; confirmar com o professor |

## 10. Caminho de escala (depois do PoC)

| Hoje (PoC) | Depois |
|---|---|
| SQLite em arquivo | Postgres 16 (+ pgvector para RAG) |
| Scraper chamado dentro da API | Worker separado + fila com agendamento (pg-boss) |
| Credenciais da faculdade em `.env` | Credenciais por usuário, cifradas (AES-256-GCM), login assistido |
| Sessão local sem HTTPS | HTTPS, cookie `Secure`, rate limit distribuído |
| Sem login Google | OAuth Google (fluxo *authorization code* no servidor) |
| `npm run dev` | Docker + deploy em PaaS, CI, backups, observabilidade |
| Telas em CSS próprio | Design system, PWA instalável, push |
