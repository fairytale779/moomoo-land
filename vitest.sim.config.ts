// npm run sim 전용 (보통 테스트에는 안 들어감)
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['sim/**/*.sim.ts'] } });
