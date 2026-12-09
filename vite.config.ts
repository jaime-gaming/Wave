import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import type { ViteDevServer, PreviewServer } from 'vite';
import playlistWorker from './src/worker/index.ts';
import { localPairing } from './src/worker/pairingLocal.ts';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

function installDocsRoutes(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((req, res, next) => {
    const base = server.config.base;
    const path = (req.url ?? '').split('?')[0];
    const relative = path.startsWith(base) ? path.slice(base.length) : '';
    const match = relative.match(/^docs(?:\/(es|guide|guia|privacy))?(\/)?$/);
    if (match) {
      if (!match[2]) {
        res.statusCode = 308;
        res.setHeader(
          'Location',
          `${path}/${(req.url ?? '').includes('?') ? '?' + (req.url ?? '').split('?').slice(1).join('?') : ''}`,
        );
        res.end();
        return;
      }
      req.url = `${base}docs/${match[1] ? match[1] + '/' : ''}index.html`;
    }
    next();
  });
}

function installApi(server: ViteDevServer | PreviewServer) {
  server.middlewares.use('/api', async (req, res) => {
    let body = '';
    for await (const chunk of req) {
      body += String(chunk);
      if (body.length > 30_000) {
        res.statusCode = 413;
        res.end();
        return;
      }
    }
    const host = req.headers.host ?? 'localhost';
    const origin = req.headers.origin ?? '';

    const protocol = origin.startsWith('https:') ? 'https' : 'http';
    const apiPath = `/api${req.url ?? ''}`;
    const request = new Request(`${protocol}://${host}${apiPath}`, {
      method: req.method,
      headers: { origin, 'content-type': String(req.headers['content-type'] ?? '') },
      ...(req.method === 'POST' ? { body } : {}),
    });
    const response = await playlistWorker.fetch(request, {
      ASSETS: { fetch: async () => new Response(null, { status: 404 }) },
      ...localPairing,
    });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'wave-versioned-offline-shell',
      apply: 'build',
      writeBundle(options) {
        const outDir = options.dir ?? 'dist';
        const html = readFileSync(resolve(outDir, 'index.html'), 'utf8');
        const buildId = createHash('sha256')
          .update(version)
          .update('\0')
          .update(html)
          .update(readFileSync(resolve(outDir, 'docs/index.html')))
          .update(readFileSync(resolve(outDir, 'docs/es/index.html')))
          .update(readFileSync(resolve(outDir, 'docs/guide/index.html')))
          .update(readFileSync(resolve(outDir, 'docs/guia/index.html')))
          .update(readFileSync(resolve(outDir, 'docs/privacy/index.html')))
          .update(readFileSync(resolve(outDir, 'docs/docs.css')))
          .update(readFileSync(resolve(outDir, 'help.html')))
          .update(readFileSync(resolve(outDir, 'help-en.html')))
          .update(readFileSync(resolve(outDir, 'help.css')))
          .update(readFileSync(resolve(outDir, 'privacy.html')))
          .update(readFileSync(resolve(outDir, 'privacy.css')))
          .digest('hex')
          .slice(0, 12);
        const swPath = resolve(outDir, 'sw.js');
        const sw = readFileSync(swPath, 'utf8');
        if (!sw.includes('__WAVE_BUILD_ID__'))
          throw new Error('public/sw.js lost its __WAVE_BUILD_ID__ placeholder.');
        const versioned = sw.replaceAll('__WAVE_BUILD_ID__', buildId);
        if (versioned.includes('__WAVE_BUILD_ID__'))
          throw new Error('The offline shell still has an unversioned cache name.');
        writeFileSync(swPath, versioned);
      },
    },
    {
      name: 'wave-local-playlist-api',
      configurePreviewServer(server) {
        installDocsRoutes(server);
        installApi(server);
      },
      configureServer(server) {
        installDocsRoutes(server);
        installApi(server);
      },
    },
  ],
  define: { __WAVE_VERSION__: JSON.stringify(version) },
  worker: { format: 'es' },
  base: process.env.WAVE_BASE_PATH ?? '/',
  server: {
    host: '0.0.0.0',
    watch: {
      ignored: ['**/.cache/**', '**/playwright-report/**', '**/test-results/**', '**/platforms/**'],
    },
    allowedHosts: ['.e2b.app'],
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
