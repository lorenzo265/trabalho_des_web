-- Meta com vínculo (migração 11, fase 3). Só acrescenta: duas colunas nulas, nenhuma tabela refeita.
--
-- A meta criada a partir do Plano de estudos (ou proposta pelo Tutor) passa a lembrar de qual tópico ou trabalho veio, para
-- a tela mostrar "Tópico: X" e para o plano não criar a mesma meta de novo quando o aluno muda o texto dela. Metas antigas
-- e as criadas à mão ficam com os dois nulos. Se o tópico ou o trabalho for apagado, a meta continua, sem o vínculo.
alter table daily_goals add column topic_id integer references topics(id) on delete set null;
alter table daily_goals add column assignment_id integer references assignments(id) on delete set null;
create index daily_goals_topic_idx on daily_goals (topic_id) where topic_id is not null;
create index daily_goals_assignment_idx on daily_goals (assignment_id) where assignment_id is not null;
