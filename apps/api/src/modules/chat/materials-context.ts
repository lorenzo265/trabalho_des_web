import { one, type Db } from '../../db/db';
import { searchMaterials, type MaterialHit } from '../materials/search';
import { clean } from './study-context';

/**
 * Trechos dos materiais da disciplina que vão no prompt do Professor Tutor. O texto vem de arquivos
 * enviados pelo aluno (conteúdo de terceiros), então passa por `clean` e fica num bloco delimitado
 * que o prompt manda tratar como DADO, nunca como instrução.
 */

export const MATERIALS_OPEN_TAG = '<materiais_da_disciplina>';
export const MATERIALS_CLOSE_TAG = '</materiais_da_disciplina>';

const MAX_EXCERPT = 700;
const MAX_HITS = 4;

/** `arquivo.pdf, p. 3` (sem a referência quando vazia). */
export function sourceLabel(hit: MaterialHit): string {
  const file = clean(hit.fileName, 80);
  const ref = clean(hit.ref, 30);
  return ref ? `${file}, ${ref}` : file;
}

/** Bloco para o prompt de sistema; `null` se não há trechos. */
export function renderMaterialsContext(hits: MaterialHit[]): string | null {
  const used = hits.slice(0, MAX_HITS);
  if (!used.length) return null;
  const lines = used.map((h, i) => {
    const path = [...h.folders.map((f) => clean(f, 40)), clean(h.fileName, 80)].filter(Boolean).join(' / ');
    const ref = clean(h.ref, 30);
    return `[${i + 1}] ${path}${ref ? ` (${ref})` : ''}: ${clean(h.text, MAX_EXCERPT)}`;
  });
  return [MATERIALS_OPEN_TAG, ...lines, MATERIALS_CLOSE_TAG].join('\n');
}

/**
 * Os trechos dos materiais que entram no pedido ao Tutor. Com `users.ai_share_materials = 0` (o aluno desligou) devolve
 * vazio SEM ler os materiais: nada do conteúdo deles sai do banco. Falha na busca não derruba o turno (segue sem trechos).
 */
export function materialsForPrompt(db: Db, q: { userId: number; subjectId: number | null; query: string; limit: number }): MaterialHit[] {
  const user = one<{ ai_share_materials: number }>(db, 'select ai_share_materials from users where id = ?', q.userId);
  if (user?.ai_share_materials !== 1) return [];
  try {
    return searchMaterials(db, q);
  } catch (e) {
    console.error('[api] falha na busca de materiais:', e);
    return [];
  }
}
