-- Login com Google: o `sub` (id estável da conta Google) liga a conta Google ao usuário.
-- Conta criada pelo Google não tem senha: `password_hash` fica vazio e o login por senha recusa.
alter table users add column google_sub text;
create unique index users_google_sub on users(google_sub) where google_sub is not null;
