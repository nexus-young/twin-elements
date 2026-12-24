import { defineConfig } from 'vite';

// The build goes to ../3d-world, which GitHub Pages serves as it is.
// Relative paths keep it working from any folder.
export default defineConfig({
  base: './',
  build: { outDir: '../3d-world', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 6000 },
});
