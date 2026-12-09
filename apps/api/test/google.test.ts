import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { MINUTE } from '../src/clock';
import { configProblems, loadConfig } from '../src/config';
import {
  GoogleError,
  createGoogleClient,
  newPkce,
  profileFromIdToken,
  type GoogleClient,
  type GoogleProfile,
} from '../src/modules/auth/google';
import { safeNext } from '../src/modules/auth/google-routes';
import { adminAgent, device, makeApp, signup, T0, UA, type TestApp } from './helpers';

const CLIENT = { googleClientId: 'cliente-123.apps.googleusercontent.com', googleClientSecret: 'segredo' };
const NOW = Date.parse(T0);

/** id_token no formato do Google (a assinatura não é conferida: ele chega direto do endpoint de token). */
function idToken(claims: Record<string, unknown>): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'RS256', kid: 'k1' })}.${b64(claims)}.assinatura`;
}
const goodClaims = (over: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com',
  aud: CLIENT.googleClientId,
  sub: '1122334455',
  email: 'Ana.Google@Gmail.com',
  email_verified: true,
  name: 'Ana Google',
  iat: NOW / 1000 - 10,
  exp: NOW / 1000 + 3600,
  ...over,
});

describe('cliente OAuth do Google', () => {
  const client = (fetchImpl: typeof fetch) =>
    createGoogleClient({
      clientId: CLIENT.googleClientId,
      clientSecret: CLIENT.googleClientSecret,
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      fetch: fetchImpl,
      now: () => NOW,
    });

  it('PKCE: o desafio é o sha256 (base64url) do verificador', () => {
    const { verifier, challenge } = newPkce();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(newPkce().verifier).not.toBe(verifier);
  });

  it('monta a URL de autorização com código, escopos, state e PKCE S256', () => {
    const url = new URL(client(fetch).authorizeUrl({ redirectUri: 'https://app.test/api/auth/google/callback', state: 'st', codeChallenge: 'ch' }));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: CLIENT.googleClientId,
      redirect_uri: 'https://app.test/api/auth/google/callback',
      response_type: 'code',
      scope: 'openid email profile',
      state: 'st',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
  });

  it('troca o código (com verificador e segredo) e devolve o perfil', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ access_token: 'x', id_token: idToken(goodClaims()) }), { status: 200 }));
    const profile = await client(fetchImpl as unknown as typeof fetch).exchange({ code: 'c0d3', codeVerifier: 'ver', redirectUri: 'https://app.test/cb' });
    expect(profile).toEqual({ sub: '1122334455', email: 'ana.google@gmail.com', name: 'Ana Google' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(init.method).toBe('POST');
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({
      grant_type: 'authorization_code',
      code: 'c0d3',
      code_verifier: 'ver',
      redirect_uri: 'https://app.test/cb',
      client_id: CLIENT.googleClientId,
      client_secret: 'segredo',
    });
  });

  it('código recusado ou Google fora do ar = google_falhou', async () => {
    const refused = client((async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })) as unknown as typeof fetch);
    await expect(refused.exchange({ code: 'x', codeVerifier: 'v', redirectUri: 'r' })).rejects.toMatchObject({ reason: 'google_falhou', message: expect.stringMatching(/400 invalid_grant/) });
    const down = client((async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch);
    await expect(down.exchange({ code: 'x', codeVerifier: 'v', redirectUri: 'r' })).rejects.toBeInstanceOf(GoogleError);
  });

  it('confere emissor, audiência, validade e e-mail verificado do id_token', () => {
    const read = (over: Record<string, unknown>) => () => profileFromIdToken(idToken(goodClaims(over)), CLIENT.googleClientId, NOW);
    expect(read({})()).toMatchObject({ sub: '1122334455' });
    expect(read({ iss: 'accounts.google.com' })()).toMatchObject({ sub: '1122334455' });
    expect(read({ iss: 'https://outro.emissor' })).toThrow(/emissor/);
    expect(read({ aud: 'outro-cliente' })).toThrow(/cliente/);
    expect(read({ exp: NOW / 1000 - 120 })).toThrow(/vencido/);
    expect(read({ sub: '' })).toThrow(/sub/);
    expect(read({ email_verified: false })).toThrow(expect.objectContaining({ reason: 'google_email' }));
    expect(read({ email: undefined })).toThrow(expect.objectContaining({ reason: 'google_email' }));
    expect(() => profileFromIdToken('nao.e.jwt', CLIENT.googleClientId, NOW)).toThrow(/ilegível/);
    expect(() => profileFromIdToken('so-uma-parte', CLIENT.googleClientId, NOW)).toThrow(/ilegível/);
  });
});

describe('configuração do Google', () => {
  it('fica desligado por padrão e liga com id e segredo juntos', () => {
    expect(configProblems(loadConfig({}))).toEqual([]);
    expect(configProblems(loadConfig({ GOOGLE_CLIENT_ID: 'a' })).join()).toMatch(/GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET/);
    expect(configProblems(loadConfig({ GOOGLE_CLIENT_SECRET: 'b' })).join()).toMatch(/vão juntos/);
    expect(configProblems(loadConfig({ GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' }))).toEqual([]);
  });

  it('PUBLIC_URL sem caminho; endpoints do Google só em https (http só em localhost)', () => {
    expect(loadConfig({ PUBLIC_URL: 'https://edumind.exemplo.com/' }).publicUrl).toBe('https://edumind.exemplo.com');
    expect(configProblems(loadConfig({ PUBLIC_URL: 'https://edumind.exemplo.com' }))).toEqual([]);
    expect(configProblems(loadConfig({ PUBLIC_URL: 'https://edumind.exemplo.com/app' })).join()).toMatch(/PUBLIC_URL/);
    expect(configProblems(loadConfig({ PUBLIC_URL: 'edumind.exemplo.com' })).join()).toMatch(/PUBLIC_URL/);
    expect(configProblems(loadConfig({ GOOGLE_TOKEN_URL: 'http://localhost:4020/token' }))).toEqual([]);
    expect(configProblems(loadConfig({ GOOGLE_TOKEN_URL: 'http://google.falso.com/token' })).join()).toMatch(/GOOGLE_TOKEN_URL/);
  });

  it('volta só para caminhos do próprio app', () => {
    expect(safeNext('/calendario')).toBe('/calendario');
    expect(safeNext('/disciplinas/3?aba=notas')).toBe('/disciplinas/3?aba=notas');
    for (const bad of [undefined, '', 'https://mal.com', '//mal.com', '/\\mal.com', '/api/me', '/login', '/cadastro', '/a b', 'x'.repeat(10), `/${'a'.repeat(300)}`]) {
      expect(safeNext(bad)).toBe('/');
    }
  });
});

/** Google falso: cada `code` devolve um perfil (ou erro). */
function fakeGoogle() {
  const profiles = new Map<string, GoogleProfile | GoogleError>();
  const calls = { authorize: [] as { redirectUri: string; state: string; codeChallenge: string }[], exchange: [] as { code: string; codeVerifier: string; redirectUri: string }[] };
  const client: GoogleClient = {
    authorizeUrl(p) {
      calls.authorize.push(p);
      return `https://google.test/auth?state=${encodeURIComponent(p.state)}`;
    },
    async exchange(p) {
      calls.exchange.push(p);
      const r = profiles.get(p.code);
      if (!r) throw new GoogleError('google_falhou', 'código desconhecido');
      if (r instanceof GoogleError) throw r;
      return r;
    },
  };
  return { client, profiles, calls };
}

const ANA: GoogleProfile = { sub: 'g-ana', email: 'ana@gmail.com', name: 'Ana Google' };

describe('login com Google', () => {
  let t: TestApp;
  let g: ReturnType<typeof fakeGoogle>;
  beforeEach(() => {
    g = fakeGoogle();
    g.profiles.set('codigo-ana', ANA);
    t = makeApp({ config: CLIENT, google: g.client });
  });

  /** Começa o login no "navegador" `agent` e devolve o `state` que foi ao Google. */
  async function start(agent: ReturnType<typeof device>, query = '') {
    const res = await agent.get(`/api/auth/google${query}`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^https:\/\/google\.test\/auth\?state=/);
    return new URL(res.headers.location!).searchParams.get('state')!;
  }
  const callback = (agent: ReturnType<typeof device>, q: Record<string, string>) =>
    agent.get(`/api/auth/google/callback?${new URLSearchParams(q)}`);
  const logs = () => t.db.prepare('select * from access_logs order by id').all() as any[];
  const confirmSignup = (agent: ReturnType<typeof device>, body: object = { acceptPrivacy: true }) =>
    agent.post('/api/auth/google/cadastro').send(body);
  /** Conta nova pelo Google: começa, volta do Google e aceita o aviso de privacidade. Devolve a resposta da criação. */
  async function newAccount(agent: ReturnType<typeof device>, code: string, query = '') {
    const back = await callback(agent, { code, state: await start(agent, query) });
    expect(back.headers.location).toBe('/cadastro/google');
    return confirmSignup(agent);
  }

  it('desligado sem as credenciais: config diz false e o botão volta ao login com aviso', async () => {
    const off = makeApp();
    expect((await request(off.app).get('/api/config')).body.googleEnabled).toBe(false);
    const res = await request(off.app).get('/api/auth/google');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login?erro=google_indisponivel');
    expect((await request(t.app).get('/api/config')).body.googleEnabled).toBe(true);
  });

  it('começa o login: state + PKCE no servidor, cookie Lax só para o retorno do Google', async () => {
    const res = await device(t.app).get('/api/auth/google');
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/^edumind_google=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\/api\/auth\/google/);
    expect(cookie).toMatch(/Max-Age=600/);
    const [a] = g.calls.authorize;
    expect(a!.redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/api\/auth\/google\/callback$/);
    expect(a!.state).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(cookie).toContain(a!.state);
    expect(cookie).not.toContain(a!.codeChallenge);
  });

  it('PUBLIC_URL define o endereço de retorno (atrás de proxy)', async () => {
    const s = makeApp({ config: { ...CLIENT, publicUrl: 'https://edumind.exemplo.com' }, google: g.client });
    await device(s.app).get('/api/auth/google');
    expect(g.calls.authorize[0]!.redirectUri).toBe('https://edumind.exemplo.com/api/auth/google/callback');
  });

  it('primeiro acesso mostra o aviso de privacidade antes de criar: só depois do aceite nasce a conta sem senha, com sessão e método google', async () => {
    const agent = device(t.app, UA.chromeAndroid);
    const state = await start(agent, '?next=/calendario');
    const res = await callback(agent, { code: 'codigo-ana', state });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/cadastro/google');
    expect(String(res.headers['set-cookie'])).toMatch(/edumind_google=;/); // cookie de state apagado
    expect(String(res.headers['set-cookie'])).not.toMatch(/edumind_session=[^;]/); // ainda sem sessão
    // nada foi criado até aqui
    expect(t.db.prepare('select count(*) c from users').get()).toEqual({ c: 0 });
    expect(logs()).toHaveLength(0);
    expect((await agent.get('/api/me')).status).toBe(401);

    // a tela do aviso sabe de quem é a conta que espera
    expect((await agent.get('/api/auth/google/cadastro')).body).toEqual({ email: 'ana@gmail.com', name: 'Ana Google' });

    // sem aceitar, nada muda (e dá para tentar de novo)
    for (const body of [{}, { acceptPrivacy: false }]) {
      const refused = await confirmSignup(agent, body);
      expect(refused.status).toBe(422);
      expect(refused.body.error.message).toMatch(/aviso de privacidade/);
    }
    expect(t.db.prepare('select count(*) c from users').get()).toEqual({ c: 0 });

    t.clock.advance(MINUTE);
    const ok = await confirmSignup(agent);
    expect(ok.status).toBe(201);
    expect(ok.body.next).toBe('/calendario');
    expect(ok.body.user).toMatchObject({ name: 'Ana Google', email: 'ana@gmail.com' });
    expect(String(ok.headers['set-cookie'])).toMatch(/edumind_session=[^;]+;.*SameSite=Strict/);

    // a troca usou o mesmo verificador e endereço de retorno do começo, e o desafio é o sha256 dele
    const [a] = g.calls.authorize;
    const [x] = g.calls.exchange;
    expect(x!.redirectUri).toBe(a!.redirectUri);
    expect(createHash('sha256').update(x!.codeVerifier).digest('base64url')).toBe(a!.codeChallenge);

    const me = await agent.get('/api/me');
    expect(me.body.user).toMatchObject({ name: 'Ana Google', email: 'ana@gmail.com', role: 'user', google: true, hasPassword: false });
    expect(logs()).toHaveLength(1);
    expect(logs()[0]).toMatchObject({ method: 'google', user_email: 'ana@gmail.com', device: 'Chrome · Android', logout_at: null });
    const row = t.db.prepare('select password_hash, google_sub, privacy_accepted_at from users').get() as any;
    expect(row).toEqual({ password_hash: '', google_sub: 'g-ana', privacy_accepted_at: '2026-10-23T15:01:00.000Z' });
  });

  it('o aceite pendente é de um uso só, tem prazo, é do navegador que começou e pode ser cancelado', async () => {
    // sem cookie (outro navegador) ou sem ter passado pelo Google
    expect((await confirmSignup(device(t.app))).status).toBe(410);
    expect((await device(t.app).get('/api/auth/google/cadastro')).status).toBe(410);

    const agent = device(t.app);
    await callback(agent, { code: 'codigo-ana', state: await start(agent) });
    expect((await confirmSignup(agent)).status).toBe(201);
    expect((await confirmSignup(agent)).status).toBe(410); // já usado

    // prazo: passados 10 minutos a tentativa expira
    g.profiles.set('codigo-bia', { sub: 'g-bia', email: 'bia@gmail.com', name: 'Bia' });
    const slow = device(t.app);
    await callback(slow, { code: 'codigo-bia', state: await start(slow) });
    t.clock.advance(11 * MINUTE);
    expect((await confirmSignup(slow)).status).toBe(410);
    expect(t.db.prepare("select count(*) c from users where email = 'bia@gmail.com'").get()).toEqual({ c: 0 });

    // cancelar apaga a tentativa
    g.profiles.set('codigo-cai', { sub: 'g-cai', email: 'cai@gmail.com', name: 'Cai' });
    const quit = device(t.app);
    await callback(quit, { code: 'codigo-cai', state: await start(quit) });
    expect((await quit.delete('/api/auth/google/cadastro')).status).toBe(204);
    expect((await confirmSignup(quit)).status).toBe(410);
    expect(t.db.prepare("select count(*) c from users where email = 'cai@gmail.com'").get()).toEqual({ c: 0 });
  });

  it('se o e-mail foi cadastrado com senha enquanto o aviso esperava, a criação recusa (409)', async () => {
    const agent = device(t.app);
    await callback(agent, { code: 'codigo-ana', state: await start(agent) });
    await signup(t.app, { email: 'ana@gmail.com' });
    const res = await confirmSignup(agent);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('email_taken');
  });

  it('conta criada pelo Google não entra por senha (mesma resposta de senha errada)', async () => {
    const agent = device(t.app);
    await newAccount(agent, 'codigo-ana');
    for (const password of ['', 'qualquer-coisa']) {
      const res = await request(t.app).post('/api/auth/login').send({ email: 'ana@gmail.com', password: password || 'x' });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('invalid_credentials');
    }
    const reg = await request(t.app).post('/api/auth/register').send({ name: 'Outra Ana', email: 'ana@gmail.com', password: 'senha-forte-1', acceptPrivacy: true });
    expect(reg.status).toBe(409);
  });

  it('volta pelo id da conta Google (sub), mesmo se o e-mail do Google mudar', async () => {
    const first = device(t.app);
    await newAccount(first, 'codigo-ana');
    g.profiles.set('codigo-ana-2', { ...ANA, email: 'ana.nova@gmail.com' });
    const second = device(t.app, UA.safariIphone);
    const res = await callback(second, { code: 'codigo-ana-2', state: await start(second) });
    expect(res.headers.location).toBe('/');
    expect((await second.get('/api/me')).body.user.email).toBe('ana@gmail.com');
    expect(t.db.prepare('select count(*) c from users').get()).toEqual({ c: 1 });
    expect(logs().map((l) => l.method)).toEqual(['google', 'google']);
  });

  it('sem o cookie do navegador que começou, com state trocado ou reusado = expirou (sem sessão)', async () => {
    const agent = device(t.app);
    const state = await start(agent);
    // outro navegador (login CSRF: alguém manda o link de retorno para a vítima)
    const other = await callback(device(t.app), { code: 'codigo-ana', state });
    expect(other.headers.location).toBe('/login?erro=google_expirou');
    expect(String(other.headers['set-cookie'])).not.toMatch(/edumind_session=[^;]/);
    const wrong = await callback(agent, { code: 'codigo-ana', state: await start(agent) + 'x' });
    expect(wrong.headers.location).toBe('/login?erro=google_expirou');
    expect(g.calls.exchange).toHaveLength(0);
    expect(logs()).toHaveLength(0);

    // a tentativa de fora não estraga a do dono; depois de usado, o state não vale de novo
    const own = device(t.app);
    const ownState = await start(own);
    await callback(device(t.app), { code: 'codigo-ana', state: ownState });
    expect((await callback(own, { code: 'codigo-ana', state: ownState })).headers.location).toBe('/cadastro/google');
    expect((await confirmSignup(own)).status).toBe(201);
    const again = device(t.app);
    const used = await start(again);
    await callback(again, { code: 'codigo-ana', state: used });
    again.jar.setCookie(`edumind_google=${used}; Path=/api/auth/google`);
    expect((await callback(again, { code: 'codigo-ana', state: used })).headers.location).toBe('/login?erro=google_expirou');
    expect(logs()).toHaveLength(2); // o cadastro do dono e o primeiro retorno de `again`; o state reusado não abriu sessão
  });

  it('tentativa vence em 10 minutos', async () => {
    const agent = device(t.app);
    const state = await start(agent);
    t.clock.advance(10 * MINUTE + 1);
    const res = await callback(agent, { code: 'codigo-ana', state });
    expect(res.headers.location).toBe('/login?erro=google_expirou');
  });

  it('cancelar no Google, erro na troca e e-mail não verificado voltam ao login com o motivo', async () => {
    const agent = device(t.app);
    expect((await callback(agent, { error: 'access_denied', state: await start(agent) })).headers.location).toBe('/login?erro=google_cancelado');
    expect((await callback(agent, { error: 'server_error', state: await start(agent) })).headers.location).toBe('/login?erro=google_falhou');
    expect((await callback(agent, { state: await start(agent) })).headers.location).toBe('/login?erro=google_falhou');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await callback(agent, { code: 'desconhecido', state: await start(agent) })).headers.location).toBe('/login?erro=google_falhou');
    g.profiles.set('sem-email', new GoogleError('google_email', 'conta Google sem e-mail verificado'));
    expect((await callback(agent, { code: 'sem-email', state: await start(agent) })).headers.location).toBe('/login?erro=google_email');
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
    expect(logs()).toHaveLength(0);
  });

  it('e-mail já cadastrado com senha: não liga sozinho (o cadastro por senha não confirma o e-mail)', async () => {
    const { agent: owner } = await signup(t.app, { email: 'ana@gmail.com', name: 'Ana Senha' });
    const browser = device(t.app);
    const res = await callback(browser, { code: 'codigo-ana', state: await start(browser) });
    expect(res.headers.location).toBe('/login?erro=google_email_cadastrado');
    expect(String(res.headers['set-cookie'])).not.toMatch(/edumind_session=[^;]/);
    expect((await owner.get('/api/me')).body.user).toMatchObject({ google: false, hasPassword: true });
    expect(logs().map((l) => l.method)).toEqual(['password']);
  });

  it('conectar o Google no Perfil (logado) e depois entrar pelo Google na mesma conta', async () => {
    const { agent, user } = await signup(t.app, { email: 'ana@unilasalle.edu.br', name: 'Ana Senha' });
    const state = await start(agent, '?conectar=1');
    const res = await callback(agent, { code: 'codigo-ana', state });
    expect(res.headers.location).toBe('/perfil?google=conectado');
    expect(String(res.headers['set-cookie'] ?? '')).not.toMatch(/edumind_session=/); // a sessão atual continua
    expect((await agent.get('/api/me')).body.user).toMatchObject({ id: user.id, google: true, hasPassword: true });

    const phone = device(t.app, UA.chromeAndroid);
    await callback(phone, { code: 'codigo-ana', state: await start(phone) });
    expect((await phone.get('/api/me')).body.user).toMatchObject({ id: user.id, email: 'ana@unilasalle.edu.br' });
    const login = await request(t.app).post('/api/auth/login').send({ email: 'ana@unilasalle.edu.br', password: 'senha-forte-1' });
    expect(login.status).toBe(200); // a senha continua valendo
    expect(logs().map((l) => l.method)).toEqual(['password', 'google', 'password']);
  });

  it('conectar exige estar logado e não rouba um Google já ligado a outra conta', async () => {
    const anon = await device(t.app).get('/api/auth/google?conectar=1');
    expect(anon.headers.location).toBe('/login');

    const first = device(t.app);
    await newAccount(first, 'codigo-ana'); // conta da Ana pelo Google
    const { agent } = await signup(t.app);
    const res = await callback(agent, { code: 'codigo-ana', state: await start(agent, '?conectar=1') });
    expect(res.headers.location).toBe('/perfil?google=google_em_uso');
    expect((await agent.get('/api/me')).body.user.google).toBe(false);
    // erro ao conectar volta ao Perfil, não ao login
    const cancel = await callback(agent, { error: 'access_denied', state: await start(agent, '?conectar=1') });
    expect(cancel.headers.location).toBe('/perfil?google=google_cancelado');
  });

  it('conta bloqueada pelo admin não entra pelo Google', async () => {
    const first = device(t.app);
    await newAccount(first, 'codigo-ana');
    t.db.prepare("update users set is_active = 0 where email = 'ana@gmail.com'").run();
    const again = device(t.app);
    const res = await callback(again, { code: 'codigo-ana', state: await start(again) });
    expect(res.headers.location).toBe('/login?erro=conta_desativada');
  });

  it('novas contas pelo Google respeitam o limite de cadastros por IP', async () => {
    for (let i = 0; i < 10; i++) {
      g.profiles.set(`c${i}`, { sub: `s${i}`, email: `a${i}@gmail.com`, name: `Aluno ${i}` });
      const a = device(t.app);
      expect((await newAccount(a, `c${i}`)).status).toBe(201);
    }
    g.profiles.set('c10', { sub: 's10', email: 'a10@gmail.com', name: 'Aluno 10' });
    const a = device(t.app);
    expect((await callback(a, { code: 'c10', state: await start(a) })).headers.location).toBe('/login?erro=muitas_tentativas');
    // quem já tem conta continua entrando
    const back = device(t.app);
    expect((await callback(back, { code: 'c0', state: await start(back) })).headers.location).toBe('/');
  });

  it('nome do Google vazio ou curto vira um nome válido', async () => {
    g.profiles.set('sem-nome', { sub: 's-x', email: 'joao.silva@gmail.com', name: '' });
    g.profiles.set('nome-curto', { sub: 's-y', email: 'j@gmail.com', name: '' });
    for (const code of ['sem-nome', 'nome-curto']) {
      const a = device(t.app);
      await newAccount(a, code);
    }
    const names = (t.db.prepare('select name from users order by id').all() as any[]).map((r) => r.name);
    expect(names).toEqual(['joao.silva', 'Aluno']);
  });

  it('o admin vê o método Google no log de acessos', async () => {
    const browser = device(t.app);
    await newAccount(browser, 'codigo-ana');
    const admin = await adminAgent(t);
    const res = await admin.get('/api/admin/access-logs');
    const ana = res.body.items.find((e: any) => e.userEmail === 'ana@gmail.com');
    expect(ana).toMatchObject({ method: 'google', userName: 'Ana Google' });
  });
});
