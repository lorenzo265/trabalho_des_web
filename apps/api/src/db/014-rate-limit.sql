-- Batidas dos limitadores de tentativas, gravadas no banco (migração 14, fase 5, ADR 0003). Só acrescenta uma tabela.
--
-- Uma linha por tentativa: `key` (ex.: `ai:<id do aluno>` no teto diário de IA) e `at`, o instante em milissegundos desde 1970
-- (o relógio injetável da API, `Clock`). Nada aqui aponta para outra tabela de propósito: apagar uma conversa, uma conta ou
-- uma disciplina não devolve tentativas. `pruneRateLimitHits` (lib/rate-limit.ts) apaga as de mais de 24 h; a retenção a chama.
create table rate_limit_hits (
  id  integer primary key,
  key text    not null,
  at  integer not null
);

-- A leitura é sempre "quantas batidas desta chave depois de tal instante" (e a mais velha delas).
create index rate_limit_hits_key_at_idx on rate_limit_hits (key, at);
-- A limpeza apaga por instante, sem olhar a chave.
create index rate_limit_hits_at_idx on rate_limit_hits (at);
