import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scrapeResultSchema } from '@edumind/contracts';
import { ScrapeError } from '../errors';
import { browserAvailable, scrape } from '../scrape';
import { isReadOnlyMoodleRpc, pickAssignmentRows } from './moodle';

/**
 * Moodle de mentira em português (estrutura copiada de um Moodle real: classes, atributos e colunas),
 * para provar o adaptador de ponta a ponta sem depender de rede: login, cursos, professor, trabalhos
 * (prazo/situação/nota) e aulas do calendário. Também registra os POSTs para provar a trava de leitura.
 */
const USER = 'aluno1';
const PASS = 'senha-secreta';
const page = (body: string) => `<!doctype html><html lang="pt-br"><body><div id="region-main">${body}</div></body></html>`;

const COURSES = [
  { id: 11, name: 'Cálculo II' },
  { id: 12, name: 'Banco de Dados' },
];

function html(path: string, query: URLSearchParams): string | null {
  switch (path) {
    case '/my/courses.php':
      return page(
        COURSES.map(
          (c) => `<div class="card course-card" data-region="course-content" data-course-id="${c.id}">
            <a href="/course/view.php?id=${c.id}" class="aalink coursename"><span class="multiline" title="${c.name}">
            <span class="visually-hidden">${c.name}</span><span aria-hidden="true">${c.name}</span></span></a></div>`,
        ).join(''),
      );
    case '/course/info.php':
      return page(
        query.get('id') === '11'
          ? '<h2>Cálculo II</h2><ul class="teachers"><li>Professor(a): Maria Souza</li></ul><div>Professor(a): Maria Souza</div>'
          : '<h2>Banco de Dados</h2><div>Sem contatos</div>',
      );
    case '/mod/assign/index.php':
      return page(
        query.get('id') === '11'
          ? `<table class="generaltable"><thead><tr><th>Tópico</th><th>Nome</th><th>Data de entrega</th><th>Situação do envio</th><th>Nota</th></tr></thead><tbody>
              <tr><td>Semana 1</td><td><a href="/mod/assign/view.php?id=901">Lista 1</a></td><td>terça-feira, 3 de novembro de 2026, 23:59</td><td>Enviado para avaliação</td><td></td></tr>
              <tr><td>Semana 2</td><td><a href="/mod/assign/view.php?id=902">Lista 2</a></td><td>sexta-feira, 20 de novembro de 2026, 23:59</td><td>Nenhum envio</td><td></td></tr>
              <tr><td>Semana 3</td><td><a href="/mod/assign/view.php?id=903">Prova prática</a></td><td>segunda-feira, 5 de outubro de 2026, 18:00</td><td>Avaliado</td><td>17,00</td></tr>
              <tr><td>Extra</td><td><a href="/mod/assign/view.php?id=904">Projeto sem prazo</a></td><td>-</td><td>Nenhum envio</td><td></td></tr>
             </tbody></table>`
          : '<p>Não há tarefas neste curso.</p>',
      );
    case '/grade/report/user/index.php':
      return page(
        query.get('id') === '11'
          ? `<table class="table generaltable user-grade"><tbody>
              <tr><th class="column-itemname"><a href="/mod/assign/view.php?id=903">Prova prática</a></th>
                  <td class="column-grade">17,00</td><td class="column-range">0–20</td><td class="column-percentage">85,00 %</td></tr>
              <tr><th class="column-itemname"><a href="/mod/assign/view.php?id=901">Lista 1</a></th>
                  <td class="column-grade">-</td><td class="column-range">0–10</td><td class="column-percentage">-</td></tr>
             </tbody></table>`
          : '<p>Sem notas</p>',
      );
    case '/calendar/view.php':
      return page(
        query.get('course') === '11'
          ? `<div class="eventlist">
              <div class="event card" data-region="event-item" data-event-id="7001" data-event-title="Aula: Integrais duplas" data-event-eventtype="course">
                <div class="card-header"><h3 class="name">Aula: Integrais duplas</h3></div>
                <div class="card-body"><div class="row"><div class="col-11"><a href="/calendar/view.php?view=day&amp;time=1793718000">terça-feira, 3 de novembro</a>, 19:00 » 20:30</div></div>
                  <div class="row"><i class="icon fa fa-map-marker"></i><div class="col-11">Sala B-204</div></div></div></div>
              <div class="event card" data-region="event-item" data-event-id="7002" data-event-title="Lista 2 vence" data-event-eventtype="due">
                <div class="card-body"><div class="row"><a href="/calendar/view.php?view=day&amp;time=1795100000">sexta-feira, 20 de novembro</a>, 23:59</div></div></div>
              <div class="event card" data-region="event-item" data-event-id="7003" data-event-title="Lembrete meu" data-event-eventtype="user">
                <div class="card-body"><div class="row"><a href="/calendar/view.php?view=day&amp;time=1793718000">terça-feira, 3 de novembro</a>, 08:00 » 09:00</div></div></div>
             </div>`
          : '<p>Não há eventos próximos</p>',
      );
    default:
      return null;
  }
}

const chromiumOk = await browserAvailable();

describe.skipIf(!chromiumOk)('scrape() com o adaptador Moodle (Moodle falso em pt-BR)', () => {
  let server: Server;
  let baseUrl: string;
  const posts: string[] = [];
  let loggedIn = false;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://x');
      if (req.method !== 'GET' && req.method !== 'HEAD') posts.push(`${req.method} ${url.pathname}`);

      if (url.pathname === '/login/index.php' && req.method === 'POST') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          const f = new URLSearchParams(body);
          if (f.get('username') === USER && f.get('password') === PASS) {
            loggedIn = true;
            res.writeHead(303, { Location: '/my/' }).end();
          } else {
            res.writeHead(200, { 'content-type': 'text/html' }).end(
              '<html><body><form id="login"><div class="loginerrors"><div class="alert alert-danger" id="loginerrormessage">Nome de usuário ou senha inválidos</div></div>' +
                '<input id="username" name="username"><input id="password" name="password" type="password"><button id="loginbtn" type="submit">Acessar</button></form></body></html>',
            );
          }
        });
        return;
      }
      if (url.pathname === '/login/index.php') {
        res.writeHead(200, { 'content-type': 'text/html' }).end(
          '<html><body><form id="login" method="post" action="/login/index.php"><input type="hidden" name="logintoken" value="abc">' +
            '<input id="username" name="username"><input id="password" name="password" type="password"><button id="loginbtn" type="submit">Acessar</button></form></body></html>',
        );
        return;
      }
      if (url.pathname === '/my/') {
        res.writeHead(200, { 'content-type': 'text/html' }).end(page('<h1>Painel</h1>'));
        return;
      }
      if (!loggedIn) {
        res.writeHead(303, { Location: '/login/index.php' }).end();
        return;
      }
      const body = html(url.pathname, url.searchParams);
      if (body === null) res.writeHead(404).end('nope');
      else res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const opts = (password = PASS) => ({
    source: 'portal' as const,
    platform: 'moodle' as const,
    baseUrl,
    username: USER,
    password,
    delayMs: 0,
    timeoutMs: 20_000,
  });

  it('lê cursos, professor, trabalhos (prazo, situação, nota 0–10) e aulas', async () => {
    loggedIn = false;
    posts.length = 0;
    const result = await scrape(opts());
    expect(scrapeResultSchema.safeParse(result).success).toBe(true);
    expect(result.source).toBe('portal');
    expect(result.courses.map((c) => c.name)).toEqual(['Cálculo II', 'Banco de Dados']);

    const calc = result.courses[0]!;
    expect(calc.externalId).toBe('11');
    expect(calc.professor).toBe('Maria Souza');
    expect(calc.assignments).toEqual([
      { externalId: '901', title: 'Lista 1', description: null, dueDate: '2026-11-03', status: 'entregue', grade: null },
      { externalId: '902', title: 'Lista 2', description: null, dueDate: '2026-11-20', status: 'pendente', grade: null },
      { externalId: '903', title: 'Prova prática', description: null, dueDate: '2026-10-05', status: 'corrigido', grade: 8.5 },
    ]); // "Projeto sem prazo" não entra: o app precisa de uma data
    expect(calc.lessons).toEqual([
      { externalId: '7001', date: '2026-11-03', start: '19:00', end: '20:30', topic: 'Aula: Integrais duplas', room: 'Sala B-204' },
    ]); // prazo ("due") e lembrete pessoal ("user") não são aulas

    const bd = result.courses[1]!;
    expect(bd.professor).toBeNull();
    expect(bd.assignments).toEqual([]);
    expect(bd.lessons).toEqual([]);
  });

  it('é somente leitura: o único POST é o do login', async () => {
    loggedIn = false;
    posts.length = 0;
    await scrape(opts());
    expect(posts).toEqual(['POST /login/index.php']);
  });

  it('senha errada → invalid_credentials', async () => {
    loggedIn = false;
    await expect(scrape(opts('errada'))).rejects.toMatchObject({ code: 'invalid_credentials' });
    await expect(scrape(opts('errada'))).rejects.toBeInstanceOf(ScrapeError);
  });

  it('endereço fora do ar → unreachable', async () => {
    await expect(scrape({ ...opts(), baseUrl: 'http://127.0.0.1:9' })).rejects.toMatchObject({ code: 'unreachable' });
  });
});

describe('isReadOnlyMoodleRpc', () => {
  const rpc = (...names: string[]) => JSON.stringify(names.map((methodname, index) => ({ index, methodname, args: {} })));
  it('aceita só consultas', () => {
    expect(isReadOnlyMoodleRpc(rpc('core_course_get_enrolled_courses_by_timeline_classification'))).toBe(true);
    expect(isReadOnlyMoodleRpc(rpc('core_calendar_get_action_events_by_timesort', 'core_user_get_users'))).toBe(true);
  });
  it('recusa escritas, mistura, lixo e vazio', () => {
    expect(isReadOnlyMoodleRpc(rpc('core_course_set_favourite_courses'))).toBe(false);
    expect(isReadOnlyMoodleRpc(rpc('core_course_get_x', 'core_user_update_user_preferences'))).toBe(false);
    expect(isReadOnlyMoodleRpc('não é json')).toBe(false);
    expect(isReadOnlyMoodleRpc('[]')).toBe(false);
    expect(isReadOnlyMoodleRpc(null)).toBe(false);
    expect(isReadOnlyMoodleRpc('{"methodname":"core_course_get_x"}')).toBe(false);
  });
});

describe('pickAssignmentRows', () => {
  it('escolhe a tabela de trabalhos entre várias e ignora linhas sem link', () => {
    const rows = pickAssignmentRows([
      { heads: [{ text: 'Semana', attr: '' }], rows: [] },
      {
        heads: [
          { text: 'Name', attr: 'name' },
          { text: 'Due date', attr: 'duedate' },
          { text: 'Status', attr: 'completion' },
          { text: 'Submission status', attr: 'submissionstatus' },
        ],
        rows: [
          { href: 'http://x/mod/assign/view.php?id=5', title: 'T', cells: ['T', '1 Nov 2026', 'To do', 'Submitted for grading'] },
          { href: '', title: '', cells: ['seção', '', '', ''] },
        ],
      },
    ]);
    expect(rows).toEqual([{ cmid: '5', title: 'T', due: '1 Nov 2026', submission: 'Submitted for grading', grade: '' }]);
  });
});
