import { SUBJECT_COLORS, isStaleReading, type ScrapeResult } from '@edumind/contracts';
import { all, insert, one, run, type Db } from '../../db/db';
import { HttpError } from '../../lib/errors';
import { recordChange, type ChangeInput } from '../changes/repo';
import { lexDisplayName, setSubjectNames } from '../subjects/repo';

export interface ImportStats {
  subjects: number;
  lessons: number;
  assignments: number;
  created: number;
  updated: number;
  /** Novidades registradas (0 na primeira sincronização com sucesso, que é só a linha de base). */
  changes: number;
  /** Trabalhos que sumiram do LEX nesta leitura e ganharam a marca "saiu do LEX" (os já marcados não contam de novo). */
  leftLex: number;
}

export interface ImportOptions {
  /** Execução de sync que originou a importação (liga as novidades a ela). */
  syncRunId?: number;
  /** Força (ou nega) a linha de base; por padrão: não houve nenhum sync com sucesso antes. */
  baseline?: boolean;
}

/** Quantas aulas novas de uma mesma disciplina viram um aviso só ("12 aulas novas"). */
const LESSON_GROUP_THRESHOLD = 3;

/**
 * Recusa (409 `stale_reading`) a leitura mais velha que a última importada com sucesso pelo aluno, com a tolerância de
 * `LEX_READING_TOLERANCE_MINUTES`; a mesma leitura (ou uma mais nova) passa. Importações antigas, sem `fetched_at`, não contam:
 * a checagem só vale depois da primeira importação nova.
 */
export function assertFreshReading(db: Db, userId: number, fetchedAt: string): void {
  const last = one<{ f: string | null }>(db, "select max(fetched_at) as f from sync_runs where user_id = ? and status = 'ok' and fetched_at is not null", userId)?.f ?? null;
  if (isStaleReading(fetchedAt, last)) {
    throw new HttpError(
      409,
      'stale_reading',
      'Essa leitura do LEX é mais antiga que a última que você importou. Abra o LEX e clique no favorito de novo.',
    );
  }
}

const lessonWhen = (date: string, start: string, end: string): string => `${date} ${start}–${end}`;

interface SubjectLite {
  id: number;
  name: string;
  official_name: string | null;
  professor: string | null;
  room: string | null;
  external_id: string | null;
  hidden_at: string | null;
}

/**
 * Importação IDEMPOTENTE do resultado do scraper, numa transação:
 * rodar duas vezes com os mesmos dados não duplica nada e não conta mudanças.
 * Disciplina: por `external_id`; senão vincula pelo nome a uma existente; senão cria.
 *
 * O LEX é dono do que lê (ADR 0001). O que a leitura traz é escrito aqui; o que ela NÃO traz ganha a marca `left_lex_at`
 * (nada é apagado): trabalho ausente de uma disciplina presente, e disciplina ausente da leitura (vai para "período
 * anterior"; os trabalhos dela ficam sem marca, para manter as notas). Isso só é seguro porque a leitura do LEX é tudo ou
 * nada (uma disciplina que falha derruba a leitura inteira) e porque uma leitura sem disciplina nenhuma não marca nada.
 */
export function importScrape(
  db: Db,
  userId: number,
  result: ScrapeResult,
  nowIso: string,
  opts: ImportOptions = {},
): ImportStats {
  const stats: ImportStats = { subjects: result.courses.length, lessons: 0, assignments: 0, created: 0, updated: 0, changes: 0, leftLex: 0 };

  db.transaction(() => {
    assertFreshReading(db, userId, result.fetchedAt);
    // O instante da leitura nunca passa de "agora" (relógio do navegador adiantado não trava as próximas leituras).
    if (opts.syncRunId !== undefined) {
      const fetched = new Date(Math.min(Date.parse(result.fetchedAt), Date.parse(nowIso))).toISOString();
      run(db, 'update sync_runs set fetched_at = ? where id = ?', fetched, opts.syncRunId);
    }
    // Linha de base: sem sync anterior bem-sucedido, tudo é "novo" e não vale como novidade.
    const baseline = opts.baseline ?? !one(db, "select 1 as x from sync_runs where user_id = ? and status = 'ok' limit 1", userId);
    const changes: ChangeInput[] = [];
    const newSubjectIds = new Set<number>(); // disciplina nova: o aviso é um só, não um por aula/trabalho
    // Disciplina oculta continua sendo atualizada, mas não gera novidades (o aluno disse que não quer vê-la).
    let quiet = false;
    const note = (c: ChangeInput) => {
      if (!baseline && !quiet) changes.push(c);
    };

    // Dados de demonstração do seed (external_id "seed:*") dão lugar aos dados reais da fonte.
    if (result.courses.length) {
      run(db, "delete from lessons where user_id = ? and external_id like 'seed:%'", userId);
      run(db, "delete from assignments where user_id = ? and external_id like 'seed:%'", userId);
    }
    for (const course of result.courses) {
      let subject = one<SubjectLite>(
        db,
        'select id, name, official_name, professor, room, external_id, hidden_at from subjects where user_id = ? and external_id = ?',
        userId, course.externalId,
      );

      if (subject) {
        // O LEX manda no nome oficial, no professor e na sala (se ele não informar, fica o último valor). O apelido, a
        // visibilidade, a cor e a média desejada são do aluno e nunca entram aqui.
        const professor = course.professor ?? subject.professor;
        const room = course.room ?? subject.room;
        let changed = professor !== subject.professor || room !== subject.room;
        if (professor !== subject.professor || room !== subject.room) {
          run(db, 'update subjects set professor = ?, room = ? where id = ?', professor, room, subject.id);
        }
        if (course.name !== subject.official_name) {
          subject = { ...subject, name: setSubjectNames(db, subject.id, { officialName: course.name }) };
          changed = true;
        }
        if (changed) stats.updated++;
        run(db, 'update subjects set left_lex_at = null where id = ? and left_lex_at is not null', subject.id); // o LEX voltou a trazer
      } else {
        const byName = one<SubjectLite>(
          db,
          'select id, name, official_name, professor, room, external_id, hidden_at from subjects where user_id = ? and name = ? and external_id is null',
          userId, course.name,
        );
        if (byName) {
          // Disciplina que o aluno criou com o mesmo nome: passa a ser a do LEX (professor e sala, os da faculdade quando informados).
          const professor = course.professor ?? byName.professor;
          const room = course.room ?? byName.room;
          run(
            db,
            "update subjects set external_id = ?, source = 'scraper', professor = ?, room = ?, left_lex_at = null where id = ?",
            course.externalId, professor, room, byName.id,
          );
          const name = setSubjectNames(db, byName.id, { officialName: course.name }); // mesma disciplina, só a grafia oficial
          subject = { ...byName, name, official_name: course.name, professor, room, external_id: course.externalId };
          stats.updated++;
        } else {
          const count = one<{ c: number }>(db, 'select count(*) c from subjects where user_id = ?', userId)!.c;
          // Se o nome já existir com outro external_id, ganha o código da disciplina para respeitar a unicidade.
          const name = lexDisplayName(db, userId, course.name, course.externalId);
          const id = insert(
            db,
            `insert into subjects (user_id, name, official_name, professor, room, color, source, external_id, created_at)
             values (?, ?, ?, ?, ?, ?, 'scraper', ?, ?)`,
            userId, name, course.name, course.professor, course.room, SUBJECT_COLORS[count % SUBJECT_COLORS.length]!, course.externalId, nowIso,
          );
          subject = { id, name, official_name: course.name, professor: course.professor, room: course.room, external_id: course.externalId, hidden_at: null };
          stats.created++;
          newSubjectIds.add(id);
          note({ subjectId: id, kind: 'subject_new', title: name });
        }
      }
      const subjectId = subject.id;
      quiet = subject.hidden_at !== null;
      const subjectName = subject.name;
      const isNewSubject = newSubjectIds.has(subjectId);
      const newLessons: ChangeInput[] = [];

      for (const l of course.lessons) {
        stats.lessons++;
        const cur = one<{ id: number; subject_id: number; date: string; start_time: string; end_time: string; topic: string | null; room: string | null }>(
          db, 'select * from lessons where user_id = ? and external_id = ?', userId, l.externalId,
        );
        if (!cur) {
          insert(
            db,
            `insert into lessons (user_id, subject_id, external_id, date, start_time, end_time, topic, room, updated_at)
             values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            userId, subjectId, l.externalId, l.date, l.start, l.end, l.topic, l.room, nowIso,
          );
          stats.created++;
          if (!isNewSubject) {
            newLessons.push({ subjectId, kind: 'lesson_new', title: l.topic ?? subjectName, newValue: lessonWhen(l.date, l.start, l.end) });
          }
        } else if (
          cur.subject_id !== subjectId || cur.date !== l.date || cur.start_time !== l.start ||
          cur.end_time !== l.end || cur.topic !== l.topic || cur.room !== l.room
        ) {
          run(
            db,
            `update lessons set subject_id = ?, date = ?, start_time = ?, end_time = ?, topic = ?, room = ?, updated_at = ?
             where id = ?`,
            subjectId, l.date, l.start, l.end, l.topic, l.room, nowIso, cur.id,
          );
          stats.updated++;
          const title = l.topic ?? cur.topic ?? subjectName;
          if (cur.date !== l.date || cur.start_time !== l.start || cur.end_time !== l.end) {
            note({
              subjectId, kind: 'lesson_rescheduled', title,
              oldValue: lessonWhen(cur.date, cur.start_time, cur.end_time), newValue: lessonWhen(l.date, l.start, l.end),
            });
          } else if (cur.room !== l.room) {
            note({ subjectId, kind: 'lesson_room_changed', title, oldValue: cur.room ?? '—', newValue: l.room ?? '—' });
          }
          // Mudança só do tópico (o professor preenche depois) não é novidade.
        }
      }
      if (newLessons.length > LESSON_GROUP_THRESHOLD) {
        note({ subjectId, kind: 'lessons_added', title: subjectName, newValue: String(newLessons.length) });
      } else {
        newLessons.forEach(note);
      }

      for (const a of course.assignments) {
        stats.assignments++;
        const cur = one<{ id: number; subject_id: number; title: string; description: string | null; due_date: string; status: string; grade: number | null; left_lex_at: string | null }>(
          db, 'select * from assignments where user_id = ? and external_id = ?', userId, a.externalId,
        );
        if (!cur) {
          insert(
            db,
            `insert into assignments (user_id, subject_id, external_id, title, description, due_date, status, grade, updated_at)
             values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            userId, subjectId, a.externalId, a.title, a.description, a.dueDate, a.status, a.grade, nowIso,
          );
          stats.created++;
          if (!isNewSubject) note({ subjectId, kind: 'assignment_new', title: a.title, newValue: a.dueDate });
        } else if (
          cur.subject_id !== subjectId || cur.title !== a.title || cur.description !== a.description ||
          cur.due_date !== a.dueDate || cur.status !== a.status || cur.grade !== a.grade || cur.left_lex_at !== null
        ) {
          // Só os campos do LEX: o peso e "entreguei fora do LEX" são do aluno e nunca entram aqui. Voltou a aparecer: limpa a marca.
          run(
            db,
            `update assignments set subject_id = ?, title = ?, description = ?, due_date = ?, status = ?, grade = ?, left_lex_at = null, updated_at = ?
             where id = ?`,
            subjectId, a.title, a.description, a.dueDate, a.status, a.grade, nowIso, cur.id,
          );
          stats.updated++;
          if (cur.due_date !== a.dueDate) {
            note({ subjectId, kind: 'assignment_due_changed', title: a.title, oldValue: cur.due_date, newValue: a.dueDate });
          }
          const gradePosted = cur.grade === null && a.grade !== null;
          if (gradePosted) {
            note({ subjectId, kind: 'grade_posted', title: a.title, newValue: String(a.grade) });
          } else if (cur.grade !== null && a.grade !== null && cur.grade !== a.grade) {
            note({ subjectId, kind: 'grade_changed', title: a.title, oldValue: String(cur.grade), newValue: String(a.grade) });
          }
          // "corrigido" junto com a nota já é contado em "nota lançada".
          if (cur.status !== a.status && !(gradePosted && a.status === 'corrigido')) {
            note({ subjectId, kind: 'assignment_status_changed', title: a.title, oldValue: cur.status, newValue: a.status });
          }
        }
      }
    }

    // Depois do laço, com o banco já atualizado: o que a leitura não trouxe.
    if (result.courses.length) {
      const present = new Set<string>();
      for (const course of result.courses) {
        present.add(course.externalId);
        const subjectId = one<{ id: number }>(db, 'select id from subjects where user_id = ? and external_id = ?', userId, course.externalId)!.id;
        const brought = new Set(course.assignments.map((a) => a.externalId));
        for (const a of all<{ id: number; external_id: string }>(
          db,
          "select id, external_id from assignments where user_id = ? and subject_id = ? and left_lex_at is null and external_id not like 'seed:%'",
          userId, subjectId,
        )) {
          if (brought.has(a.external_id)) continue;
          run(db, 'update assignments set left_lex_at = ? where id = ?', nowIso, a.id);
          stats.leftLex++;
        }
      }
      for (const s of all<{ id: number; external_id: string }>(
        db, 'select id, external_id from subjects where user_id = ? and external_id is not null and left_lex_at is null', userId,
      )) {
        if (!present.has(s.external_id)) run(db, 'update subjects set left_lex_at = ? where id = ?', nowIso, s.id);
      }
    }

    for (const c of changes) recordChange(db, userId, opts.syncRunId ?? null, nowIso, c);
    stats.changes = changes.length;
  })();

  return stats;
}

/** Marca como erro as sincronizações que ficaram "rodando" quando o servidor foi reiniciado. */
export function recoverStaleSyncs(db: Db, nowIso: string): number {
  const stale = all<{ id: number }>(db, "select id from sync_runs where status = 'running'");
  for (const s of stale) {
    run(
      db,
      "update sync_runs set status = 'error', finished_at = ?, error = ? where id = ?",
      nowIso, 'Interrompida porque o servidor foi reiniciado.', s.id,
    );
  }
  return stale.length;
}
