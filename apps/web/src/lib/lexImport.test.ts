import { bookmarkletHref, captureLexReading, clearLexReading, LEX_IMPORT_PATH, pendingLexReading } from './lexImport';

const READING = {
  source: 'portal',
  fetchedAt: '2026-12-03T22:00:00.000Z',
  courses: [{ externalId: '_1', name: 'DISPOSITIVOS', professor: null, room: null, lessons: [], assignments: [] }],
};
const hashOf = (data: unknown) => `#dados=${encodeURIComponent(JSON.stringify(data))}`;

describe('favorito do LEX (lado do EduMind)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    history.replaceState(null, '', '/');
  });

  it('o favorito é um link javascript: com o código empacotado e o endereço deste EduMind', () => {
    const href = bookmarkletHref('https://edumind.exemplo.com');
    expect(href.startsWith('javascript:')).toBe(true);
    const code = decodeURIComponent(href.slice('javascript:'.length));
    expect(code).toContain('("https://edumind.exemplo.com")');
    expect(code).toContain('/learn/api/v1/users/me');
    expect(code).toContain('importar-lex#dados=');
    expect(code).not.toContain('__EDUMIND_ORIGIN__');
    expect(() => new Function(code)).not.toThrow(); // JavaScript válido (só compila, não roda)
    expect(href.length).toBeLessThan(40_000);
  });

  it('guarda a leitura que veio no fragmento e tira os dados do endereço', () => {
    history.replaceState(null, '', `${LEX_IMPORT_PATH}${hashOf(READING)}`);
    captureLexReading();
    expect(window.location.pathname).toBe(LEX_IMPORT_PATH);
    expect(window.location.hash).toBe('');
    expect(pendingLexReading()).toEqual({ ok: true, reading: READING });
    clearLexReading();
    expect(pendingLexReading()).toBeNull();
  });

  it('ignora fragmentos de outras telas e acusa leitura fora do formato', () => {
    history.replaceState(null, '', `/aulas${hashOf(READING)}`);
    captureLexReading();
    expect(pendingLexReading()).toBeNull();
    history.replaceState(null, '', `${LEX_IMPORT_PATH}${hashOf({ courses: 'x' })}`);
    captureLexReading();
    expect(pendingLexReading()).toMatchObject({ ok: false, error: expect.stringMatching(/incompletos/) });
    history.replaceState(null, '', `${LEX_IMPORT_PATH}#dados=%7Bquebrado`);
    captureLexReading();
    expect(pendingLexReading()).toMatchObject({ ok: false });
  });
});
