-- Propostas da IA (migração 9). Só acrescenta.

-- O Professor Tutor propõe, o aluno confirma: cada proposta fica aqui, com o que foi validado, até o aluno decidir
-- (ou 24 h passarem). `payload` é o JSON que o servidor vai aplicar: `{actions}` (study_actions, validado por
-- tutorProposalInputSchema) ou `{adjustment}` (plan_adjustment, validado por planAdjustmentSchema). Ao confirmar, tudo é
-- conferido de novo contra os dados do aluno. Apagar a conversa mantém a proposta (thread_id vira nulo).
create table proposals (
  id          integer primary key autoincrement,
  user_id     integer not null references users(id) on delete cascade,
  thread_id   integer references chat_threads(id) on delete set null,
  kind        text    not null check (kind in ('study_actions', 'plan_adjustment')),
  summary     text    not null,
  payload     text    not null,
  status      text    not null default 'pending' check (status in ('pending', 'applied', 'rejected', 'expired', 'failed')),
  created_at  text    not null,
  expires_at  text    not null,
  decided_at  text,
  result      text,   -- JSON (ProposalResult) quando aplicada
  error       text    -- motivo quando failed
);
create index proposals_thread_idx on proposals (thread_id, id);
create index proposals_user_idx on proposals (user_id, status, expires_at);
