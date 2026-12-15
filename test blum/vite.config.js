import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: process.env.VITE_BASE_PATH || (command === 'build' ? './' : '/'),
  plugins: [react(), process.env.KARDO_DESKTOP === '1' && {
    name: 'kardo-desktop-pages',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const page = req.url?.split('?')[0];
        if (page !== '/workspace.html' && page !== '/setup.html') return next();
        try {
          const html = await readFile(new URL('../apps/desktop/shell' + page, import.meta.url), 'utf8');
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(html);
        } catch (error) {
          next(error);
        }
      });
    },
  }],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 1300,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-three',
              test: /node_modules[\\/](three|@react-three)[\\/]/,
            },
            {
              name: 'vendor-xlsx',
              test: /node_modules[\\/]xlsx[\\/]/,
            },
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|zustand|lucide-react)[\\/]/,
            },
          ],
        },
      },
    },
  },
}));
