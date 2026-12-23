import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5173 },
  // Phaser 자체가 1MB 정도라 경고 기준을 올려둔다
  build: { chunkSizeWarningLimit: 1600 },
  test: { include: ['src/**/*.test.ts'] },
});
