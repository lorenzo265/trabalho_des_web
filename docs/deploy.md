# Deploy do EduMind (com o LEX real)

Uma imagem Docker só: a API Express serve o front (build do Vite) na mesma origem e lê o LEX por HTTP, **sem navegador**
no servidor. Os dados ficam num SQLite em `/data` (precisa de volume).

## Como o LEX funciona em produção

O LEX (Blackboard Learn Ultra da La Salle) exige senha e MFA, e o EduMind **não** automatiza nem guarda isso. Cada aluno:

1. No próprio computador, com o projeto, roda `npm run lex:login`. Abre um navegador: entra no LEX (usuário, senha, MFA).
   Só a sessão (cookies) é gravada em `data/lex-session.json`.
2. Na tela **Aulas → Conta do LEX**, envia esse arquivo.
3. Clica em **Sincronizar**. O servidor lê só por GET (disciplinas do semestre, professor, trabalhos, status e nota).

No servidor a sessão fica **cifrada** (AES-256-GCM, chave `LEX_SESSION_KEY`), guarda só os cookies do domínio do LEX e pode ser
apagada pelo aluno em **Desconectar**. Quando o LEX recusa a sessão, ela é marcada como vencida e a tela pede para reconectar.

Limites conhecidos:

- A sessão vence depois de um tempo (medimos 45+ minutos de uso; o limite real é do LEX). Reconectar é rápido, mas é manual.
- O LEX **não publica horário nem sala de aula**: `Aulas` ficam vazias na importação (trabalhos e prazos vêm normalmente).
- É **uma instância só**: SQLite em arquivo e limite de tentativas em memória. Não escale horizontalmente sem trocar isso.

## Variáveis de ambiente

| Variável | Obrigatória | Para quê |
|---|---|---|
| `SCRAPER_SOURCE=portal` | sim (LEX) | `mock` = portal de demonstração |
| `PORTAL_URL=https://lex.lasalle.edu.br` | sim (LEX) | tem de ser `https://` |
| `LEX_SESSION_KEY` | sim (LEX) | cifra as sessões; mín. 16 caracteres; **se trocar, todos reconectam** |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | recomendado | cria/promove o administrador ao subir (senha com 8+ caracteres) |
| `OPENROUTER_API_KEY` | opcional | tutor de IA real; sem ela roda em modo demonstração |
| `LLM_MODEL` | opcional | modelo do tutor (padrão `anthropic/claude-haiku-4.5`) |
| `DB_PATH`, `WEB_DIST`, `PORT`, `TRUST_PROXY`, `COOKIE_SECURE` | já definidos na imagem | `/data/edumind.db`, `/app/apps/web/dist`, `3000`, `true`, `true` |
| `DOMAIN` | só no compose | domínio público para o HTTPS do Caddy |

A API **não sobe** com `SCRAPER_SOURCE=portal` sem `LEX_SESSION_KEY` ou com `PORTAL_URL` fora de https (falha cedo, com mensagem).

Gere a chave: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

## Opção A: VPS com Docker Compose (HTTPS automático)

Precisa de um domínio apontando para a VPS e das portas 80 e 443 abertas.

```bash
git clone https://github.com/lorenzo265/trabalho_des_web && cd trabalho_des_web
cp .env.example .env     # preencha DOMAIN, LEX_SESSION_KEY, ADMIN_EMAIL, ADMIN_PASSWORD (e OPENROUTER_API_KEY, se quiser)
docker compose up -d --build
```

Abra `https://<seu domínio>`, entre com o administrador e crie/ convide os alunos (eles se cadastram na tela de login).
Atualizar: `git pull && docker compose up -d --build`. Logs: `docker compose logs -f app`.

## Opção B: PaaS com Dockerfile (Fly.io, Render, Railway…)

- Build pelo `Dockerfile` da raiz; porta `3000` (a imagem também lê `PORT`).
- **Volume persistente em `/data`** (sem ele, o banco some a cada deploy). Uma instância só.
- Defina as variáveis da tabela acima como segredos. O HTTPS vem do provedor (`TRUST_PROXY` e `COOKIE_SECURE` já estão `true`).
- Health check: `GET /api/health`.

## App instalável (PWA)

Com HTTPS no ar, o app já pode ser instalado no celular (Perfil → **Instalar app**, ou Safari → *Adicionar à Tela de Início* no iPhone).
A cada deploy o service worker muda de versão e quem estiver com o app aberto vê *Há uma versão nova* com o botão **Atualizar**.
O `/sw.js` é servido com `Cache-Control: no-cache` (a CI confere); não coloque um CDN que guarde esse arquivo por mais tempo.

## Backup

O banco é `/data/edumind.db` (+ `-wal`/`-shm`). Backup consistente com a aplicação rodando:

```bash
docker compose exec app node -e "const D=require('better-sqlite3');new D('/data/edumind.db').backup('/data/backup.db').then(()=>console.log('ok'))"
docker compose cp app:/data/backup.db ./backup-$(date +%F).db
```

Guarde também a `LEX_SESSION_KEY` (sem ela as sessões gravadas não são lidas; os alunos só precisam reconectar).

## Antes de abrir para os alunos

- **Cadastro aberto:** qualquer pessoa com o endereço pode criar conta, e o tutor de IA gasta a sua chave do OpenRouter. Se o
  endereço for público, avalie limitar o acesso (rede da faculdade, convite) ou deixar o tutor em modo demonstração.
- **Privacidade (LGPD):** a sessão do LEX equivale a uma senha enquanto vale. Informe os alunos do que é guardado e que podem
  desconectar a qualquer momento.
- **Termos de uso da faculdade (D10):** confirme que ler a própria conta do aluno é permitido. O EduMind só faz GET, com
  identificação própria no `User-Agent`, e espera entre requisições.
- Troque as senhas de demonstração (`admin12345`, `aluno12345`): o `npm run seed` **não** deve ser rodado em produção.

## O que a CI valida

`.github/workflows/ci.yml` tem o job **Imagem Docker**: constrói a imagem, sobe com configuração do LEX e confere `/api/health`, o
front, o CSP e que a API recusa subir sem `LEX_SESSION_KEY`.
