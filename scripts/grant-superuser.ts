/**
 * Grant the superuser role to an existing account.
 *
 * Usage:
 *   npm run superuser -- --email=you@example.com
 */
import { existsSync, readFileSync } from 'node:fs';

function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let value = m[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (process.env[m[1]] === undefined) process.env[m[1]] = value;
    }
  }
}

async function main() {
  loadEnv();
  const args = process.argv.slice(2);
  const email = args.find((a) => a.startsWith('--email='))?.split('=').slice(1).join('=').trim().toLowerCase();
  if (!email) {
    console.error('Usage: npm run superuser -- --email=you@example.com');
    process.exit(1);
  }
  if (!process.env.POSTGRES_URL && !process.env.DATABASE_URL) {
    console.error('Set POSTGRES_URL (or DATABASE_URL) in .env.local before running this script.');
    process.exit(1);
  }
  const { db, users } = await import('../src/lib/db');
  const { eq } = await import('drizzle-orm');
  const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!rows[0]) {
    console.error(`No user found with email ${email}. Register the account first.`);
    process.exit(1);
  }
  await db.update(users).set({ role: 'superadmin', updatedAt: new Date() }).where(eq(users.id, rows[0].id));
  console.log(`${email} is now a superuser. Sign in again to refresh the session, then open /admin.`);
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error('Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
