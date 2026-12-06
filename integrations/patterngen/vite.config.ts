import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/patterngen/',
  build: { outDir: '../../public/patterngen', emptyOutDir: true },
  plugins: [react()],
});
