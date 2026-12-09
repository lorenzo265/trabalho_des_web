---
status: aceita
data: 2026-12-09
implementação: fase 4
---

# 0002. Prazos de guarda

## Contexto

O app guarda nome, e-mail e IP de cada login sem prazo, e o registro continua depois que a conta é apagada (`apps/api/src/db/schema.sql:36-48`; o aviso está em `apps/web/src/pages/admin/Users.tsx:29`). Cada migração grava uma cópia inteira do banco que ninguém apaga (`apps/api/src/db/db.ts:44`). Só os ajustes do plano e as propostas vencem sozinhos (`sweepExpired`, agendado em `apps/api/src/server.ts:46-47`).

O aluno não tem como apagar a própria conta nem baixar os dados. Só o admin apaga (`apps/api/src/modules/admin/routes.ts:110-124`), e essa rota deixa arquivos no disco e texto no índice de busca. A revisão em `docs/arquitetura/revisao-informacao.html` (problema B) detalha cada caso.

Como contexto, a LGPD (Lei 13.709/2018, art. 18) prevê para o titular os direitos de acesso, portabilidade e eliminação dos dados. Esta decisão não é parecer jurídico.

## Decisão

| Dado | Prazo |
|---|---|
| Registro de acessos (nome, e-mail, IP) | 90 dias; anonimizado quando a conta é apagada |
| Sessões encerradas | 90 dias |
| Novidades do LEX (`change_events`) | 180 dias |
| Trabalhos que saíram do LEX | 30 dias, só sem nota e sem anotação (ADR 0001) |
| Propostas já resolvidas | 30 dias |
| Ajustes do plano vencidos | 30 dias |
| Cópias do banco antes de migrar | as 2 mais recentes |
| Conversas, materiais, tópicos, metas | até o aluno apagar ou apagar a conta |

Uma rotina diária da API (`runRetention`, em `apps/api/src/modules/retention/`) aplica os prazos. Na tela Perfil o aluno ganha "Baixar meus dados" (arquivo JSON) e "Apagar minha conta", que apaga também os arquivos de material e o texto indexado. Os dois botões e a rotina chegam na fase 4.

## Consequências

O admin deixa de ver acessos com mais de 90 dias. O registro serve para investigar acesso recente, então a perda é pretendida. Apagar a conta passa a ter um caminho só (`deleteAccount`), usado pelo aluno e pelo admin. A rotina também apaga os órfãos de exclusões antigas, que são trechos de texto sem material e pastas de usuário que não existe mais.

Os prazos são números escolhidos pelo grupo, não exigência legal. Mudar um prazo é mudar uma constante e este ADR.

## Alternativas descartadas

Guardar tudo e só atender pedidos de exclusão deixa o registro de acessos acumulando dado pessoal sem uso. Um prazo único para todos os dados faria o IP de um login durar tanto quanto as novidades do LEX, que 180 dias (um semestre) justificam e ele não. Apagar conversas depois de um prazo foi descartado porque elas são do aluno, e o app não tem motivo para tirá-las antes de ele decidir.
