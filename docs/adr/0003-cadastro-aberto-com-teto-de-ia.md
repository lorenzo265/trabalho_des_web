---
status: aceita
data: 2026-12-09
implementação: fase 5 (teto diário) e fase 6 (ADMIN_EMAIL)
---

# 0003. Cadastro aberto com teto diário de IA

## Contexto

O cadastro aceita qualquer e-mail e não o confirma. O único limite de gasto de IA é de 20 perguntas por minuto por aluno (`apps/api/src/app.ts:68`), guardado na memória do processo e zerado a cada deploy (`app.ts:66-69`). Com uma chave paga ligada, qualquer pessoa da internet gasta o crédito do projeto até esse limite.

`bootstrapAdmin` promove a conta existente com o e-mail de `ADMIN_EMAIL` sem conferir quem a criou (`apps/api/src/modules/auth/users.ts:34-54`). Como o e-mail não é confirmado, quem se cadastrar com esse endereço antes do administrador vira admin.

A revisão (`docs/arquitetura/revisao-informacao.html`, decisão 10) recomendava restringir o cadastro ao e-mail da faculdade, com confirmação. O usuário optou por manter o cadastro aberto.

## Decisão

1. O cadastro continua aberto a qualquer e-mail.
2. O custo é controlado por um teto diário de perguntas à IA por aluno, `AI_DAILY_LIMIT`, com padrão 30, lido em `apps/api/src/config.ts`. Vale só com provedor real (Claude ou OpenRouter), não no modo demonstração.
3. O teto é gravado no banco, para que um deploy ou a exclusão de uma conversa não o zere. Contar as mensagens de `chat_messages` não resolve, porque apagar a conversa devolveria as perguntas.
4. `bootstrapAdmin` só promove uma conta existente se `ADMIN_PASSWORD` confere com a senha dela (`verifyPassword`). Se não confere, registra um aviso e não promove.

## Consequências

Qualquer pessoa pode criar conta. O teto limita o custo de cada conta. Quem cria muitas contas gasta até 30 perguntas em cada uma, e nada limita quantas contas existem. A outra barreira é o limite de cadastro por IP, de 10 em 10 minutos (`app.ts:67`, usado em `apps/api/src/modules/auth/routes.ts:31`), que também passa a ser gravado no banco na fase 6.

Acima do teto a API responde 429 com mensagem clara, e o Tutor mostra quantas perguntas restam no dia. Para outro valor, o Railway precisa de `AI_DAILY_LIMIT` definido. Se o gasto com contas falsas virar problema real, a decisão se revisa com código de convite ou confirmação por e-mail, que exige um serviço de envio.

## Alternativas descartadas

Código de convite exige distribuir e revogar códigos, um trabalho de administração que o app não tem hoje. Cadastro só com e-mail da faculdade e confirmação fecha o caso do `ADMIN_EMAIL` e limita o gasto a alunos de verdade, mas precisa de um serviço de envio de e-mail que o projeto não tem. Um teto em reais no lugar de perguntas foi descartado porque o app não registra tokens por pergunta (nenhum uso de tokens é lido em `apps/api/src/modules/chat`), e contar perguntas dá um limite simples de explicar ao aluno.
