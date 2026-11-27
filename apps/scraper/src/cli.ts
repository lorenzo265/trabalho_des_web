import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scrape, ScrapeError, isPortalPlatform, PORTAL_PLATFORMS } from './index';

/**
 * `npm run scrape`: executa o scraper com as variáveis de ambiente e grava data/scrapes/latest.json.
 * `npm run scrape -- moodle-demo`: lê o Moodle público de demonstração (school.moodledemo.net, conta de
 * aluno divulgada pelo próprio Moodle) para provar o adaptador num site real, sem credenciais suas.
 */
async function main(): Promise<void> {
  if (process.argv.includes('moodle-demo')) {
    Object.assign(process.env, {
      SCRAPER_SOURCE: 'portal',
      PORTAL_PLATFORM: 'moodle',
      PORTAL_URL: 'https://school.moodledemo.net',
      PORTAL_USER: 'student',
      PORTAL_PASSWORD: 'moodle26',
    });
  }
  const source = process.env.SCRAPER_SOURCE === 'portal' ? 'portal' : 'mock';
  const platform = process.env.PORTAL_PLATFORM || 'moodle';
  if (!isPortalPlatform(platform)) throw new ScrapeError('unknown', `PORTAL_PLATFORM="${platform}" não é suportada. Suportadas: ${PORTAL_PLATFORMS.join(', ')}.`);
  const baseUrl = process.env.PORTAL_URL || 'http://localhost:4010';
  const username = process.env.PORTAL_USER || 'aluno@portal.local';
  const password = process.env.PORTAL_PASSWORD || 'aluno123';
  const chromiumPath = process.env.CHROMIUM_PATH || undefined;

  console.log(`Lendo "${source}${source === 'portal' ? `/${platform}` : ''}" em ${baseUrl} …`);
  const result = await scrape({ source, platform, baseUrl, username, password, ...(chromiumPath ? { chromiumPath } : {}) });

  const lessons = result.courses.reduce((n, c) => n + c.lessons.length, 0);
  const assignments = result.courses.reduce((n, c) => n + c.assignments.length, 0);
  const file = fileURLToPath(new URL('../../../data/scrapes/latest.json', import.meta.url));
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(result, null, 2), 'utf8');

  for (const c of result.courses) {
    console.log(`  - ${c.name}${c.professor ? ` (${c.professor})` : ''}: ${c.lessons.length} aulas, ${c.assignments.length} trabalhos`);
  }
  console.log(`OK: ${result.courses.length} disciplinas, ${lessons} aulas, ${assignments} trabalhos.`);
  console.log(`Gravado em ${file}`);
}

main().catch((err: unknown) => {
  if (err instanceof ScrapeError) {
    console.error(`Falha (${err.code}): ${err.message}`);
  } else {
    console.error('Falha inesperada:', err);
  }
  process.exit(1);
});
