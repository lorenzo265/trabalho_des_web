import { fileURLToPath } from 'node:url';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

export interface ApiConfig {
  port: number;
  dbPath: string;
  appName: string;
  cookieSecure: boolean;
  /** Confia em X-Forwarded-For (atrás de proxy reverso). */
  trustProxy: boolean;
  sessionDays: number;
  /** Origens de navegador aceitas além do próprio Host (ex.: o Vite em dev). */
  allowedOrigins: string[];
  adminEmail?: string;
  adminPassword?: string;
  adminName: string;
  openRouterApiKey?: string;
  llmModel: string;
  /**
   * Modelos que o OpenRouter tenta, na ordem, quando o `llmModel` está ocupado ou fora (`LLM_FALLBACK_MODELS`, separados por
   * vírgula; vazio por padrão). Com um `llmModel` grátis (`:free`), todas as reservas também precisam ser grátis.
   */
  llmFallbackModels: string[];
  /**
   * Professor Tutor na API da Anthropic (SDK oficial); tem prioridade sobre o OpenRouter. O nome é `TUTOR_ANTHROPIC_API_KEY`
   * (e não `ANTHROPIC_API_KEY`) de propósito: quem usa ferramentas da Anthropic costuma ter essa variável no terminal, e o
   * `npm run dev` ligaria a IA paga sem querer.
   */
  anthropicApiKey?: string;
  /** Modelo do Claude (padrão `claude-opus-5-5`). */
  anthropicModel: string;
  /** Profundidade do raciocínio (padrão `low`): `low`, `medium`, `high`, `xhigh` ou `max`. */
  anthropicEffort: string;
  openRouterBaseUrl: string;
  /**
   * Teto diário de perguntas ao Tutor por aluno (padrão 30), só com provedor real de IA (ADR 0003). Gravado no banco
   * (`rate_limit_hits`), então sobrevive a deploy e a conversas apagadas.
   */
  aiDailyLimit: number;
  scraperSource: 'mock' | 'portal';
  portalUrl: string;
  portalUser: string;
  portalPassword: string;
  chromiumPath?: string;
  /** Chave que cifra as sessões do LEX no banco (obrigatória com `SCRAPER_SOURCE=portal`). */
  lexSessionKey?: string;
  /** Pasta do build do front (apps/web/dist) que a API serve; `undefined` = só API (dev, o Vite serve o front). */
  webDist?: string;
  /** Login com Google (OAuth): só fica ligado com o id e o segredo do cliente juntos. */
  googleClientId?: string;
  googleClientSecret?: string;
  /** Endereço público (ex.: https://edumind.exemplo.com). Sem ele, o retorno do Google usa o endereço da requisição. */
  publicUrl?: string;
  /** Endpoints do Google. Só os testes de ponta a ponta trocam (por um Google de mentira em localhost). */
  googleAuthUrl: string;
  googleTokenUrl: string;
  /** Pasta dos materiais enviados pelos alunos (padrão: `materials/` ao lado do banco; temporária com banco em memória). */
  materialsDir: string;
  /** Cota de materiais por aluno, em bytes (padrão 1 GB). */
  materialsQuotaBytes: number;
  /** Tamanho máximo de um .zip enviado, em bytes (padrão 300 MB). */
  materialsUploadMaxBytes: number;
  /** Tempo máximo para extrair o texto de um material, em milissegundos (padrão 60 s). */
  materialsExtractTimeoutMs: number;
}

export const googleEnabled = (c: ApiConfig): boolean => Boolean(c.googleClientId && c.googleClientSecret);

const isLocalHttp = (u: URL) => u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
const parseUrl = (s: string): URL | null => {
  try {
    return new URL(s);
  } catch {
    return null;
  }
};

/** Raiz do repositório (apps/api/src → ../../..). Caminhos relativos do .env partem daqui. */
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** Níveis de `effort` aceitos pelo Claude (ver anthropic.ts). */
export const CLAUDE_EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];

/** Erros de configuração que impedem subir em produção (a API não deve iniciar meio configurada). */
export function configProblems(c: ApiConfig): string[] {
  const out: string[] = [];
  if (c.scraperSource === 'portal') {
    if (!c.lexSessionKey || c.lexSessionKey.length < 16) out.push('LEX_SESSION_KEY (mínimo 16 caracteres) é obrigatória com SCRAPER_SOURCE=portal: ela cifra as sessões do LEX.');
    const portal = parseUrl(c.portalUrl);
    if (!portal || (portal.protocol !== 'https:' && !isLocalHttp(portal))) {
      out.push('PORTAL_URL deve ser https:// (ex.: https://lex.lasalle.edu.br; http só em localhost, para testes).');
    }
  }
  if (Boolean(c.googleClientId) !== Boolean(c.googleClientSecret)) {
    out.push('GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET vão juntos: preencha os dois para ligar o login com Google (ou deixe os dois vazios).');
  }
  if (c.publicUrl) {
    const u = parseUrl(c.publicUrl);
    if (!u || !/^https?:$/.test(u.protocol) || u.pathname !== '/' || u.search || u.hash) {
      out.push('PUBLIC_URL deve ser só o endereço do site, sem caminho (ex.: https://edumind.exemplo.com).');
    }
  }
  if (!CLAUDE_EFFORTS.includes(c.anthropicEffort)) {
    out.push(`TUTOR_ANTHROPIC_EFFORT deve ser um de: ${CLAUDE_EFFORTS.join(', ')} (recebi "${c.anthropicEffort}").`);
  }
  const paidFallbacks = c.llmModel.endsWith(':free') ? c.llmFallbackModels.filter((m) => !m.endsWith(':free')) : [];
  if (paidFallbacks.length) {
    out.push(`LLM_FALLBACK_MODELS só pode ter modelos :free quando LLM_MODEL é grátis (pagos: ${paidFallbacks.join(', ')}); a reserva paga cobraria quando o grátis estivesse ocupado.`);
  }
  if (!Number.isInteger(c.aiDailyLimit) || c.aiDailyLimit < 1) {
    out.push(`AI_DAILY_LIMIT deve ser um número inteiro de 1 em diante (perguntas por aluno por dia; recebi "${c.aiDailyLimit}").`);
  }
  if (!Number.isFinite(c.materialsExtractTimeoutMs) || c.materialsExtractTimeoutMs <= 0) {
    out.push(`MATERIALS_EXTRACT_TIMEOUT_S deve ser um número de segundos maior que zero (recebi "${c.materialsExtractTimeoutMs / 1000}").`);
  }
  for (const [name, value] of [['GOOGLE_AUTH_URL', c.googleAuthUrl], ['GOOGLE_TOKEN_URL', c.googleTokenUrl]] as const) {
    const u = parseUrl(value);
    if (!u || (u.protocol !== 'https:' && !isLocalHttp(u))) out.push(`${name} deve ser https:// (http só em localhost, para testes).`);
  }
  return out;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const str = (k: string): string | undefined => {
    const v = env[k]?.trim();
    return v ? v : undefined;
  };
  const flag = (k: string): boolean => ['true', '1', 'yes'].includes((str(k) ?? '').toLowerCase());
  const dbPath = str('DB_PATH') ?? './data/edumind.db';
  const dbFile = dbPath === ':memory:' || isAbsolute(dbPath) ? dbPath : resolve(REPO_ROOT, dbPath);
  const mb = (k: string, d: number) => Math.round(Number(str(k) ?? d) * 1024 * 1024);
  const list = (k: string): string[] => (str(k) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const llmModel = str('LLM_MODEL') ?? 'anthropic/claude-haiku-4.5';

  return {
    port: Number(str('API_PORT') ?? str('PORT') ?? 3001),
    dbPath: dbFile,
    appName: str('APP_NAME') ?? 'EduMind',
    cookieSecure: flag('COOKIE_SECURE'),
    trustProxy: flag('TRUST_PROXY'),
    sessionDays: Number(str('SESSION_DAYS') ?? 7),
    allowedOrigins: (str('ALLOWED_ORIGINS') ?? 'http://localhost:5173,http://127.0.0.1:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    adminEmail: str('ADMIN_EMAIL'),
    adminPassword: str('ADMIN_PASSWORD'),
    adminName: str('ADMIN_NAME') ?? 'Administrador',
    openRouterApiKey: str('OPENROUTER_API_KEY'),
    llmModel,
    llmFallbackModels: [...new Set(list('LLM_FALLBACK_MODELS'))].filter((m) => m !== llmModel),
    openRouterBaseUrl: (str('OPENROUTER_BASE_URL') ?? 'https://openrouter.ai/api/v1').replace(/\/+$/, ''),
    anthropicApiKey: str('TUTOR_ANTHROPIC_API_KEY'),
    anthropicModel: str('TUTOR_ANTHROPIC_MODEL') ?? 'claude-opus-5-5',
    anthropicEffort: (str('TUTOR_ANTHROPIC_EFFORT') ?? 'low').toLowerCase(),
    aiDailyLimit: Number(str('AI_DAILY_LIMIT') ?? 30),
    scraperSource: str('SCRAPER_SOURCE') === 'portal' ? 'portal' : 'mock',
    portalUrl: str('PORTAL_URL') ?? 'http://localhost:4010',
    portalUser: str('PORTAL_USER') ?? 'aluno@portal.local',
    portalPassword: str('PORTAL_PASSWORD') ?? 'aluno123',
    chromiumPath: str('CHROMIUM_PATH'),
    lexSessionKey: str('LEX_SESSION_KEY'),
    webDist: str('WEB_DIST'),
    googleClientId: str('GOOGLE_CLIENT_ID'),
    googleClientSecret: str('GOOGLE_CLIENT_SECRET'),
    publicUrl: str('PUBLIC_URL')?.replace(/\/+$/, ''),
    googleAuthUrl: str('GOOGLE_AUTH_URL') ?? 'https://accounts.google.com/o/oauth2/v2/auth',
    googleTokenUrl: str('GOOGLE_TOKEN_URL') ?? 'https://oauth2.googleapis.com/token',
    materialsDir: str('MATERIALS_DIR') ?? (dbFile === ':memory:' ? join(tmpdir(), `edumind-materials-${process.pid}`) : join(dirname(dbFile), 'materials')),
    materialsQuotaBytes: mb('MATERIALS_QUOTA_MB', 1024),
    materialsUploadMaxBytes: mb('MATERIALS_UPLOAD_MAX_MB', 300),
    materialsExtractTimeoutMs: Math.round(Number(str('MATERIALS_EXTRACT_TIMEOUT_S') ?? 60) * 1000),
  };
}
