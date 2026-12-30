import { defineConfig } from 'vite';
import { readFileSync, copyFileSync, appendFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// `vite build` hace la app de Windows; `vite build --mode mobile`, la del móvil (en dist-mobile).
export default defineConfig(({ mode }) => {
  const mobile = mode === 'mobile';
  return {
    base: './',
    define: { __APP_VERSION__: JSON.stringify(pkg.version), __MOBILE__: JSON.stringify(mobile) },
    build: { outDir: mobile ? 'dist-mobile' : 'dist', emptyOutDir: true, target: 'esnext', chunkSizeWarningLimit: 4000 },
    worker: { format: 'es' as const },
    plugins: mobile ? [{
      name: 'archivos-del-movil',
      closeBundle() {
        copyFileSync('mobile/puzzles.json', 'dist-mobile/puzzles.json');
        copyFileSync('mobile/PRIVACIDAD.txt', 'dist-mobile/PRIVACIDAD.txt');
        appendFileSync('dist-mobile/AVISOS-DE-TERCEROS.txt', readFileSync('mobile/AVISOS-MOVIL.txt', 'utf8'));
      },
    }] : [],
  };
});
