import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// O app mora em app/ e importa o motor (engine/) e as projeções (data/) da raiz. `base`
// relativa para servir de qualquer pasta (o GitHub Pages publica em /simulador-multiesportes/).
export default defineConfig({
  root: 'app',
  base: './',
  publicDir: 'public',
  plugins: [react()],
  server: { fs: { allow: ['..'] } },
  worker: { format: 'es' },
  build: { outDir: '../dist', emptyOutDir: true }
});
