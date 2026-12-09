import type { ScrapeResult } from '@edumind/contracts';
import type { ApiConfig } from './config';
import type { Clock } from './clock';
import type { Db } from './db/db';
import type { GoogleClient } from './modules/auth/google';
import type { MaterialIndexer } from './modules/materials/indexer';
import type { LlmClient } from './modules/chat/llm';
import type { AccessService } from './modules/access/service';
import type { Limiter, SqliteRateLimiter } from './lib/rate-limit';
import type { SecretBox } from './lib/secret-box';

/** Opções entregues ao scraper (interface implementada por `@edumind/scraper`). */
export interface ScrapeOptions {
  source: 'mock' | 'portal';
  baseUrl: string;
  username: string;
  password: string;
  chromiumPath?: string;
  /** Sessão do LEX do aluno (cookies do login assistido), decifrada do banco; só para `source: 'portal'`. */
  storageState?: object;
}
export type ScrapeFn = (opts: ScrapeOptions) => Promise<ScrapeResult>;

/** Dependências injetáveis (testes trocam relógio, IA e scraper). */
export interface AppDeps {
  db: Db;
  config: ApiConfig;
  clock?: Clock;
  llm: LlmClient;
  scrape: ScrapeFn;
  /** Cliente do Google (os testes passam um falso). Sem isto, usa o Google de verdade quando configurado. */
  google?: GoogleClient;
}

/** Contexto compartilhado pelos módulos de rota. */
export interface Ctx {
  db: Db;
  config: ApiConfig;
  clock: Clock;
  now: () => string;
  access: AccessService;
  llm: LlmClient;
  scrape: ScrapeFn;
  /** Login com Google; `null` sem GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET. */
  google: GoogleClient | null;
  /** Fila que extrai o texto dos materiais enviados (para o Tutor IA). */
  materials: MaterialIndexer;
  /** Cifra das sessões do LEX; `null` sem `LEX_SESSION_KEY`. */
  secrets: SecretBox | null;
  limiters: { login: Limiter; register: Limiter; chat: Limiter; lexImport: Limiter };
  /** Teto diário de perguntas à IA por aluno (chave `ai:<id>`, janela de 24 h, no banco). Só vale com provedor real. */
  aiDaily: SqliteRateLimiter;
  /** Usuários com resposta do tutor em andamento (1 stream por usuário). */
  activeStreams: Set<number>;
  /** Sincronizações em segundo plano (testes aguardam por elas). */
  pendingSyncs: Set<Promise<void>>;
}
