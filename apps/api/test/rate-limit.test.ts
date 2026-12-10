import { describe, expect, it } from 'vitest';
import { DAY, FakeClock, HOUR, MINUTE } from '../src/clock';
import { openDb, type Db } from '../src/db/db';
import { RateLimiter, SqliteRateLimiter, pruneRateLimitHits, type Limiter } from '../src/lib/rate-limit';

const START = '2026-10-23T12:00:00Z';

/** Os dois limitadores cumprem o mesmo contrato (`Limiter`): é o que deixa a fase 6 trocar um pelo outro. */
const implementations: [string, (max: number, windowMs: number, clock: FakeClock) => Limiter][] = [
  ['em memória (RateLimiter)', (max, windowMs, clock) => new RateLimiter(max, windowMs, clock.now)],
  ['no banco (SqliteRateLimiter)', (max, windowMs, clock) => new SqliteRateLimiter(openDb(':memory:'), max, windowMs, clock.now)],
];

describe.each(implementations)('contrato do limitador: %s', (_name, make) => {
  it('janela deslizante com retryAfter e reset', () => {
    const clock = new FakeClock(START);
    const rl = make(2, 60_000, clock);
    expect(rl.retryAfter('k')).toBeNull();
    rl.hit('k');
    rl.hit('k');
    expect(rl.retryAfter('k')).toBe(60);
    clock.advance(30_000);
    expect(rl.retryAfter('k')).toBe(30);
    expect(rl.retryAfter('outra')).toBeNull();
    clock.advance(31_000);
    expect(rl.retryAfter('k')).toBeNull();
    rl.hit('k');
    rl.hit('k');
    rl.reset('k');
    expect(rl.retryAfter('k')).toBeNull();
  });

  it('cada chave tem a sua conta; reset de uma não mexe na outra', () => {
    const clock = new FakeClock(START);
    const rl = make(1, MINUTE, clock);
    rl.hit('a');
    expect(rl.retryAfter('a')).toBe(60);
    expect(rl.retryAfter('b')).toBeNull();
    rl.hit('b');
    rl.reset('a');
    expect(rl.retryAfter('a')).toBeNull();
    expect(rl.retryAfter('b')).toBe(60);
  });

  it('a batida mais velha sai primeiro: a espera é até ela vencer', () => {
    const clock = new FakeClock(START);
    const rl = make(2, 60_000, clock);
    rl.hit('k');
    clock.advance(20_000);
    rl.hit('k');
    expect(rl.retryAfter('k')).toBe(40);
    clock.advance(40_000); // a primeira venceu, resta uma batida
    expect(rl.retryAfter('k')).toBeNull();
    rl.hit('k');
    expect(rl.retryAfter('k')).toBe(20);
  });
});

describe('SqliteRateLimiter', () => {
  const setup = (max = 3, windowMs = DAY) => {
    const clock = new FakeClock(START);
    const db = openDb(':memory:');
    return { clock, db, limiter: new SqliteRateLimiter(db, max, windowMs, clock.now) };
  };

  it('a conta sobrevive a um limitador novo sobre o mesmo banco (o que um deploy faz com a memória)', () => {
    const { clock, db, limiter } = setup(2);
    limiter.hit('ai:1');
    limiter.hit('ai:1');
    expect(limiter.retryAfter('ai:1')).toBe(DAY / 1000);
    const afterRestart = new SqliteRateLimiter(db, 2, DAY, clock.now);
    expect(afterRestart.retryAfter('ai:1')).toBe(DAY / 1000);
    expect(afterRestart.remaining('ai:1')).toBe(0);
  });

  it('remaining conta o que ainda cabe na janela e nunca fica negativo', () => {
    const { clock, limiter } = setup(3, HOUR);
    expect(limiter.remaining('k')).toBe(3);
    limiter.hit('k');
    expect(limiter.remaining('k')).toBe(2);
    limiter.hit('k');
    limiter.hit('k');
    limiter.hit('k'); // acima do teto (a rota confere retryAfter antes; aqui só garante o piso)
    expect(limiter.remaining('k')).toBe(0);
    clock.advance(HOUR + 1);
    expect(limiter.remaining('k')).toBe(3);
  });

  it('as batidas ficam na tabela rate_limit_hits e o reset apaga só a chave', () => {
    const { db, limiter } = setup();
    limiter.hit('a');
    limiter.hit('a');
    limiter.hit('b');
    const count = () => (db.prepare('select count(*) n from rate_limit_hits').get() as { n: number }).n;
    expect(count()).toBe(3);
    limiter.reset('a');
    expect(count()).toBe(1);
  });

  it('a consulta por chave e instante usa índice (não varre a tabela)', () => {
    const { db } = setup();
    const plan = db.prepare("explain query plan select count(*) from rate_limit_hits where key = 'k' and at > 0").all() as { detail: string }[];
    expect(plan.map((p) => p.detail).join(' ')).toMatch(/USING (COVERING )?INDEX/);
  });
});

describe('SqliteRateLimiter com escopo', () => {
  it('limitadores de escopos diferentes no mesmo banco não somam as batidas da mesma chave', () => {
    const clock = new FakeClock(START);
    const db = openDb(':memory:');
    const chat = new SqliteRateLimiter(db, 1, MINUTE, clock.now, 'chat');
    const lex = new SqliteRateLimiter(db, 1, MINUTE, clock.now, 'lex-import');
    chat.hit('7');
    expect(chat.retryAfter('7')).not.toBeNull();
    expect(lex.retryAfter('7')).toBeNull();
    lex.hit('7');
    chat.reset('7');
    expect(chat.retryAfter('7')).toBeNull();
    expect(lex.retryAfter('7')).not.toBeNull();
  });

  it('refund devolve só a batida mais recente da chave, no escopo dela e dentro da janela', () => {
    const clock = new FakeClock(START);
    const db = openDb(':memory:');
    const ai = new SqliteRateLimiter(db, 3, HOUR, clock.now, 'ia');
    const other = new SqliteRateLimiter(db, 3, HOUR, clock.now, 'outro');
    ai.hit('7');
    clock.advance(MINUTE);
    ai.hit('7');
    ai.hit('8');
    other.hit('7');
    ai.refund('7');
    expect(ai.remaining('7')).toBe(2);
    expect(ai.remaining('8')).toBe(2);
    expect(other.remaining('7')).toBe(2);
    // a que ficou é a mais velha: ela vence primeiro, e a espera conta a partir dela
    const left = db.prepare("select at from rate_limit_hits where key = 'ia:7'").all() as { at: number }[];
    expect(left).toEqual([{ at: Date.parse(START) }]);
    // fora da janela não há o que devolver
    clock.advance(HOUR);
    ai.refund('7');
    expect((db.prepare("select count(*) n from rate_limit_hits where key = 'ia:7'").get() as { n: number }).n).toBe(1);
  });

  it('o mesmo escopo num limitador novo sobre o mesmo banco continua a conta', () => {
    const clock = new FakeClock(START);
    const db = openDb(':memory:');
    new SqliteRateLimiter(db, 1, MINUTE, clock.now, 'login').hit('ip|a@b.com');
    expect(new SqliteRateLimiter(db, 1, MINUTE, clock.now, 'login').retryAfter('ip|a@b.com')).not.toBeNull();
  });
});

describe('pruneRateLimitHits', () => {
  const hits = (db: Db) => (db.prepare('select count(*) n from rate_limit_hits').get() as { n: number }).n;

  it('apaga as batidas com mais de 24 h e devolve quantas foram; as recentes ficam', () => {
    const clock = new FakeClock(START);
    const db = openDb(':memory:');
    const limiter = new SqliteRateLimiter(db, 100, DAY, clock.now);
    limiter.hit('velha');
    limiter.hit('velha');
    clock.advance(DAY - MINUTE);
    limiter.hit('quase');
    clock.advance(2 * MINUTE); // a "velha" passou de 24 h; a "quase" tem 2 min
    expect(hits(db)).toBe(3);
    expect(pruneRateLimitHits(db, clock.now())).toBe(2);
    expect(hits(db)).toBe(1);
    expect(limiter.remaining('quase')).toBe(99);
    expect(pruneRateLimitHits(db, clock.now())).toBe(0);
  });

  it('não apaga nada que ainda conta numa janela de até 24 h', () => {
    const clock = new FakeClock(START);
    const db = openDb(':memory:');
    const limiter = new SqliteRateLimiter(db, 1, DAY, clock.now);
    limiter.hit('ai:1');
    clock.advance(DAY - 1000);
    expect(pruneRateLimitHits(db, clock.now())).toBe(0);
    expect(limiter.retryAfter('ai:1')).toBe(1);
  });
});
