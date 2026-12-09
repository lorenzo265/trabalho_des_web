-- Aviso de privacidade (migração 11, ADR 0002). Só acrescenta.
-- Quando o aluno marcou "li o aviso de privacidade" ao criar a conta (cadastro por senha ou pelo Google).
-- Contas anteriores ao aviso ficam com nulo: não houve aceite a registrar.
alter table users add column privacy_accepted_at text;
