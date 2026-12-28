import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

function spendingDevApi() {
  return {
    name: 'spending-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split('?')[0] || '';
        if (
          path === '/api/studio/overlay-frame'
          || path === '/api/studio/overlay-asset'
          || path.startsWith('/api/studio/sl')
          || path.startsWith('/_next/')
          || path.startsWith('/workers/')
          || path.startsWith('/f29e3d9c01e3876f/')
        ) {
          try {
            const mod = await server.ssrLoadModule('/server/studio/overlayProxy.js');
            const handled = await mod.routeStudioOverlayProxy(req, res);
            if (!handled) next();
          } catch (error) {
            console.error(error);
            if (!res.headersSent) {
              res.statusCode = 502;
              res.setHeader('Content-Type', 'text/plain; charset=utf-8');
              res.end('Studio overlay proxy failed.');
            }
          }
          return;
        }
        if (path.startsWith('/api/shopping')) {
          try {
            const mod = await server.ssrLoadModule('/server/shopping/preview.js');
            await mod.handlePreview(req, res);
          } catch (error) {
            console.error(error);
            if (!res.headersSent) {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ title: '', image: '' }));
            }
          }
          return;
        }
        if (path.startsWith('/api/year')) {
          try {
            const mod = await server.ssrLoadModule('/server/year/handler.js');
            const handled = await mod.routeYear(req, res);
            if (!handled) next();
          } catch (error) {
            console.error(error);
            if (!res.headersSent) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Year board API failed.' }));
            }
          }
          return;
        }
        if (path.startsWith('/api/recipes')) {
          try {
            const mod = await server.ssrLoadModule('/server/recipes/handler.js');
            const handled = await mod.routeRecipes(req, res);
            if (!handled) next();
          } catch (error) {
            console.error(error);
            if (!res.headersSent) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Recipes API failed.' }));
            }
          }
          return;
        }
        if (!path.startsWith('/api/spending')) return next();
        try {
          const mod = await server.ssrLoadModule('/server/spending/handler.js');
          const handled = await mod.routeSpending(req, res);
          if (!handled) next();
        } catch (error) {
          console.error(error);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Spending API failed.' }));
          }
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), spendingDevApi()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})