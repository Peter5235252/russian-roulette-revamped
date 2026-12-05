import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import rouletteWasm from './scripts/vite-plugin-wasm.mjs';

export default defineConfig({
  plugins: [rouletteWasm(), react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});
