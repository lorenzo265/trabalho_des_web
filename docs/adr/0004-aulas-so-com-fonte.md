---
status: aceita
data: 2026-12-09
implementação: fase 3
---

# 0004. Aulas só aparecem quando há fonte

## Contexto

O adaptador do Blackboard devolve `lessons: []`, porque o LEX não publica grade horária (`apps/scraper/src/adapters/blackboard.ts:22-23,216`). O comentário do adaptador diz que as aulas "continuam sendo cadastradas no EduMind", mas a API só tem `GET /lessons` (`apps/api/src/modules/lessons/routes.ts:17`) e nenhuma rota para criar aula.

Em produção a tela Aulas fica vazia. O Dashboard, o Calendário, a aba de aulas da disciplina e o contexto do Tutor também mostram "próximas aulas" que nunca existem. A revisão (`docs/arquitetura/revisao-informacao.html`, problema A) registra o caso.

A página `/aulas` contém ainda "Sincronizar com a faculdade" e "Trabalhos e prazos" (`apps/web/src/pages/Lessons.tsx`), então não pode simplesmente sumir.

## Decisão

1. A interface de aulas só aparece quando há aulas no banco: agenda semanal, "próximas aulas" do Dashboard, aba de aulas da disciplina, aulas do Calendário e seção de aulas do contexto do Tutor.
2. Os dados de demonstração continuam com aulas, então a demonstração segue completa.
3. A página "Aulas" passa a se chamar "Trabalhos", porque o que ela tem de útil é a sincronização e os prazos.
4. O comentário do adaptador é corrigido para dizer que as aulas não têm fonte.
5. Não haverá cadastro manual de aulas por enquanto.

## Consequências

Se uma fonte de aulas aparecer (outro adaptador, ou o LEX passar a publicar horário), a interface volta sozinha, sem mudança de código. Quem quiser a grade na tela não a tem. O custo é aceito: a rota para cadastrar aula nunca existiu, então nada que o aluno fazia hoje deixa de funcionar. O Tutor deixa de listar aulas inexistentes.

## Alternativas descartadas

Cadastro manual de aulas é o que o comentário do adaptador prometia, mas cria uma segunda fonte de dado que o LEX não confirma. O briefing limita o app a sincronizar, ver, planejar e lembrar (princípio 7, YAGNI), e aula digitada não entra nesse ciclo mínimo. Esconder a página inteira levaria junto a sincronização e os prazos. Manter a tela vazia com um texto explicativo continuaria poluindo o Dashboard e o Tutor.
