import { defineConfig } from 'vite';

// The build goes to ../battle-royale, which GitHub Pages serves as it is.
// Relative paths keep it working from any folder.
export default defineConfig({
  base: './',
  build: { outDir: '../battle-royale', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 6000 },
});
