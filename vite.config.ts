import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  root: 'admin',
  base: '/admin/',
  plugins: [preact()],
  build: {
    outDir: '../dist/admin',
    emptyOutDir: true,
  },
  server: {
    host: true,
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/admin/thumb': 'http://127.0.0.1:8080',
    },
  },
});
