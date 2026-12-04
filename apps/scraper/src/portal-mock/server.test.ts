import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyDemoChanges, buildFixtures } from './fixtures';
import { createPortalServer, dayInZone } from './server';

const TODAY = '2026-10-23';

describe('applyDemoChanges (puro)', () => {
  const before = buildFixtures(TODAY);
  const after = applyDemoChanges(before, TODAY);
  const get = (cs: typeof before, id: string) => cs.find((c) => c.id === id)!;

  it('não altera o argumento', () => {
    expect(before).toEqual(buildFixtures(TODAY));
  });

  it('gera exatamente as 5 mudanças documentadas', () => {
    expect(get(after, 'ddm').assignments[1]!.dueDate).toBe('2026-10-30'); // prazo +7
    expect(get(after, 'ddm').assignments).toHaveLength(get(before, 'ddm').assignments.length + 1);
    expect(get(after, 'ddm').assignments.at(-1)).toMatchObject({ id: 'ddm-t4', dueDate: '2026-11-20', status: 'Pendente' });
    expect(get(after, 'es').assignments.find((a) => a.grade === 8.5)).toMatchObject({ status: 'Corrigido' });
    const iaBefore = get(before, 'ia').lessons[2]!;
    expect(get(after, 'ia').lessons[2]).toMatchObject({ date: addOne(iaBefore.date), start: '18:00', end: '19:30' });
    expect(get(after, 'bd').lessons[3]!.room).toBe('Laboratório 3 · Prédio 03');
    expect(get(before, 'bd').lessons[3]!.room).not.toBe('Laboratório 3 · Prédio 03');
  });

  it('o resto fica idêntico', () => {
    for (const id of ['redes']) expect(get(after, id)).toEqual(get(before, id));
  });
});

const addOne = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** Sobe o portal numa porta livre e já entra com o usuário de teste. */
async function startPortal(today: () => string) {
  const server = createPortalServer({ user: 'a@b.local', password: 'segredo', today });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const res = await fetch(`${base}/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ email: 'a@b.local', senha: 'segredo' }),
  });
  const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
  return {
    base,
    page: async (path: string) => (await fetch(`${base}${path}`, { headers: { cookie } })).text(),
    post: (path: string) => fetch(`${base}${path}`, { method: 'POST' }),
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

describe('portal mock — gatilho de demonstração (HTTP)', () => {
  let portal: Awaited<ReturnType<typeof startPortal>>;
  beforeAll(async () => {
    portal = await startPortal(() => TODAY);
  });
  afterAll(() => portal.close());

  it('muda o que o portal mostra e volta ao normal com o reset', async () => {
    const { page, post } = portal;
    const original = await page('/disciplinas/es');
    expect(original).toContain('Enviado');
    expect(original).not.toContain('8,5');

    expect((await post('/__demo/mudancas')).status).toBe(204);
    const changed = await page('/disciplinas/es');
    expect(changed).toContain('8,5');
    expect(await page('/disciplinas/ddm')).toContain('Apresentação e demonstração final');

    expect((await post('/__demo/reset')).status).toBe(204);
    expect(await page('/disciplinas/es')).toBe(original);
  });

  it('o gatilho só responde a POST (GET cai no 404 comum)', async () => {
    expect((await fetch(`${portal.base}/__demo/mudancas`)).status).toBe(404);
  });
});

describe('portal mock — virada do dia', () => {
  // "Modelo de dados e fluxograma de acesso" vence hoje; com as mudanças, hoje + 7.
  const due = (html: string) => /id="trabalho-ddm-t2">(?:.*?<td>){2}(\d\d\/\d\d\/\d{4})/.exec(html)?.[1];
  let day = '2026-12-03';
  let portal: Awaited<ReturnType<typeof startPortal>>;
  beforeEach(async () => {
    day = '2026-12-03';
    portal = await startPortal(() => day);
  });
  afterEach(() => portal.close());

  it('sem gatilho, o portal acompanha o calendário', async () => {
    expect(due(await portal.page('/disciplinas/ddm'))).toBe('03/12/2026');
    day = '2026-12-04';
    expect(due(await portal.page('/disciplinas/ddm'))).toBe('04/12/2026');
  });

  it('reset → (vira o dia) → mudancas: as mudanças saem sobre o dia do reset, não sobre o novo', async () => {
    await portal.post('/__demo/reset');
    expect(due(await portal.page('/disciplinas/ddm'))).toBe('03/12/2026');
    day = '2026-12-04';
    expect(due(await portal.page('/disciplinas/ddm'))).toBe('03/12/2026'); // a sincronização do reset já não muda
    await portal.post('/__demo/mudancas');
    const html = await portal.page('/disciplinas/ddm');
    expect(due(html)).toBe('10/12/2026'); // 03/12 + 7, e não 04/12 + 7
    expect(html).toContain('31/12/2026 23:59'); // trabalho novo: 03/12 + 28
  });

  it('mudancas sem reset congela o dia que o portal estava mostrando (fluxo do README)', async () => {
    await portal.page('/disciplinas/ddm'); // 1ª sincronização, no dia 03
    day = '2026-12-04';
    await portal.post('/__demo/mudancas');
    expect(due(await portal.page('/disciplinas/ddm'))).toBe('10/12/2026');
  });

  it('o próximo reset descongela: volta ao dia de hoje', async () => {
    await portal.post('/__demo/reset');
    day = '2026-12-05';
    await portal.post('/__demo/reset');
    expect(due(await portal.page('/disciplinas/ddm'))).toBe('05/12/2026');
  });
});

describe('dayInZone', () => {
  it('usa o dia de Brasília, não o do computador (UTC)', () => {
    expect(dayInZone(new Date('2026-12-04T01:37:00Z'))).toBe('2026-12-03'); // 22:37 em Brasília
    expect(dayInZone(new Date('2026-12-04T02:59:59Z'))).toBe('2026-12-03');
    expect(dayInZone(new Date('2026-12-04T03:00:00Z'))).toBe('2026-12-04'); // meia-noite em Brasília
  });
});
