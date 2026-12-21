import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['../../tests/fma/**/*.test.{ts,js}'],
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
