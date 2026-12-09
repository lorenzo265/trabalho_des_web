import type { ScrapedAssignment, ScrapedCourse } from '@edumind/contracts';
import { ScrapeError } from '../errors';
import { cleanText, dedupeByExternalId, emptyToNull } from '../normalize';
import type { ApiAdapter, CourseRef, ReadOnlyApi } from './types';

/**
 * Adaptador do LEX (Blackboard Learn Ultra da La Salle). SOMENTE LEITURA: só faz GET nos endpoints
 * REST que o próprio navegador do aluno usa (reconhecidos com `npm run lex:probe`).
 *
 * Sem navegador: só chamadas HTTP com os cookies da sessão. Login: o LEX exige senha + MFA, então NÃO há login
 * automático. O aluno entra uma vez com `npm run lex:login` (login assistido) e a sessão gravada é entregue ao
 * cliente HTTP (`storageState`). Aqui `login()` só confirma que ela ainda vale.
 *
 * Mapeamento (o que o LEX expõe → contrato):
 *  - disciplinas  ← /learn/api/v1/users/me/memberships?expand=course (só as do período em curso);
 *  - professor    ← /learn/api/public/v1/courses/{id}/users?role=Instructor&expand=user;
 *  - trabalhos    ← colunas de nota com prazo (`grading.due`, tipo ≠ Calculated) em
 *                   /learn/api/public/v1/courses/{id}/gradebook/columns;
 *  - status/nota  ← /learn/api/public/v1/courses/{id}/gradebook/users/{meuId}:
 *                   Graded → corrigido · NeedsGrading → entregue · sem entrada → pendente.
 *    A nota vai para a escala 0–10 do EduMind (pontos ÷ máximo da coluna × 10).
 *  - aulas        ← o LEX não publica grade horária (nem horário nem sala): o calendário só traz prazos
 *                   de notas. Por isso `lessons` vem vazio, e não há outra fonte de aulas: o EduMind não tem cadastro
 *                   manual e esconde a interface de aulas enquanto o aluno não tiver nenhuma (docs/adr/0004).
 */

const TIME_ZONE = 'America/Sao_Paulo';
const MAX_PAGES = 20;
const REQUEST_TIMEOUT_MS = 20_000;

// --- Formato mínimo do que usamos nas respostas (o resto é ignorado) ---------------------------------

interface Paged<T> {
  results?: T[];
  paging?: { nextPage?: string };
}
interface Membership {
  courseId?: string;
  isAvailable?: boolean;
  course?: {
    name?: string;
    isClosed?: boolean;
    isOrganization?: boolean;
    startDate?: string;
    endDate?: string;
    term?: { startDate?: string; endDate?: string };
  };
}
interface Column {
  id?: string;
  name?: string;
  score?: { possible?: number };
  availability?: { available?: string };
  grading?: { type?: string; due?: string };
}
interface GradeEntry {
  columnId?: string;
  status?: string;
  score?: number;
}
interface CourseUser {
  user?: { name?: { given?: string; family?: string; preferredDisplayName?: string } };
}

// --- Funções puras (testáveis sem navegador) -------------------------------------------------------------

/** "2026/2 - CIC1P0413N0178 - DESENVOLVIMENTO PARA …" → "DESENVOLVIMENTO PARA …". */
export function cleanCourseName(name: string): string {
  return cleanText(name).replace(/^\d{4}\/\d\s*-\s*[A-Za-z0-9]+\s*-\s*/, '');
}

/** Instante ISO (UTC) → data "YYYY-MM-DD" no fuso do aluno (23:59 de Brasília cai no dia certo). */
export function toLocalDate(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Situação da coluna do aluno no LEX → status do contrato. */
export function mapGradebookStatus(entry: GradeEntry | undefined): ScrapedAssignment['status'] {
  if (entry?.status === 'Graded') return 'corrigido';
  if (entry?.status === 'NeedsGrading') return 'entregue';
  return 'pendente';
}

/** Pontos da coluna → nota 0–10 (2 casas). Só vale depois de corrigida; antes disso é `null`. */
export function normalizeGrade(entry: GradeEntry | undefined, possible: number | undefined): number | null {
  if (entry?.status !== 'Graded' || typeof entry.score !== 'number') return null;
  const value = possible && possible > 0 ? (entry.score / possible) * 10 : entry.score;
  return Math.round(value * 100) / 100;
}

/** Disciplinas em andamento hoje: disponíveis, abertas, não são "organizações" e `início ≤ hoje ≤ fim`. */
export function currentMemberships(all: Membership[], now: Date): Membership[] {
  return all.filter((m) => {
    const c = m.course;
    if (!m.courseId || !c || m.isAvailable === false || c.isClosed || c.isOrganization) return false;
    const start = c.startDate ?? c.term?.startDate;
    const end = c.endDate ?? c.term?.endDate;
    return (!start || new Date(start) <= now) && (!end || new Date(end) >= now);
  });
}

/** Colunas de nota que são trabalhos: têm prazo, não são calculadas (médias) e não estão ocultas. */
export function assignmentColumns(columns: Column[]): Column[] {
  return columns.filter(
    (c) => c.id && cleanText(c.name) && c.grading?.due && c.grading.type !== 'Calculated' && c.availability?.available !== 'No',
  );
}

export function buildAssignments(columns: Column[], entries: GradeEntry[]): ScrapedAssignment[] {
  const byColumn = new Map(entries.map((e) => [e.columnId, e]));
  const out: ScrapedAssignment[] = [];
  for (const col of assignmentColumns(columns)) {
    const dueDate = toLocalDate(col.grading!.due!);
    if (!dueDate) throw new ScrapeError('layout_changed', undefined, { cause: new Error(`prazo ilegível na coluna ${col.id}`) });
    const entry = byColumn.get(col.id);
    out.push({
      externalId: col.id!,
      title: cleanText(col.name),
      description: null,
      dueDate,
      status: mapGradebookStatus(entry),
      grade: normalizeGrade(entry, col.score?.possible),
    });
  }
  return dedupeByExternalId(out);
}

export function instructorNames(users: CourseUser[]): string | null {
  const names = users.map((u) => {
    const n = u.user?.name;
    return cleanText(n?.given && n.family ? `${n.given} ${n.family}` : n?.preferredDisplayName);
  });
  return emptyToNull([...new Set(names.filter(Boolean))].join(', '));
}

// --- Adaptador ---------------------------------------------------------------------------------------------

export interface BlackboardOptions {
  /** Relógio injetável (testes). */
  now?: () => Date;
}

export function createBlackboardAdapter(baseUrl: string, opts: BlackboardOptions = {}): ApiAdapter {
  const base = baseUrl.replace(/\/+$/, '');
  const now = opts.now ?? (() => new Date());
  let meId: string | undefined;
  const memberships = new Map<string, Membership>();

  const layout = (what: string) => new ScrapeError('layout_changed', undefined, { cause: new Error(what) });

  /** GET em JSON. 401/403/redirect = sessão vencida; 5xx = plataforma fora do ar. */
  async function getJson<T>(api: ReadOnlyApi, path: string): Promise<T> {
    const res = await api.get(path.startsWith('http') ? path : `${base}${path}`, { maxRedirects: 0, timeout: REQUEST_TIMEOUT_MS });
    const status = res.status();
    if (status === 401 || status === 403 || (status >= 300 && status < 400)) {
      throw new ScrapeError(
        'invalid_credentials',
        'A sessão do LEX expirou ou não existe. Rode `npm run lex:login`, entre com senha e MFA, e sincronize de novo.',
      );
    }
    if (status >= 500) throw new ScrapeError('unreachable', `O LEX (${base}) respondeu com erro ${status}. Tente de novo mais tarde.`);
    if (!res.ok()) throw layout(`GET ${path.split('?')[0]} → ${status}`);
    try {
      return (await res.json()) as T;
    } catch (cause) {
      throw new ScrapeError('layout_changed', undefined, { cause });
    }
  }

  /** Lê todas as páginas de uma listagem (`paging.nextPage`). */
  async function getAll<T>(api: ReadOnlyApi, path: string): Promise<T[]> {
    const items: T[] = [];
    let next: string | undefined = path;
    for (let i = 0; next && i < MAX_PAGES; i++) {
      const body: Paged<T> = await getJson<Paged<T>>(api, next);
      items.push(...(body.results ?? []));
      next = body.paging?.nextPage || undefined;
    }
    return items;
  }

  return {
    source: 'portal',

    async login(api: ReadOnlyApi) {
      const me = await getJson<{ id?: string }>(api, '/learn/api/v1/users/me');
      if (!me.id) throw layout('users/me sem id');
      meId = me.id;
    },

    async listCourses(api: ReadOnlyApi): Promise<CourseRef[]> {
      const all = await getAll<Membership>(api, '/learn/api/v1/users/me/memberships?expand=course&limit=200');
      memberships.clear();
      const refs: CourseRef[] = [];
      for (const m of currentMemberships(all, now())) {
        const name = cleanCourseName(m.course?.name ?? '');
        if (!name) throw layout(`disciplina ${m.courseId} sem nome`);
        memberships.set(m.courseId!, m);
        refs.push({ externalId: m.courseId!, name, url: `${base}/ultra/courses/${m.courseId}/outline` });
      }
      return refs;
    },

    async readCourse(api: ReadOnlyApi, ref: CourseRef): Promise<ScrapedCourse> {
      if (!meId) throw layout('readCourse antes de login');
      const id = encodeURIComponent(ref.externalId);
      const columns = await getAll<Column>(api, `/learn/api/public/v1/courses/${id}/gradebook/columns?limit=100`);
      const entries = await getAll<GradeEntry>(api, `/learn/api/public/v1/courses/${id}/gradebook/users/${encodeURIComponent(meId)}?limit=100`);
      const teachers = await getAll<CourseUser>(api, `/learn/api/public/v1/courses/${id}/users?role=Instructor&expand=user&limit=20`);
      return {
        externalId: ref.externalId,
        name: ref.name,
        professor: instructorNames(teachers),
        room: null,
        lessons: [],
        assignments: buildAssignments(columns, entries),
      };
    },
  };
}
