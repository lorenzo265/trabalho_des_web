# Vídeo de demonstração do EduMind

`EduMind_demo.mp4` — vídeo curto (cerca de 2 min 30 s, H.264 1280×800, sem áudio, ~2 MB) com as legendas na própria tela.
É o "vídeo curto de demonstração" da entrega 5 da proposta. Foi gravado em `localhost`, com o portal de demonstração
e o Tutor IA em **modo demonstração** (sem chave da OpenRouter; respostas simuladas).

## Roteiro (uma cena por contexto do Playwright)

1. **Celular (390×844):** login com e-mail e senha, Início com lembretes e matérias, Perfil e logout.
2. **Computador:** Aulas, sincronizar, `portal:mudar`, sincronizar de novo e as Novidades (trabalho novo, prazo, nota, aula, sala); `portal:reset` ao final.
3. **Computador:** Calendário (mês e semana) e aba Trabalhos com Notas e projeção (média desejada 10 e depois 7).
4. **Computador:** Tutor IA aberto a partir de uma disciplina, pergunta e resposta em streaming (modo demonstração).
5. **Celular, build de produção:** Início com conexão, rede cortada, recarregar e faixa "Sem conexão".
6. **Computador, administrador:** visão geral e Log de acessos com login e logout.

Fora do vídeo: login com Google, instalação no celular (precisam de Google real e de um Android) e narração.
A equipe grava essas partes com o celular.

## Como regravar

Na raiz do repositório:

```bash
npm ci && cp .env.example .env && npm run seed
npm run dev                                   # API 3001, web 5173, portal 4010
npm run build
WEB_DIST=$PWD/apps/web/dist API_PORT=3003 PORT=3003 npm run start -w @edumind/api   # outro terminal (cena 5)
CHROMIUM_PATH=/caminho/do/chrome node docs/entrega/video/gravar_video.mjs
```

Precisa de `ffmpeg` no PATH. `SCENES=3,4` grava só essas cenas (sem montar o MP4); `KEEP=1` mantém os `.webm` de cada cena.
A gravação leva uns 3 minutos. O script usa a conta `aluno@edumind.local` e o admin do `seed`; o roteiro e as legendas
ficam no próprio `gravar_video.mjs`.
