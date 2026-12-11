import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const githubPagesBase = '/SAFE-HER/';
const publicImageNames = ['safe-her-logo.jpeg', 'cyber-crime-reporting-portal.jpeg', 'delhi-police-emblem.jpg'];

export default defineConfig({
  base: githubPagesBase,
  plugins: [
    react(),
    {
      name: 'safe-her-pages-public-image-paths',
      apply: 'build',
      async closeBundle() {
        const dist = resolve(process.cwd(), 'dist');
        const replacements = publicImageNames.map((name) => [`\"/${name}\"`, `\"${githubPagesBase}${name}\"`] as const);
        const files = ['index.html', ...(await (await import('node:fs/promises')).readdir(resolve(dist, 'assets'))).filter((name) => name.endsWith('.js')).map((name) => `assets/${name}`)];
        for (const relativePath of files) {
          const path = resolve(dist, relativePath);
          let content = await readFile(path, 'utf8');
          for (const [from, to] of replacements) content = content.replaceAll(from, to);
          await writeFile(path, content);
        }
      },
    },
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true, xfwd: true },
    },
  },
  preview: { host: '0.0.0.0', port: 4173 },
});
