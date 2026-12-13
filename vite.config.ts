import { defineConfig } from 'vite';

export default defineConfig({
  base: '/Shindo-Viewer-sub/',
  server: {
    proxy: {
      // Local development only. This route is not included in the GitHub Pages build.
      '/__local_kmoni': {
        target: 'https://www.lmoni.bosai.go.jp',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/__local_kmoni/, ''),
      },
    },
  },
});
