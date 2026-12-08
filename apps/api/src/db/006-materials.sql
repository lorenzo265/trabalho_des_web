-- Materiais das disciplinas (arquivos do LEX enviados pelo aluno no .zip do favorito). O arquivo fica no disco em
-- MATERIALS_DIR/<user_id>/<id>; aqui só o índice. Apagar a disciplina ou o usuário apaga as linhas (o app apaga os arquivos).
create table materials (
  id          integer primary key autoincrement,
  user_id     integer not null references users(id) on delete cascade,
  subject_id  integer not null references subjects(id) on delete cascade,
  folders     text    not null default '[]',   -- JSON: pastas dentro do .zip, sem a da disciplina
  file_name   text    not null,
  mime_type   text    not null,
  size        integer not null,
  sha256      text    not null,
  status      text    not null default 'pending' check (status in ('pending','ok','skipped','failed')),
  error       text,
  created_at  text    not null,
  indexed_at  text
);
create index materials_subject_idx on materials (user_id, subject_id);
create unique index materials_path_idx on materials (subject_id, folders, file_name);

-- Trechos de texto dos materiais para a busca do Tutor IA (sem acentos na busca: "heranca" acha "herança").
create virtual table material_chunks using fts5(
  text,
  ref         unindexed,   -- "p. 3", "slide 2" ou ''
  material_id unindexed,
  subject_id  unindexed,
  user_id     unindexed,
  tokenize = 'unicode61 remove_diacritics 2'
);
