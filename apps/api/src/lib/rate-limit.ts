import type { Clock } from '../clock';
import { DAY } from '../clock';
import { one, run, type Db } from '../db/db';

/**
 * O que a API pede a um limitador de tentativas: `retryAfter` (segundos até poder tentar de novo, ou `null` se há folga), `hit`
 * (registra uma tentativa) e `reset` (esquece a chave). Duas implementações: `RateLimiter`, na memória do processo (zerada a
 * cada deploy), e `SqliteRateLimiter`, no banco (sobrevive a deploy). Quem usa depende deste tipo, não de uma delas.
 */
export interface Limiter {
  /** Segundos até poder tentar de novo, ou `null` se ainda há folga. */
  retryAfter(key: string): number | null;
  hit(key: string): void;
  reset(key: string): void;
}

/** Janela deslizante em memória: a conta some quando o processo reinicia. */
export class RateLimiter implements Limiter {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly clock: Clock,
  ) {}

  private recent(key: string): number[] {
    const cutoff = this.clock().getTime() - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length) this.hits.set(key, list);
    else this.hits.delete(key);
    return list;
  }

  retryAfter(key: string): number | null {
    const list = this.recent(key);
    if (list.length < this.max) return null;
    const oldest = list[0]!;
    return Math.max(1, Math.ceil((oldest + this.windowMs - this.clock().getTime()) / 1000));
  }

  hit(key: string): void {
    const list = this.recent(key);
    list.push(this.clock().getTime());
    this.hits.set(key, list);
  }

  reset(key: string): void {
    this.hits.delete(key);
  }
}

/**
 * Janela deslizante gravada em `rate_limit_hits` (migração 014): a conta sobrevive a deploy e não depende de nenhuma outra
 * tabela (apagar uma conversa não devolve perguntas ao teto diário de IA, ADR 0003). Mesma regra do `RateLimiter`: uma
 * batida vale por `windowMs`; com `max` batidas na janela, a espera é até a mais velha vencer. O SQLite do app tem um processo
 * só e `better-sqlite3` é síncrono, então conferir (`retryAfter`) e registrar (`hit`) na mesma rodada não deixa ninguém passar
 * entre uma coisa e outra.
 */
export class SqliteRateLimiter implements Limiter {
  /**
   * `scope` separa limitadores que dividem a tabela: com ele, a chave gravada é `<scope>:<key>`, e o `chat` do aluno 7 não
   * soma com a importação do LEX do mesmo aluno. Sem ele a chave vai como veio (o teto de IA já passa `ai:<id>`).
   */
  constructor(
    private readonly db: Db,
    private readonly max: number,
    private readonly windowMs: number,
    private readonly clock: Clock,
    private readonly scope?: string,
  ) {}

  private k(key: string): string {
    return this.scope ? `${this.scope}:${key}` : key;
  }

  private cutoff(): number {
    return this.clock().getTime() - this.windowMs;
  }

  /** Quantas batidas ainda valem na janela (e, delas, a mais velha). */
  private inWindow(key: string): { n: number; oldest: number | null } {
    return one<{ n: number; oldest: number | null }>(this.db, 'select count(*) n, min(at) oldest from rate_limit_hits where key = ? and at > ?', this.k(key), this.cutoff())!;
  }

  retryAfter(key: string): number | null {
    const { n, oldest } = this.inWindow(key);
    if (n < this.max || oldest === null) return null;
    return Math.max(1, Math.ceil((oldest + this.windowMs - this.clock().getTime()) / 1000));
  }

  /** Quantas tentativas ainda cabem na janela (nunca negativo). */
  remaining(key: string): number {
    return Math.max(0, this.max - this.inWindow(key).n);
  }

  hit(key: string): void {
    run(this.db, 'insert into rate_limit_hits (key, at) values (?, ?)', this.k(key), this.clock().getTime());
  }

  reset(key: string): void {
    run(this.db, 'delete from rate_limit_hits where key = ?', this.k(key));
  }

  /**
   * Devolve a batida mais recente da chave que ainda está na janela; sem nenhuma, nada muda. Serve para o teto de IA não
   * cobrar a pergunta que a IA não respondeu. As mais velhas ficam, então a espera continua contando a partir delas.
   */
  refund(key: string): void {
    run(
      this.db,
      'delete from rate_limit_hits where id = (select id from rate_limit_hits where key = ? and at > ? order by at desc, id desc limit 1)',
      this.k(key),
      this.cutoff(),
    );
  }
}

/** Nenhum limitador usa janela maior que isto (o teto diário de IA é de 24 h); batida mais velha não conta para ninguém. */
export const RATE_LIMIT_RETENTION_MS = DAY;

/**
 * Apaga as batidas que já saíram de qualquer janela (mais velhas que `RATE_LIMIT_RETENTION_MS`) e devolve quantas apagou.
 * A rotina de retenção chama isto uma vez por dia; sem ela a tabela só cresce (a leitura continua certa, ela ignora as velhas).
 */
export function pruneRateLimitHits(db: Db, now: Date): number {
  return Number(run(db, 'delete from rate_limit_hits where at <= ?', now.getTime() - RATE_LIMIT_RETENTION_MS).changes);
}
