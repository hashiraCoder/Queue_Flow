import { config as loadDotenv } from 'dotenv';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

loadDotenv({ path: path.resolve(import.meta.dirname, '../../.env') });
loadDotenv({ path: path.resolve(import.meta.dirname, '.env') });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://queueflow:queueflow_dev@localhost:5433/queueflow_dev?schema=public',
  },
});
