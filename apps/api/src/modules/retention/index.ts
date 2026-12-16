import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { LEFT_LEX_RETENTION_DAYS } from '@edumind/contracts';
import { DAY, type Clock } from '../../clock';
import type { ApiConfig } from '../../config';
import { all, run, type Db } from '../../db/db';
import { pruneRateLimitHits } from '../../lib/rate-limit';

/**
 * Prazos de guarda (ADR 0002). Mudar um prazo é mudar uma constante aqui e a tabela do ADR.
 * O que não aparece aqui (conversas, materiais, tópicos, metas) fica até o aluno apagar ou apagar a conta.
 */
export const RETENTION_DAYS = {
  /** Registro de acessos (nome, e-mail, IP) e sessões encerradas. */
  accessLogs: 90,
  /** Novidades do LEX (`change_events`): um semestre. */
  changeEvents: 180,
  /** Trabalho que saiu do LEX, quando não tem nota nem anotação do aluno. */
  leftLexAssignments: LEFT_LEX_RETENTION_DAYS,
  /** Proposta do Tutor já resolvida (ou vencida sem resposta). */
  proposals: 30,
  /** Ajuste do plano depois de vencer. */
  planAdjustments: 30,
} as const;

export interface RetentionResult {
  accessLogs: number;
  sessions: number;
  changeEvents: number;
  assignments: number;
  proposals: number;
  planAdjustments: number;
  orphanChunks: number;
  /** Batidas dos limitadores de tentativa (`rate_limit_hits`) que já saíram de qualquer janela. */
  rateLimitHits: number;
  orphanFolders: number;
}

/**
 * Aplica os prazos de guarda e devolve quantas linhas apagou de cada tipo. Idempotente; `now` é ISO-8601 UTC.
 * A parte do banco roda numa transação. Depois, tira do disco as pastas de alunos que não existem mais.
 */
export function runRetention(db: Db, config: Pick<ApiConfig, 'materialsDir'>, now: string): RetentionResult {
  const before = (days: number) => new Date(Date.parse(now) - days * DAY).toISOString();
  const day = (days: number) => before(days).slice(0, 10);

  const r = db.transaction((): Omit<RetentionResult, 'orphanFolders'> => ({
    accessLogs: run(db, 'delete from access_logs where login_at < ?', before(RETENTION_DAYS.accessLogs)).changes,
    sessions: run(db, 'delete from sessions where revoked_at is not null and revoked_at < ?', before(RETENTION_DAYS.accessLogs)).changes,
    changeEvents: run(db, 'delete from change_events where created_at < ?', before(RETENTION_DAYS.changeEvents)).changes,
    // Nota e anotação do aluno (peso informado, entregue fora do LEX, tipo informado, trilha do trabalho) seguram o trabalho;
    // o que ficou só riscado, vai embora. A trilha só existe depois da primeira escrita do aluno, então ter linha é ter anotação.
    assignments: run(
      db,
      `delete from assignments
       where left_lex_at is not null and left_lex_at < ? and grade is null and weight_informed = 0 and delivered_outside_at is null and kind_informed is null
         and not exists (select 1 from work_tracks t where t.assignment_id = assignments.id)`,
      before(RETENTION_DAYS.leftLexAssignments),
    ).changes,
    // A proposta pendente só vira "vencida" quando o aluno abre a conversa; a que ninguém reabriu também sai.
    proposals: run(
      db,
      `delete from proposals
       where coalesce(decided_at, expires_at) < ? and (status != 'pending' or expires_at < ?)`,
      before(RETENTION_DAYS.proposals), before(RETENTION_DAYS.proposals),
    ).changes,
    planAdjustments: run(db, 'delete from plan_adjustments where ends_on < ?', day(RETENTION_DAYS.planAdjustments)).changes,
    orphanChunks: run(db, 'delete from material_chunks where material_id not in (select id from materials)').changes,
    rateLimitHits: pruneRateLimitHits(db, new Date(now)),
  }))();

  return { ...r, orphanFolders: removeOrphanFolders(db, config) };
}

/**
 * Pastas `MATERIALS_DIR/<id>` de usuário que não existe mais (exclusões feitas antes de a pasta sair junto). Só mexe em
 * nome numérico. Com o banco sem nenhum usuário não apaga nada: o mais provável é um banco novo apontado para a pasta de
 * outro (volume trocado), e apagar tudo seria irreversível.
 */
function removeOrphanFolders(db: Db, config: Pick<ApiConfig, 'materialsDir'>): number {
  if (!existsSync(config.materialsDir)) return 0;
  const users = new Set(all<{ id: number }>(db, 'select id from users').map((u) => String(u.id)));
  if (users.size === 0) return 0;
  let removed = 0;
  for (const entry of readdirSync(config.materialsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^\d+$/.test(entry.name) || users.has(entry.name)) continue;
    rmSync(join(config.materialsDir, entry.name), { recursive: true, force: true });
    removed++;
  }
  return removed;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Resumo de uma linha do que a rotina apagou (vazio quando não apagou nada). */
export function describeRetention(r: RetentionResult): string {
  const parts = [
    r.accessLogs && plural(r.accessLogs, 'acesso', 'acessos'),
    r.sessions && plural(r.sessions, 'sessão', 'sessões'),
    r.changeEvents && plural(r.changeEvents, 'novidade', 'novidades'),
    r.assignments && plural(r.assignments, 'trabalho que saiu do LEX', 'trabalhos que saíram do LEX'),
    r.proposals && plural(r.proposals, 'proposta', 'propostas'),
    r.planAdjustments && plural(r.planAdjustments, 'ajuste do plano', 'ajustes do plano'),
    r.orphanChunks && plural(r.orphanChunks, 'trecho órfão', 'trechos órfãos'),
    r.rateLimitHits && plural(r.rateLimitHits, 'tentativa antiga', 'tentativas antigas'),
    r.orphanFolders && plural(r.orphanFolders, 'pasta órfã', 'pastas órfãs'),
  ].filter(Boolean);
  return parts.join(', ');
}

/**
 * Roda a retenção agora (na partida) e a cada 24 h. O timer não segura o processo (`unref`). Um erro não derruba a API:
 * fica no log e a rotina tenta de novo no dia seguinte.
 */
export function startRetention(db: Db, config: Pick<ApiConfig, 'materialsDir'>, clock: Clock): NodeJS.Timeout {
  const tick = () => {
    try {
      const summary = describeRetention(runRetention(db, config, clock().toISOString()));
      if (summary) console.log(`[api] retenção: apagou ${summary}.`);
    } catch (e) {
      console.error('[api] retenção falhou:', e);
    }
  };
  tick();
  return setInterval(tick, DAY).unref();
}
