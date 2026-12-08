-- Ajustes do plano de estudos e "peso informado" (migração 8). Só acrescenta.

-- Ajustes que o aluno declarou (prova, pouco tempo na semana, trabalho pronto, foco). A lista de tipos é fechada e
-- validada por planAdjustmentSchema (packages/contracts/src/plan.ts); os ids dentro do JSON são conferidos contra os
-- dados do aluno a cada leitura (checkAdjustment), então um ajuste que deixou de valer é ignorado.
create table plan_adjustments (
  id          integer primary key,
  user_id     integer not null references users(id) on delete cascade,
  payload     text    not null,   -- JSON de um PlanAdjustment
  source      text    not null default 'aluno' check (source in ('aluno', 'tutor')),
  ends_on     text    not null,   -- AAAA-MM-DD: depois desta data o ajuste não é lido (fim do período, data da prova, prazo + 7 dias)
  created_at  text    not null
);
create index plan_adjustments_user_idx on plan_adjustments (user_id, ends_on);

-- 1 quando o aluno mesmo definiu o peso do trabalho. O peso padrão (1) é uma suposição do app: o plano só diz
-- "vale X% da média" quando algum peso da disciplina foi informado. Quem já tinha mudado um peso fica como informado.
alter table assignments add column weight_informed integer not null default 0 check (weight_informed in (0, 1));
update assignments set weight_informed = 1 where weight <> 1;
