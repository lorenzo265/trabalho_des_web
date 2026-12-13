-- Trilha do trabalho (migração 15, ADR 0005). Só acrescenta: três tabelas novas e uma coluna nula em chat_threads.
--
-- work_tracks: uma trilha por trabalho do aluno. `brief` é o enunciado que o aluno colou (o LEX não o entrega ao adaptador);
-- `policy` é a Política de IA da atividade (por enquanto escolhida pelo aluno); `hint_level` e `attempts_since_hint` são o
-- estado da Escada de dicas. Apagar o trabalho apaga a trilha; a conversa do trabalho continua, sem o vínculo.
create table work_tracks (
  id                  integer primary key autoincrement,
  user_id             integer not null references users(id) on delete cascade,
  assignment_id       integer not null references assignments(id) on delete cascade,
  brief               text,
  policy              text    not null default 'orientar' check (policy in ('sem_ia','entender','orientar')),
  hint_level          integer not null default 0 check (hint_level between 0 and 4),
  attempts_since_hint integer not null default 0 check (attempts_since_hint >= 0),
  created_at          text    not null,
  updated_at          text    not null,
  unique (user_id, assignment_id)
);

-- work_track_stages: só as etapas que o aluno resolveu. Sem linha = pendente.
create table work_track_stages (
  track_id integer not null references work_tracks(id) on delete cascade,
  stage    integer not null check (stage between 1 and 7),
  status   text    not null check (status in ('feita','pulada')),
  at       text    not null,
  primary key (track_id, stage)
);

-- work_track_events: o Registro do processo. Só contagens e instantes, nunca o texto que o aluno escreveu (isso fica na conversa).
create table work_track_events (
  id       integer primary key autoincrement,
  track_id integer not null references work_tracks(id) on delete cascade,
  kind     text    not null check (kind in ('tentativa','dica','pedido_recusado','encaminhamento')),
  level    integer check (level between 0 and 4),
  at       text    not null
);
create index work_track_events_track_idx on work_track_events (track_id, id);

-- A conversa do Tutor em modo trabalho aponta para o trabalho. Nula nas conversas comuns.
alter table chat_threads add column assignment_id integer references assignments(id) on delete set null;
create index chat_threads_assignment_idx on chat_threads (assignment_id) where assignment_id is not null;
