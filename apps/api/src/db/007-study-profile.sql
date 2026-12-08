-- Diagnóstico de estudo (migração 7): as respostas do aluno. O perfil e o plano são DERIVADOS delas a cada leitura
-- (módulo plan), então uma melhoria nas regras vale para todos sem migrar dados.
create table study_profiles (
  user_id     integer primary key references users(id) on delete cascade,
  answers     text    not null,   -- JSON validado por studyAnswersSchema (packages/contracts/src/plan.ts)
  created_at  text    not null,
  updated_at  text    not null
);
