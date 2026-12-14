import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

/** Liste récursive des fichiers du dossier public/ (copiés tels quels dans dist/). */
function listPublic(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listPublic(p, root) : [relative(root, p).split('\\').join('/')];
  });
}

/**
 * Génère dist/sw.js : le service worker qui met toute l'appli en cache
 * pour qu'elle fonctionne hors-ligne une fois installée sur l'iPhone.
 */
function serviceWorker(): Plugin {
  return {
    name: 'a-voix-haute-sw',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const files = [
        './',
        ...Object.keys(bundle).map((f) => './' + f),
        ...listPublic('public').map((f) => './' + f),
      ];
      const version = createHash('sha1').update(files.join('|')).digest('hex').slice(0, 10);
      const template = readFileSync('src/sw-template.js', 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', version)
          .replace('__FILES__', JSON.stringify(Array.from(new Set(files)), null, 2)),
      });
    },
  };
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(`${pkg.version} (${new Date().toISOString().slice(0, 10)})`),
  },
  plugins: [react(), serviceWorker()],
  server: { host: true },
});
