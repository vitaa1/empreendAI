import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// Vitest (não Jest, usado no backend): o frontend é ESM/JSX com React 19 e
// Next 16 — o Vitest roda isso nativamente, sem a camada extra de
// transformação que o Jest exigiria. Ferramenta escolhida por contexto, não
// por uniformidade.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    globals: true,
    // Mesma variável que o CI injeta no build: sem ela, getApiUrl() lança.
    env: { NEXT_PUBLIC_API_URL: 'http://localhost:3333' },
    include: ['src/**/*.{spec,test}.{ts,tsx}'],
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
});
