import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { makeApp, signup, type TestApp } from './helpers';

/** A API reiniciada (um deploy) sobre o mesmo banco: só a memória do processo se perde. */
const restart = (t: TestApp) => createApp({ db: t.db, config: t.config, clock: t.clock.now, llm: t.llm, scrape: t.scrape });

describe('limites de tentativa gravados no banco (sobrevivem a deploy)', () => {
  it('10 senhas erradas continuam bloqueando o login depois de reiniciar a API', async () => {
    const t = makeApp();
    const { body } = await signup(t.app, { email: 'forca-deploy@x.com' });
    for (let i = 0; i < 10; i++) {
      expect((await request(t.app).post('/api/auth/login').send({ email: body.email, password: 'errada-123' })).status).toBe(401);
    }
    const blocked = await request(restart(t)).post('/api/auth/login').send({ email: body.email, password: body.password });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('rate_limited');
  });

  it('os cadastros por IP continuam contando depois de reiniciar a API', async () => {
    const t = makeApp();
    for (let i = 0; i < 10; i++) await signup(t.app);
    const res = await request(restart(t))
      .post('/api/auth/register')
      .send({ name: 'Mais um', email: 'mais-um@x.com', password: 'senha-forte-1', acceptPrivacy: true });
    expect(res.status).toBe(429);
  });
});
