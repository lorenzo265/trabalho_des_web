import { all, type Db } from '../../db/db';

/** Trecho de material encontrado para a pergunta do aluno (vai para o prompt do Tutor, como dado). */
export interface MaterialHit {
  materialId: number;
  fileName: string;
  /** Pastas dentro do .zip (ex.: ["Semana 1"]). */
  folders: string[];
  /** Onde no arquivo: "p. 3", "slide 2" ou "". */
  ref: string;
  text: string;
}

const STOPWORDS = new Set(
  (
    'de da do das dos que para com como uma uns umas por mais isso essa esse essas esses este esta estes estas qual quais ' +
    'sobre onde quando porque pra nos nas ele ela eles elas ser ter tem são foi meu minha meus minhas você voce me te ' +
    'explica explique explicar preciso precisa quero ajuda ajudar favor entre também tambem muito muita sua seu suas seus ' +
    'aqui como está estou fazer faz pode posso mas num numa aos pelo pela pelos pelas ainda isto aquilo cada'
  ).split(' '),
);

/** Pergunta do aluno → expressão FTS5 segura: termos entre aspas unidos por OR. `null` = nada para buscar. */
export function buildMatchQuery(query: string): string | null {
  const termos: string[] = [];
  for (const t of query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    if ([...t].length < 3 || STOPWORDS.has(t) || termos.includes(t)) continue;
    termos.push(t);
    if (termos.length >= 10) break;
  }
  return termos.length ? termos.map((t) => `"${t}"`).join(' OR ') : null;
}

const MAX_POR_MATERIAL = 2;
const MAX_TEXTO = 700;

interface Linha {
  material_id: number;
  file_name: string;
  folders: string;
  ref: string;
  text: string;
}

function pastas(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Busca (FTS5, sem acento) nos trechos dos materiais do aluno. `subjectId` = só aquela disciplina; `null` = todas.
 * A pergunta vira termos com OR (sem operadores do FTS vindos do aluno). Devolve os mais relevantes primeiro.
 */
export function searchMaterials(
  db: Db,
  opts: { userId: number; subjectId: number | null; query: string; limit?: number },
): MaterialHit[] {
  const match = buildMatchQuery(opts.query);
  if (!match) return [];
  const limit = Math.max(1, Math.floor(opts.limit ?? 4));
  const params: (string | number)[] = [match, opts.userId];
  let filtroDisciplina = '';
  if (opts.subjectId !== null) {
    filtroDisciplina = 'and c.subject_id = ?';
    params.push(opts.subjectId);
  } else {
    // Busca geral: as disciplinas que o aluno ocultou ficam de fora (pela própria disciplina ainda dá para consultar).
    filtroDisciplina = 'and c.subject_id in (select id from subjects where user_id = ? and hidden_at is null)';
    params.push(opts.userId);
  }
  let linhas: Linha[];
  try {
    linhas = all<Linha>(
      db,
      `select c.material_id as material_id, m.file_name as file_name, m.folders as folders, c.ref as ref, c.text as text
         from material_chunks c
         join materials m on m.id = c.material_id and m.status = 'ok'
        where material_chunks match ? and c.user_id = ? ${filtroDisciplina}
        order by bm25(material_chunks)
        limit 200`,
      ...params,
    );
  } catch {
    return [];
  }
  const porMaterial = new Map<number, number>();
  const hits: MaterialHit[] = [];
  for (const l of linhas) {
    const n = porMaterial.get(l.material_id) ?? 0;
    if (n >= MAX_POR_MATERIAL) continue;
    porMaterial.set(l.material_id, n + 1);
    hits.push({
      materialId: l.material_id,
      fileName: l.file_name,
      folders: pastas(l.folders),
      ref: l.ref,
      text: l.text.length > MAX_TEXTO ? l.text.slice(0, MAX_TEXTO) : l.text,
    });
    if (hits.length >= limit) break;
  }
  return hits;
}
