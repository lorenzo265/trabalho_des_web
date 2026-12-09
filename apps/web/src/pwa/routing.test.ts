import { OFFLINE_DATA_CACHE } from '../lib/pwa';
import { DATA_CACHE, shouldStoreData, strategyFor } from './routing';

const ORIGIN = 'https://edumind.exemplo.com.br';
const get = (path: string, mode = 'cors') => strategyFor('GET', new URL(path, ORIGIN), ORIGIN, mode);

describe('strategyFor (service worker)', () => {
  it('abrir uma tela é rede primeiro, com o index.html guardado como reserva', () => {
    expect(get('/', 'navigate')).toBe('page');
    expect(get('/disciplinas/3', 'navigate')).toBe('page');
  });

  it('arquivos do app (JS/CSS com hash, ícones, manifesto) vêm do cache', () => {
    expect(get('/assets/index-abc123.js')).toBe('static');
    expect(get('/icons/icon-192.png')).toBe('static');
    expect(get('/manifest.webmanifest')).toBe('static');
  });

  it('o próprio sw.js sempre vai para a rede (é como o navegador acha a versão nova)', () => {
    expect(get('/sw.js')).toBe('network');
  });

  it('GET da API da conta fica guardado para uso sem conexão', () => {
    for (const p of ['/api/me', '/api/subjects', '/api/subjects/3/grades', '/api/lessons?from=2026-12-01', '/api/chats/2/messages', '/api/config']) {
      expect(get(p)).toBe('data');
    }
  });

  it('nunca guarda admin, sessão do LEX, estado da sincronização, saúde nem arquivos baixados', () => {
    for (const p of ['/api/admin/users', '/api/admin/access-logs.csv', '/api/lex/session', '/api/sync', '/api/health', '/api/calendar.ics', '/api/me/export']) {
      expect(get(p)).toBe('network');
    }
  });

  it('não intercepta o login com Google (navegação que vai ao Google e volta)', () => {
    for (const p of ['/api/auth/google', '/api/auth/google?next=%2Fcalendario', '/api/auth/google/callback?code=x&state=y']) {
      expect(strategyFor('GET', new URL(p, ORIGIN), ORIGIN, 'navigate')).toBe('network');
    }
  });

  it('não mexe em escrita nem em outros sites', () => {
    expect(strategyFor('POST', new URL('/api/auth/login', ORIGIN), ORIGIN, 'cors')).toBe('network');
    expect(strategyFor('DELETE', new URL('/api/subjects/1', ORIGIN), ORIGIN, 'cors')).toBe('network');
    expect(strategyFor('GET', new URL('https://fonts.example.com/a.css'), ORIGIN, 'no-cors')).toBe('network');
  });
});

describe('shouldStoreData', () => {
  it('só guarda respostas 200 em JSON', () => {
    expect(shouldStoreData(200, 'application/json; charset=utf-8')).toBe(true);
    expect(shouldStoreData(304, 'application/json')).toBe(false);
    expect(shouldStoreData(401, 'application/json')).toBe(false);
    expect(shouldStoreData(200, 'text/event-stream')).toBe(false);
    expect(shouldStoreData(200, null)).toBe(false);
  });
});

it('o app e o service worker usam o mesmo nome para o cache de dados', () => {
  expect(OFFLINE_DATA_CACHE).toBe(DATA_CACHE);
});
