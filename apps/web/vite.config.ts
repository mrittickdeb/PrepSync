import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@prepsync/shared': path.resolve(__dirname, '../../packages/shared/src'),
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (
            id.includes('monaco-editor') ||
            id.includes('/yjs/') ||
            id.includes('y-monaco') ||
            id.includes('y-protocols') ||
            id.includes('/lib0/')
          ) {
            return 'vendor-monaco';
          }
          if (id.includes('livekit-client') || id.includes('@livekit')) {
            return 'vendor-livekit';
          }
          if (id.includes('socket.io-client') || id.includes('engine.io-client')) {
            return 'vendor-socket';
          }
          if (
            id.includes('@tanstack/react-query') ||
            id.includes('/zustand/') ||
            id.includes('/axios/')
          ) {
            return 'vendor-query';
          }
          if (
            id.includes('react-dom') ||
            id.includes('react-router') ||
            /\/react\//.test(id)
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
});
