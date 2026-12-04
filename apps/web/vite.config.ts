import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const ROOT = fileURLToPath(new URL('.', import.meta.url));

/** Arquivos de `public/` (caminhos a partir da raiz do site), sem os que não devem ir para o cache do app. */
function publicFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push(`/${relative(dir, full).split(sep).join('/')}`);
    }
  };
  walk(dir);
  return out.sort();
}

/**
 * Gera o `/sw.js` do app instalável (PWA) a partir de `src/pwa/sw.ts`, só no build.
 * Depois do bundle, injeta a lista de arquivos para guardar na instalação (index, JS/CSS com hash e `public/`) e uma
 * versão (hash dessa lista e do conteúdo de `public/`): um build novo vira um service worker novo, e o antigo limpa o cache.
 */
function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'edumind:service-worker',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    buildStart() {
      this.emitFile({ type: 'chunk', id: resolve(ROOT, 'src/pwa/sw.ts'), fileName: 'sw.js' });
    },
    generateBundle(_options, bundle) {
      const sw = bundle['sw.js'];
      if (!sw || sw.type !== 'chunk') return this.error('sw.js não foi gerado');
      // Um service worker clássico não pode ter import: tudo precisa estar dentro do arquivo.
      if (sw.imports.length || sw.dynamicImports.length) return this.error(`sw.js não pode importar outros arquivos (${sw.imports.join(', ')})`);
      const built = Object.keys(bundle)
        .filter((f) => f !== 'sw.js' && f !== 'index.html' && !f.endsWith('.map'))
        .map((f) => `/${f}`);
      const pub = publicDir ? publicFiles(publicDir) : [];
      const precache = ['/', ...pub, ...built.sort()];
      const hash = createHash('sha256').update(JSON.stringify(precache));
      for (const f of pub) hash.update(readFileSync(join(publicDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      sw.code = sw.code.replaceAll('__SW_PRECACHE__', JSON.stringify(precache)).replaceAll('__SW_VERSION__', JSON.stringify(version));
      if (sw.code.includes('__SW_')) this.error('sobrou um marcador __SW_ no sw.js');
    },
  };
}

/**
 * Módulo `virtual:lex-bookmarklet`: o código do favorito "EduMind ← LEX" (apps/scraper/src/browser/lex-bookmarklet.ts),
 * empacotado num IIFE minificado. Reaproveita o adaptador do LEX do scraper; `__EDUMIND_ORIGIN__` vira a variável
 * `EDUMIND`, preenchida com o endereço do app quando a tela monta o link `javascript:` (lib/lexImport.ts).
 */
function lexBookmarklet(): Plugin {
  const id = 'virtual:lex-bookmarklet';
  const resolved = `\0${id}`;
  const entry = resolve(ROOT, '../scraper/src/browser/lex-bookmarklet.ts');
  return {
    name: 'edumind:lex-bookmarklet',
    resolveId: (source) => (source === id ? resolved : undefined),
    async load(loadId) {
      if (loadId !== resolved) return;
      const { build } = await import('esbuild');
      const out = await build({
        entryPoints: [entry],
        bundle: true,
        format: 'iife',
        minify: true,
        write: false,
        metafile: true,
        target: 'es2020',
        platform: 'browser',
        define: { __EDUMIND_ORIGIN__: 'EDUMIND' },
        legalComments: 'none',
      });
      for (const input of Object.keys(out.metafile.inputs)) this.addWatchFile(resolve(process.cwd(), input));
      return `export default ${JSON.stringify(out.outputFiles[0]!.text.trim())};`;
    },
  };
}

// O front chama `/api` na mesma origem; em desenvolvimento o Vite repassa para a API (sem CORS,
// cookie de sessão SameSite=Strict funciona e o Origin bate com o Host).
export default defineConfig({
  plugins: [react(), serviceWorker(), lexBookmarklet()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: process.env.API_URL ?? 'http://localhost:3001', changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
