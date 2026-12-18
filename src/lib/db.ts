import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const url = process.env.POSTGRES_URL ?? process.env.DATABASE_URL;
if (!url) {
  // Allow build to proceed without DB; runtime will fail if used.
  console.warn('POSTGRES_URL/DATABASE_URL is not set');
}

const client = postgres(url ?? 'postgres://localhost:5432/flo', { prepare: false, max: 1 });
export const db = drizzle(client, { schema });
export * from './schema';
