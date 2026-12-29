import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@vlcm/protocol': resolve(__dirname, '../../packages/protocol/src/index.ts'),
    },
  },
  worker: {
    format: 'es',
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          engine: ['./src/engine/webgl2-renderer.ts'],
          core: ['./src/net/portal-client.ts', './src/net/net-client.ts'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/lapi': 'http://127.0.0.1:3100',
      '/api': 'http://127.0.0.1:3100',
      '/server': {
        target: 'http://127.0.0.1:3100',
        ws: true,
      },
      '/ws': {
        target: 'ws://127.0.0.1:3100',
        ws: true,
      },
    },
  },
});
