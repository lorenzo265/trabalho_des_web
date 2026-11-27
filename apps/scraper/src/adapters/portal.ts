import { ScrapeError } from '../errors';
import { createMoodleAdapter } from './moodle';
import type { SourceAdapter } from './types';

/** Plataformas de faculdade que o scraper sabe ler. Para adicionar uma: novo adaptador + entrada aqui. */
export const PORTAL_PLATFORMS = ['moodle'] as const;
export type PortalPlatform = (typeof PORTAL_PLATFORMS)[number];

export function isPortalPlatform(value: string | undefined | null): value is PortalPlatform {
  return !!value && (PORTAL_PLATFORMS as readonly string[]).includes(value);
}

/**
 * Adaptador da faculdade real, escolhido pela plataforma (`PORTAL_PLATFORM`, padrão `moodle`).
 * Se a faculdade usa outra plataforma, rode `npm run recon -- <url>` (docs/recon/README.md) e
 * escreva um adaptador novo no mesmo molde de `moodle.ts`, usando as páginas do recon como fixtures.
 */
export function createPortalAdapter(baseUrl: string, platform: PortalPlatform = 'moodle'): SourceAdapter {
  switch (platform) {
    case 'moodle':
      return createMoodleAdapter(baseUrl);
    default:
      throw new ScrapeError(
        'unknown',
        `Plataforma "${String(platform)}" não suportada. Suportadas: ${PORTAL_PLATFORMS.join(', ')}.`,
      );
  }
}
