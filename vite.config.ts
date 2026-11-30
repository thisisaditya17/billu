import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { getContentSecurityPolicy } from './src/shared/contentSecurityPolicy';

export default defineConfig(({ command }) => ({
  plugins: [react(), {
    name: 'billu-content-security-policy',
    transformIndexHtml: () => [{
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: getContentSecurityPolicy(command === 'serve') },
      injectTo: 'head-prepend'
    }]
  }],
  root: '.',
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true
  },
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true
  }
}));
