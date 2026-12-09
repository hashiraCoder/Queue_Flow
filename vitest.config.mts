import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['apps/**/*.unit.test.ts', 'packages/**/*.unit.test.ts'],
          environment: 'node',
          pool: 'threads',
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          setupFiles: ['tests/integration/setup.ts'],
          environment: 'node',
          pool: 'threads',
          testTimeout: 30000,
          fileParallelism: false,
          maxWorkers: 1,
        },
      },
    ],
  },
});
