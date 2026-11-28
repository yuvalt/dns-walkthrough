import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The guides folder is served as-is, so a picture's address is `/<host>/pictures/<file>`.
export default defineConfig({
  root: import.meta.dirname,
  publicDir: '../guides',
  plugins: [react()],
});
