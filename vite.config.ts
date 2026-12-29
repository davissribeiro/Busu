import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths so builds work cleanly on GitHub Pages (/Busu/) and Capacitor WebView
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
  },
  server: {
    port: 5173,
    proxy: {
      '/api/semob': {
        target: 'https://dados.semob.df.gov.br',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/semob/, ''),
      },
    },
  },
});
