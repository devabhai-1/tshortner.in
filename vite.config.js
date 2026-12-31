import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function localApiMiddlewarePlugin() {
  return {
    name: 'tshortner-local-api',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      for (const [k, v] of Object.entries(env)) {
        if (!process.env[k]) process.env[k] = v;
      }

      server.middlewares.use(async (req, res, next) => {
        const cleanUrl = String(req.url || '').split('?')[0];
        if (!cleanUrl.startsWith('/api/')) return next();

        const name = cleanUrl.slice(5).replace(/[^a-zA-Z0-9_-]/g, '');
        if (!name || name.startsWith('_')) {
          res.statusCode = 404;
          return res.end(JSON.stringify({ ok: false, error: 'Not found' }));
        }

        try {
          const modPath = pathToFileURL(path.resolve(process.cwd(), 'api', `${name}.js`)).href;
          const mod = await import(`${modPath}?t=${Date.now()}`);
          if (typeof mod.default === 'function') {
            return await mod.default(req, res);
          }
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          return res.end(JSON.stringify({ ok: false, error: err.message || 'API error' }));
        }
        return next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiMiddlewarePlugin()],
  server: {
    port: 3000,
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const p = String(id).split('node_modules/').pop() || '';
          // saari react family ek hi chunk — alag instances banne se page crash hota hai
          if (p.startsWith('react')) return 'vendor';
          // firebase self-contained hai, safely alag
          if (p.startsWith('@firebase') || p === 'firebase') return 'firebase';
        },
      },
    },
  },
});
