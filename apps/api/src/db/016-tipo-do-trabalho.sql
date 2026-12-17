-- Tipo da atividade informado pelo aluno (migração 16). Só acrescenta uma coluna nula em assignments.
--
-- O LEX não diz se a coluna de notas é prova, trabalho ou exercício. O app deduz pelo NOME, na hora de mostrar
-- (`classifyAssignment`, contracts/assignmentKind.ts), então nada deduzido é gravado e a regra pode melhorar sem migrar dados.
-- Esta coluna guarda só o que o ALUNO corrigiu ou informou; vale mais que a regra e a sincronização não a altera
-- (como `weight` e `delivered_outside_at`). Conta como anotação do aluno na retenção: o trabalho que saiu do LEX e tem
-- tipo informado não é apagado.
alter table assignments add column kind_informed text check (kind_informed in ('prova','trabalho','exercicio'));
