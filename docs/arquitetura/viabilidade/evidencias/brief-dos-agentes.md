# Brief comum: avaliação de viabilidade de um candidato de arquitetura

You are one of 7 agents. Each one evaluates ONE architecture candidate of the EduMind project (a study organizer with an AI tutor, built by a student group). The project owner is asleep and will read your assessment in the morning. Nobody can answer questions during your run: make reasonable decisions yourself and list the decisions the group must make at the end.

## The project

- npm workspaces monorepo: `apps/api` (Express 5, better-sqlite3, migrations by `user_version`, Vitest + supertest), `apps/web` (React 19, Vite 7, React Router 7, TanStack Query, PWA), `packages/contracts` (zod v4, shared types), `apps/scraper` (reads the college portal "LEX").
- Production setup is in `docs/deploy.md`: one Docker image, ONE instance, SQLite file on a volume, the Tutor uses OpenRouter when `OPENROUTER_API_KEY` is set, otherwise a demo mode.
- The latest commit (`d275458`) added a diagnostic questionnaire and an evidence-based study plan (`apps/api/src/modules/plan/*`, `packages/contracts/src/plan.ts`, `apps/web/src/pages/StudyPlan.tsx`, `StudyDiagnostic.tsx`). Research behind it: `docs/pesquisa/tecnicas-de-estudo.md`.
- The architecture review that proposed the 7 candidates is in `/tmp/claude-0/s/937269396768/scratchpad/viabilidade/relatorio-arquitetura.txt` (plain text of an HTML report; the "Arquitetura proposta para a IA" section at the end explains how the AI is meant to enter the app). Line numbers in it may be stale or wrong: verify them.
- There is no CONTEXT.md and no ADR. Domain names come from the app: Disciplina, Tópico, Trabalho, Meta do dia, Projeção de notas, Professor Tutor, Situação do aluno, Plano de estudos, Diagnóstico.

## Your workspace (strict)

- Work ONLY inside your own git worktree: `/tmp/claude-0/s/937269396768/scratchpad/wt/cN` (N = your candidate number). It is on a local branch `spike/candidato-N` at commit `d275458`, with `node_modules` already in place. Use absolute paths or `cd` into it in every command.
- `/home/user/trabalho_des_web` is the main checkout: read it if you like, NEVER write to it, never run git commands that change it.
- Never `git push`, never create remote branches, PRs, issues or comments. Local commits in your worktree are fine.
- Do NOT start dev servers and do NOT run the e2e suite: ports 3001/5173 are shared with the other 6 agents.
- Do NOT call any real LLM API (no key, and it costs money). Prove adapters with fakes and typecheck.
- Install a new npm package only if your spike truly needs it, and only inside your worktree.

## Commands (run from your worktree)

- API tests: `cd <wt>/apps/api && npx vitest run`  (baseline at d275458: 313 passed, 1 skipped)
- Web tests: `cd <wt>/apps/web && npx vitest run` (baseline: 259 passed)
- Typecheck: `cd <wt> && npm run typecheck` (baseline: exit 0)
- Recent history for hot spots: `git -C <wt> log --oneline -40`, `git -C <wt> show --stat <sha>`

## Process

1. Read the candidate's section in the report and the files it names. Verify every claim with `file:line` evidence. If the report is wrong or overstated, say so plainly: a correction is a valuable result.
2. Design the deepened module using this vocabulary (keep these words, translated as shown): módulo (module), interface (everything a caller must know: types, invariants, errors, ordering), implementação, profundo/raso (deep/shallow), seam (where the interface lives), adapter, alavancagem (leverage, what callers gain), localidade (locality, what maintainers gain). Apply the deletion test (deleting the module: does complexity vanish, or reappear in N callers?). One adapter = hypothetical seam, two = real seam. Sketch the interface as TypeScript signatures. Consider at least one real alternative and say why you would not pick it.
3. Spike, time-boxed: build the SMALLEST vertical slice that proves the idea on 1–2 real callers, keeping all tests green (add tests through the new interface). The spike is evidence for viability, not the full refactor. If a spike would prove nothing useful, skip it and say why, but still measure something real (counts of call sites, files touched per change in git history, etc.).
4. Run the three commands above at the end and record the exact numbers.
5. Save the spike as a patch: `cd <wt> && git add -A && git diff --cached d275458 > /tmp/claude-0/s/937269396768/scratchpad/viabilidade/candidato-N.patch` (node_modules is gitignored). If there is no spike, do not create the patch.
6. Write the assessment (below) to `/tmp/claude-0/s/937269396768/scratchpad/viabilidade/candidato-N.md`.

## How to write the assessment

- Brazilian Portuguese, for a student group. Short, plain sentences. Explain each technical term the first time it appears. No hype, no filler, no "é importante notar".
- Every claim must be checkable: `arquivo:linha`, a command and its result, or a count. Do not invent numbers. Effort estimates are labelled as estimates and state their assumption.
- Report test results exactly. If the spike failed or you dropped it, say so.
- Keep it under ~250 lines. Use this template:

```markdown
# Candidato N · <título>

| | |
|---|---|
| Veredito | Fazer agora · Fazer depois de <X> · Não fazer agora |
| Viabilidade técnica | Alta · Média · Baixa |
| Esforço estimado | P (até 1 dia) · M (2 a 4 dias) · G (1 a 2 semanas), para uma pessoa que já conhece o código |
| Risco | Baixo · Médio · Alto, com o motivo em uma frase |
| Depende de | candidatos ... (ou "nenhum") |
| Spike | o que foi construído, em uma linha · API x passaram · web y passaram · typecheck ok/erro |

## Resumo
3 a 5 frases: o problema, a proposta, o que o spike mostrou, a recomendação.

## O que existe hoje
Evidência com arquivo:linha. Confirme ou corrija o relatório.

## Proposta
O módulo, a interface (assinaturas TypeScript), o que fica atrás do seam, os adapters. Alternativa considerada e por que não.

## O que o spike provou
O que foi construído (arquivos), comandos rodados e resultados. O que ele NÃO provou.

## Custos e riscos
Inclui produção (docs/deploy.md), migração de dados, testes que mudam, curva de aprendizado do grupo.

## Como isso ajuda a IA no app
Ligação com Tutor, Plano de estudos, coach de trabalhos (ver a seção final do relatório).

## Plano em passos pequenos
Passos numerados; cada um mantém os testes verdes e pode virar um commit.

## Decisões para o grupo
As perguntas que você faria ao grupo, cada uma com a sua resposta recomendada.

## Recomendação
```

## Your final reply (to the orchestrator, not the user)

At most 15 lines: verdict, viability, effort, risk, the exact test numbers, whether a patch exists, the two output paths, and anything that surprised you or that you could not verify.
