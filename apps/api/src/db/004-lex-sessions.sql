-- Sessão do LEX de cada aluno (cookies do login assistido), CIFRADA (AES-256-GCM) com a chave do servidor.
create table lex_sessions (
  user_id      integer primary key references users(id) on delete cascade,
  payload      text    not null,
  status       text    not null default 'ok' check (status in ('ok','expired')),
  connected_at text    not null,
  checked_at   text
);
