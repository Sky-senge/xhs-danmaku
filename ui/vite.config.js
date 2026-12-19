import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: rootDir,
  base: '/admin/',
  plugins: [vue()],
  server: {
    fs: { allow: [path.resolve(rootDir, '..')] },
  },
  build: {
    outDir: path.resolve(rootDir, '../web/admin'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
});
