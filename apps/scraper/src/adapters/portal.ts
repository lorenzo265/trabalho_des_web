import { createBlackboardAdapter } from './blackboard';
import type { SourceAdapter } from './types';

/**
 * Adaptador da faculdade real (`SCRAPER_SOURCE=portal`): o LEX, que é o Blackboard Learn Ultra da La Salle.
 * Veja `blackboard.ts` para o mapeamento e `docs/recon/README.md` (seção LEX) para como obter a sessão
 * (`npm run lex:login`). Se a faculdade trocar de plataforma, é aqui que se escolhe outro adaptador.
 */
export function createPortalAdapter(baseUrl: string): SourceAdapter {
  return createBlackboardAdapter(baseUrl);
}
