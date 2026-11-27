import type { Page } from 'playwright-core';
import type { ScrapedAssignment, ScrapedCourse, ScrapedLesson } from '@edumind/contracts';
import { ScrapeError } from '../errors';
import { cleanText, dedupeByExternalId, emptyToNull } from '../normalize';
import {
  moodleAssignmentStatus,
  moodleGradeOutOf10,
  parseDayMonth,
  parseMoodleDate,
  parseMoodleTimeRange,
  parseTeacherLines,
} from './moodle-parse';
import type { CourseRef, Credentials, SourceAdapter } from './types';

/**
 * Adaptador do Moodle (a plataforma de ensino mais comum nas faculdades). Somente leitura.
 *
 * O que é lido, e de onde (só páginas que o próprio aluno vê):
 *  - disciplinas ........ Painel "Meus cursos" (`/my/courses.php`); se falhar, o perfil (`/user/profile.php`)
 *  - professor .......... `/course/info.php?id=` (linhas "Professor: …" / "Teacher: …")
 *  - trabalhos .......... `/mod/assign/index.php?id=` (nome, prazo, situação do envio)
 *  - notas .............. boletim do aluno `/grade/report/user/index.php?id=` (convertidas para 0–10)
 *  - aulas .............. eventos do curso com horário no calendário (`/calendar/view.php?view=upcoming&course=`)
 *
 * Limites honestos: o Moodle NÃO tem grade horária. "Aulas" são os eventos de curso/grupo que o professor
 * cria no calendário, e só aparecem os da janela "próximos eventos" do Moodle. Trabalhos sem prazo não
 * entram (o app precisa de uma data). O texto é lido em português ou inglês.
 */

interface RawTable {
  heads: { text: string; attr: string }[];
  rows: { href: string; title: string; cells: string[] }[];
}
export interface RawAssignmentRow {
  cmid: string;
  title: string;
  due: string;
  submission: string;
  grade: string;
}

const foldHead = (s: string): string =>
  cleanText(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Entre as tabelas da página, acha a de trabalhos (tem coluna de nome e de prazo) e devolve uma
 * linha por atividade. Colunas são achadas pelo cabeçalho (PT/EN) ou por `data-mdl-overview-column` (Moodle 5).
 */
export function pickAssignmentRows(tables: RawTable[]): RawAssignmentRow[] {
  for (const t of tables) {
    // Prefere o atributo estável do Moodle 5; sem ele, o primeiro cabeçalho que casa com algum padrão (em ordem de prioridade).
    const col = (res: RegExp | RegExp[], attr?: string) => {
      const byAttr = attr ? t.heads.findIndex((h) => h.attr === attr) : -1;
      if (byAttr >= 0) return byAttr;
      for (const re of Array.isArray(res) ? res : [res]) {
        const i = t.heads.findIndex((h) => re.test(foldHead(h.text)));
        if (i >= 0) return i;
      }
      return -1;
    };
    const iName = col(/^(name|nome|tarefa|assignment)/, 'name');
    const iDue = col(/(due|prazo|data de entrega|entrega|encerr|termino)/, 'duedate');
    if (iName < 0 || iDue < 0) continue;
    const iSub = col([/(submission|envio)/, /(situacao|status)/], 'submissionstatus');
    const iGrade = col(/^(grade|nota|avaliacao)/);
    const rows: RawAssignmentRow[] = [];
    for (const r of t.rows) {
      const cmid = /[?&]id=(\d+)/.exec(r.href)?.[1];
      if (!cmid) continue;
      const cell = (i: number) => (i >= 0 ? (r.cells[i] ?? '') : '');
      rows.push({
        cmid,
        title: r.title,
        due: cell(iDue),
        submission: iSub >= 0 && iSub !== iDue ? cell(iSub) : '',
        grade: cell(iGrade),
      });
    }
    if (rows.length) return rows;
  }
  return [];
}

const COURSE_ID = /[?&]id=(\d+)/;

/** Chamadas AJAX do Moodle que só consultam (`core_*_get_*`). Qualquer outra é bloqueada. */
export function isReadOnlyMoodleRpc(postData: string | null): boolean {
  if (!postData) return false;
  try {
    const calls = JSON.parse(postData) as unknown;
    if (!Array.isArray(calls) || calls.length === 0) return false;
    return calls.every((c) => {
      const name = (c as { methodname?: unknown })?.methodname;
      return typeof name === 'string' && /^[a-z_]+_get_[a-z_]+$/.test(name);
    });
  } catch {
    return false;
  }
}

export function createMoodleAdapter(baseUrl: string): SourceAdapter {
  const base = baseUrl.replace(/\/+$/, '');
  const basePath = new URL(`${base}/`).pathname.replace(/\/+$/, '');
  const url = (path: string) => `${base}${path}`;
  const ajaxPaths = [`${basePath}/lib/ajax/service.php`];

  const goto = (page: Page, path: string) => page.goto(url(path), { waitUntil: 'domcontentloaded' });
  const layoutError = (what: string, cause?: unknown) =>
    new ScrapeError('layout_changed', undefined, { cause: cause ?? new Error(what) });

  async function mainText(page: Page): Promise<string> {
    return page.locator('#region-main, [role="main"], body').first().innerText();
  }

  async function readProfessor(page: Page, courseId: string): Promise<string | null> {
    try {
      await goto(page, `/course/info.php?id=${courseId}`);
      return parseTeacherLines(await mainText(page));
    } catch {
      return null; // contatos do curso podem estar ocultos: professor fica em branco
    }
  }

  async function readAssignments(page: Page, courseId: string): Promise<ScrapedAssignment[]> {
    await goto(page, `/mod/assign/index.php?id=${courseId}`);
    // O navegador só devolve texto cru; escolher colunas e interpretar é feito aqui, em Node.
    const tables = await page.evaluate(() =>
      Array.from(document.querySelectorAll('table')).map((table) => ({
        heads: Array.from(table.querySelectorAll('thead th, tr:first-child th')).map((h) => ({
          text: h.textContent ?? '',
          attr: h.getAttribute('data-mdl-overview-column') ?? '',
        })),
        rows: Array.from(table.querySelectorAll('tbody tr')).map((tr) => ({
          href: tr.querySelector<HTMLAnchorElement>('a[href*="/mod/assign/view.php"]')?.href ?? '',
          title: tr.querySelector('a[href*="/mod/assign/view.php"]')?.textContent ?? '',
          cells: Array.from(tr.querySelectorAll('td'), (td) => td.textContent ?? ''),
        })),
      })),
    );
    const rows = pickAssignmentRows(tables);

    // Boletim: nota por atividade (pode estar oculto para o aluno; então só as notas ficam em branco).
    const grades = await readGradeReport(page, courseId);

    const items: ScrapedAssignment[] = [];
    for (const r of rows) {
      const title = emptyToNull(r.title);
      const dueDate = parseMoodleDate(r.due);
      if (!title || !dueDate) continue; // sem prazo não há o que mostrar no calendário
      const report = grades.get(r.cmid);
      const grade = report ? moodleGradeOutOf10(report) : moodleGradeOutOf10({ grade: r.grade });
      items.push({
        externalId: r.cmid,
        title,
        description: null,
        dueDate,
        status: moodleAssignmentStatus(r.submission, grade !== null),
        grade,
      });
    }
    return dedupeByExternalId(items);
  }

  async function readGradeReport(page: Page, courseId: string): Promise<Map<string, { grade: string; range: string; percentage: string }>> {
    const map = new Map<string, { grade: string; range: string; percentage: string }>();
    try {
      await goto(page, `/grade/report/user/index.php?id=${courseId}`);
      const rows = await page.evaluate(() =>
        Array.from(document.querySelectorAll('table.user-grade tr, table.generaltable tr'))
          .map((tr) => {
            const link = tr.querySelector<HTMLAnchorElement>('th a[href*="/mod/assign/view.php"], td a[href*="/mod/assign/view.php"]');
            if (!link) return null;
            return {
              cmid: /[?&]id=(\d+)/.exec(link.href)?.[1] ?? '',
              grade: tr.querySelector('td.column-grade')?.textContent ?? '',
              range: tr.querySelector('td.column-range')?.textContent ?? '',
              percentage: tr.querySelector('td.column-percentage')?.textContent ?? '',
            };
          })
          .filter((r): r is { cmid: string; grade: string; range: string; percentage: string } => !!r && !!r.cmid),
      );
      for (const r of rows) map.set(r.cmid, { grade: r.grade, range: r.range, percentage: r.percentage });
    } catch {
      /* boletim indisponível: segue sem notas */
    }
    return map;
  }

  async function readLessons(page: Page, courseId: string): Promise<ScrapedLesson[]> {
    try {
      await goto(page, `/calendar/view.php?view=upcoming&course=${courseId}`);
      const events = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-region="event-item"]')).map((el) => {
          const body = el.querySelector('.card-body') ?? el;
          const dayLink = body.querySelector<HTMLAnchorElement>('a[href*="view=day"]');
          const place = el.querySelector('i.fa-map-marker, .icon.fa-map-marker')?.closest('.row');
          return {
            id: el.getAttribute('data-event-id') ?? '',
            title: el.getAttribute('data-event-title') ?? el.querySelector('h3')?.textContent ?? '',
            type: el.getAttribute('data-event-eventtype') ?? '',
            when: (body.querySelector('.row') as HTMLElement | null)?.innerText ?? (body as HTMLElement).innerText ?? '',
            dayHref: dayLink?.href ?? '',
            place: (place as HTMLElement | null)?.innerText ?? '',
          };
        }),
      );

      const lessons: ScrapedLesson[] = [];
      for (const ev of events) {
        // Só eventos criados para o curso/grupo (aulas, encontros). Prazos de atividade viram "trabalhos".
        if (!ev.id || !['course', 'group'].includes(ev.type)) continue;
        const time = parseMoodleTimeRange(ev.when);
        const dm = parseDayMonth(ev.when);
        if (!time || !dm) continue; // dia inteiro ou sem horário: não é aula
        const ts = Number(/[?&]time=(\d+)/.exec(ev.dayHref)?.[1]);
        const year = Number.isFinite(ts) && ts > 0 ? new Date((ts + 12 * 3600) * 1000).getUTCFullYear() : new Date().getUTCFullYear();
        const date = parseMoodleDate(`${dm.day}/${dm.month}/${year}`);
        if (!date) continue;
        lessons.push({
          externalId: ev.id,
          date,
          start: time.start,
          end: time.end,
          topic: emptyToNull(ev.title),
          room: emptyToNull(cleanText(ev.place).replace(/^(location|local)\s*:?\s*/i, '')),
        });
      }
      return dedupeByExternalId(lessons);
    } catch {
      return []; // calendário indisponível: o curso continua sem aulas
    }
  }

  async function listFromDashboard(page: Page): Promise<CourseRef[]> {
    await goto(page, '/my/courses.php');
    await page
      .locator('.course-card a.coursename, [data-region="course-content"] a.coursename, [data-region="empty-message"], .course-summaryitem a')
      .first()
      .waitFor({ timeout: 20_000 });

    const found = new Map<string, string>();
    for (let guard = 0; guard < 20; guard++) {
      const items = await page
        .locator('a.coursename[href*="course/view.php"], .course-summaryitem a[href*="course/view.php"]')
        .evaluateAll((as) =>
          as.map((a) => ({
            href: (a as HTMLAnchorElement).href,
            name:
              a.querySelector('.multiline')?.getAttribute('title') ??
              a.querySelector('[aria-hidden="true"]')?.textContent ??
              a.textContent ??
              '',
          })),
        );
      for (const it of items) {
        const id = COURSE_ID.exec(it.href)?.[1];
        const name = cleanText(it.name);
        if (id && name) found.set(id, name);
      }
      const next = page.locator('[data-region="paging-bar"] [data-control="next"], li.page-item [data-control="next"]').first();
      const hasNext = (await next.count()) > 0 && !(await next.evaluate((n) => n.closest('li')?.classList.contains('disabled') ?? false));
      if (!hasNext) break;
      await next.click();
      await page.waitForTimeout(600);
    }
    return [...found].map(([id, name]) => ({ externalId: id, name, url: url(`/course/view.php?id=${id}`) }));
  }

  async function listFromProfile(page: Page): Promise<CourseRef[]> {
    await goto(page, '/user/profile.php');
    const items = await page
      .locator('a[href*="/user/view.php"][href*="course="]')
      .evaluateAll((as) => as.map((a) => ({ href: (a as HTMLAnchorElement).href, name: a.textContent ?? '' })));
    const found = new Map<string, string>();
    for (const it of items) {
      const id = /[?&]course=(\d+)/.exec(it.href)?.[1];
      const name = cleanText(it.name);
      if (id && name) found.set(id, name);
    }
    return [...found].map(([id, name]) => ({ externalId: id, name, url: url(`/course/view.php?id=${id}`) }));
  }

  return {
    source: 'portal',
    // O POST do login e as chamadas AJAX de consulta (filtradas por `allowRequest`).
    writePaths: [`${basePath}/login/index.php`],
    allowRequest(reqUrl, method, postData) {
      return method === 'POST' && ajaxPaths.includes(reqUrl.pathname) && isReadOnlyMoodleRpc(postData);
    },

    async login(page: Page, { username, password }: Credentials) {
      await goto(page, '/login/index.php');
      if (new URL(page.url()).origin !== new URL(base).origin) {
        throw new ScrapeError(
          'unknown',
          'Esta faculdade usa login externo (SSO). O scraper ainda não faz login assistido: veja docs/recon/README.md.',
        );
      }
      const userField = page.locator('input#username, input[name="username"]').first();
      if ((await userField.count()) === 0) {
        throw new ScrapeError(
          'unknown',
          'A página de login não tem usuário/senha do Moodle (SSO ou captcha). Veja docs/recon/README.md.',
        );
      }
      if ((await page.locator('iframe[src*="recaptcha"], .g-recaptcha, .h-captcha').count()) > 0) {
        throw new ScrapeError('unknown', 'O login da faculdade tem captcha; o scraper não o contorna.');
      }
      await userField.fill(username);
      await page.locator('input#password, input[name="password"]').first().fill(password);
      await page.locator('#loginbtn, button[type="submit"], input[type="submit"]').first().click();

      // Resolve nos dois desfechos: saiu da tela de login (sucesso) ou apareceu o erro.
      await page.waitForFunction(
        () =>
          !/\/login\/index\.php$/.test(location.pathname) ||
          !!document.querySelector('#loginerrormessage, .loginerrors, .alert-danger'),
        undefined,
        { timeout: 20_000 },
      );
      if (/\/login\/index\.php$/.test(new URL(page.url()).pathname)) throw new ScrapeError('invalid_credentials');
      if (/\/(user\/policy|login\/change_password|login\/forgot_password)\.php/.test(page.url())) {
        throw new ScrapeError(
          'unknown',
          'O Moodle pede uma ação no site (aceitar os termos ou trocar a senha). Faça isso no navegador e tente de novo.',
        );
      }
    },

    async listCourses(page: Page): Promise<CourseRef[]> {
      let refs: CourseRef[] = [];
      try {
        refs = await listFromDashboard(page);
      } catch {
        refs = await listFromProfile(page);
      }
      if (refs.length === 0 && (await page.locator('[data-region="empty-message"]').count()) === 0) {
        refs = await listFromProfile(page);
      }
      return refs;
    },

    async readCourse(page: Page, ref: CourseRef): Promise<ScrapedCourse> {
      const id = COURSE_ID.exec(ref.url)?.[1] ?? ref.externalId;
      if (!/^\d+$/.test(id)) throw layoutError(`id de curso inválido: ${id}`);
      const professor = await readProfessor(page, id);
      const assignments = await readAssignments(page, id);
      const lessons = await readLessons(page, id);
      return { externalId: ref.externalId, name: ref.name, professor, room: null, lessons, assignments };
    },

    async logout(page: Page) {
      const href = await page.locator('a[href*="/login/logout.php"]').first().getAttribute('href', { timeout: 2000 }).catch(() => null);
      if (href) await page.goto(new URL(href, `${base}/`).toString(), { waitUntil: 'domcontentloaded' });
    },
  };
}
