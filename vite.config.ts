import { defineConfig, type Plugin } from 'vite';
import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

/** Copies the repo-root `data/` folder (leaderboard + fan fighters) into the build. */
function copyDataDir(): Plugin {
  return {
    name: 'arena-chaos-copy-data',
    apply: 'build',
    closeBundle() {
      const src = resolve(rootDir, 'data');
      const dest = resolve(rootDir, 'dist/data');
      if (existsSync(src)) {
        cpSync(src, dest, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [copyDataDir()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
});
