import { Router } from 'express';
import { subjectInputSchema, subjectPatchSchema } from '@edumind/contracts';
import type { Ctx } from '../../context';
import { all, insert, run } from '../../db/db';
import type { SubjectRow } from '../../db/rows';
import { HttpError } from '../../lib/errors';
import { intParam, parseBody } from '../../lib/http';
import { toSubject } from '../../lib/mappers';
import { requireAuth } from '../../middleware/auth';
import { purgeSubjectMaterials } from '../materials/storage';
import { SUBJECT_SQL, normalizeName, requireSubject, setSubjectNames, subjectNameOwner } from './repo';

const nameTaken = (owner: { hidden: boolean }) =>
  new HttpError(
    409,
    'name_taken',
    owner.hidden ? 'Você tem uma disciplina oculta com esse nome. Mostre-a de novo em Disciplinas.' : 'Você já tem uma disciplina com esse nome.',
  );
const LEX_OWNED = new HttpError(422, 'lex_owned', 'Esse dado vem do LEX e não pode ser editado aqui. Para mudar o nome na sua tela, use o apelido.');

export function subjectRoutes(ctx: Ctx): Router {
  const r = Router();
  const { db, config } = ctx;
  r.use('/subjects', requireAuth);

  // Por padrão só as visíveis; `?hidden=1` lista só as que o aluno ocultou.
  r.get('/subjects', (req, res) => {
    const hidden = req.query.hidden === '1';
    const rows = all<SubjectRow>(
      db,
      `${SUBJECT_SQL} where s.user_id = ? and s.hidden_at is ${hidden ? 'not null' : 'null'} order by s.id`,
      req.auth!.user.id,
    );
    // Ordem alfabética em português (o collate do SQLite não entende acentos).
    const byName = new Intl.Collator('pt-BR', { sensitivity: 'base' });
    res.json({ items: rows.map(toSubject).sort((a, b) => byName.compare(a.name, b.name)) });
  });

  r.post('/subjects', (req, res) => {
    const userId = req.auth!.user.id;
    const input = parseBody(subjectInputSchema, req.body);
    const owner = subjectNameOwner(db, userId, input.name);
    if (owner) throw nameTaken(owner);
    const id = insert(
      db,
      `insert into subjects (user_id, name, professor, room, color, source, created_at)
       values (?, ?, ?, ?, ?, 'manual', ?)`,
      userId, input.name, input.professor, input.room, input.color, ctx.now(),
    );
    res.status(201).json(toSubject(requireSubject(db, userId, id)));
  });

  r.get('/subjects/:id', (req, res) => {
    res.json(toSubject(requireSubject(db, req.auth!.user.id, intParam(req))));
  });

  /**
   * Disciplina do LEX (`external_id`): nome oficial e professor são do LEX (diferente do gravado = 422 `lex_owned`; igual
   * passa, para o formulário que reenvia tudo continuar valendo). O aluno anota por cima: apelido, sala, cor e média.
   * Disciplina criada pelo aluno é toda dele e não tem apelido.
   */
  r.patch('/subjects/:id', (req, res) => {
    const userId = req.auth!.user.id;
    const current = requireSubject(db, userId, intParam(req));
    const patch = parseBody(subjectPatchSchema, req.body);
    const fromLex = current.external_id !== null;
    // Texto vazio em professor/sala limpa o campo.
    const text = (v: string | null | undefined, keep: string | null) =>
      v === undefined ? keep : v === null || v === '' ? null : v;
    const professor = text(patch.professor, current.professor);

    let names: Parameters<typeof setSubjectNames>[2] | null = null;
    if (fromLex) {
      const sameName = patch.name === undefined || [current.name, current.official_name].some((n) => n !== null && normalizeName(n) === normalizeName(patch.name!));
      if (!sameName || professor !== current.professor) throw LEX_OWNED;
      if (patch.alias !== undefined) {
        const alias = patch.alias === null || patch.alias === '' || normalizeName(patch.alias) === normalizeName(current.official_name ?? '') ? null : patch.alias;
        const owner = alias === null ? undefined : subjectNameOwner(db, userId, alias, current.id);
        if (owner) throw nameTaken(owner);
        names = { alias };
      }
    } else {
      if (patch.alias) throw new HttpError(422, 'validation_error', 'Disciplina criada por você não tem apelido: mude o nome dela.');
      if (patch.name !== undefined) {
        const owner = subjectNameOwner(db, userId, patch.name, current.id);
        if (owner) throw nameTaken(owner);
        names = { manualName: patch.name };
      }
    }
    db.transaction(() => {
      run(
        db,
        'update subjects set professor = ?, room = ?, color = ?, target_average = ? where id = ?',
        professor,
        text(patch.room, current.room),
        patch.color ?? current.color,
        patch.targetAverage ?? current.target_average,
        current.id,
      );
      if (names) setSubjectNames(db, current.id, names);
      // Ocultar não apaga nada: só tira a disciplina das listas (a hora de ocultar fica; ocultar de novo não a muda).
      if (patch.hidden === true && current.hidden_at === null) run(db, 'update subjects set hidden_at = ? where id = ?', ctx.now(), current.id);
      if (patch.hidden === false) run(db, 'update subjects set hidden_at = null where id = ?', current.id);
    })();
    res.json(toSubject(requireSubject(db, userId, current.id)));
  });

  // Tópicos, metas, aulas, trabalhos e conversas ligados caem em cascata. Disciplina que o LEX ainda traz não se apaga: ela
  // voltaria na próxima importação, então o aluno a oculta. Manual e de período anterior (o LEX parou de trazer), sim.
  r.delete('/subjects/:id', (req, res) => {
    const s = requireSubject(db, req.auth!.user.id, intParam(req));
    if (s.external_id !== null && s.left_lex_at === null) {
      throw new HttpError(409, 'lex_subject', 'Disciplina do LEX não pode ser excluída: ela voltaria na próxima importação. Oculte-a para tirá-la da sua tela.');
    }
    // Os trechos (FTS) e os arquivos dos materiais não caem em cascata: apaga antes.
    purgeSubjectMaterials(db, config, s.user_id, s.id);
    run(db, 'delete from subjects where id = ?', s.id);
    res.status(204).end();
  });

  return r;
}
