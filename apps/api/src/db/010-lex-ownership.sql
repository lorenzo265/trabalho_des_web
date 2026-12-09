-- Dono de cada dado (migração 10, ADR 0001). Só acrescenta: colunas novas, nenhuma tabela refeita.

-- Disciplina: `official_name` é o nome que o LEX deu (nulo = disciplina manual) e só a importação o escreve; `alias` é o
-- apelido do aluno; `name` continua sendo o nome EXIBIDO (`alias` ou, sem ele, `official_name`), gravado por um escritor
-- só (setSubjectNames em modules/subjects/repo.ts), então as consultas que leem `name` não mudam. `hidden_at`: o aluno
-- ocultou (em vez de apagar, porque a apagada voltaria na importação seguinte). `left_lex_at`: o LEX deixou de trazer a
-- disciplina na última leitura (fim do semestre): vira "período anterior" e nunca é apagada sozinha.
alter table subjects add column official_name text;
alter table subjects add column alias text;
alter table subjects add column hidden_at text;
alter table subjects add column left_lex_at text;

-- Trabalho: `delivered_outside_at` é a anotação "entreguei fora do LEX" (o LEX continua dizendo "pendente");
-- `left_lex_at` marca o que sumiu da última leitura (visível riscado por 30 dias; a retenção é da fase 4).
alter table assignments add column delivered_outside_at text;
alter table assignments add column left_lex_at text;
create index assignments_left_lex_idx on assignments (user_id, left_lex_at) where left_lex_at is not null;

-- Instante da leitura (`fetchedAt` de quem leu o LEX), para recusar uma leitura mais velha que a última importada.
-- Importações antigas ficam com nulo: a checagem só vale depois da primeira importação nova.
alter table sync_runs add column fetched_at text;

-- Disciplinas que já estavam ligadas ao LEX: o nome gravado era o do LEX. As ligadas só pelo nome ficavam "manual".
update subjects set official_name = name, source = 'scraper' where external_id is not null;

-- O ajuste `trabalho_pronto` deixa de existir: vira a anotação no próprio trabalho (só se ainda "pendente" no LEX e do
-- mesmo aluno), com a data em que o aluno avisou. `case when json_valid` evita que uma linha com JSON quebrado derrube
-- a migração (json_extract falha em texto que não é JSON).
update assignments set delivered_outside_at = r.created_at
from (
  select user_id,
         case when json_valid(payload) then json_extract(payload, '$.assignmentId') end as assignment_id,
         min(created_at) as created_at
  from plan_adjustments
  where case when json_valid(payload) then json_extract(payload, '$.kind') end = 'trabalho_pronto'
  group by 1, 2
) r
where assignments.id = r.assignment_id and assignments.user_id = r.user_id
  and assignments.status = 'pendente' and assignments.delivered_outside_at is null;

delete from plan_adjustments
where case when json_valid(payload) then json_extract(payload, '$.kind') end = 'trabalho_pronto';

-- Propostas da IA que ainda esperavam o aluno e pediam esse ajuste: vencem agora (o tipo não existe mais).
update proposals set status = 'expired', decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
where status = 'pending' and kind = 'plan_adjustment'
  and case when json_valid(payload) then json_extract(payload, '$.adjustment.kind') end = 'trabalho_pronto';
