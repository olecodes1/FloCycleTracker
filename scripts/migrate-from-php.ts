/**
 * One-time data migration from the old PHP app (MySQL or SQLite) to Postgres.
 *
 * Usage:
 *   npm run db:migrate-old
 *   npm run db:migrate-old -- --sqlite=old_project_files/data/cycle.sqlite
 *   npm run db:migrate-old -- --json=export.json --user-email=you@example.com
 *
 * For MySQL/phpMyAdmin users, export each table (users, profile, periods,
 * day_logs, share_links) as JSON into one file:
 *   { "users": [...], "profile": [...], "periods": [...], "day_logs": [...], "share_links": [...] }
 *
 * Users are matched by email. Old user ids are mapped to new ids, so ids
 * inside periods/logs are never reused. Passwords (bcrypt hashes) and share
 * tokens are copied unchanged.
 */
import { execFileSync } from 'node:child_process';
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

interface OldUser {
  id: number;
  display_name: string;
  email: string;
  password_hash: string;
  timezone?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}
interface OldProfile {
  user_id?: number | null;
  name?: string | null;
  cycle_len?: number | null;
  period_len?: number | null;
  luteal_len?: number | null;
}
interface OldPeriod {
  user_id?: number | null;
  start_date: string;
  end_date?: string | null;
}
interface OldLog {
  user_id?: number | null;
  log_date: string;
  flow?: number | null;
  mood?: string | null;
  pain?: number | null;
  discharge?: string | null;
  symptoms?: string | null;
  bbt?: number | string | null;
  notes?: string | null;
}
interface OldShare {
  user_id?: number | null;
  token: string;
  created_at?: string | null;
  revoked_at?: string | null;
}
interface Dump {
  users: OldUser[];
  profile: OldProfile[];
  periods: OldPeriod[];
  day_logs: OldLog[];
  share_links: OldShare[];
}

function emptyDump(): Dump {
  return { users: [], profile: [], periods: [], day_logs: [], share_links: [] };
}

function readSqlite(path: string): Dump {
  if (!existsSync(path)) throw new Error(`SQLite file not found: ${path}`);
  const tables = new Set(
    (
      execFileSync('sqlite3', [path, "SELECT name FROM sqlite_master WHERE type='table'"], { encoding: 'utf8' })
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
  const query = <T>(table: string, orderBy?: string): T[] => {
    if (!tables.has(table)) return [];
    const sql = `SELECT * FROM "${table}"${orderBy ? ` ORDER BY ${orderBy}` : ''}`;
    const out = execFileSync('sqlite3', ['-json', path, sql], { encoding: 'utf8' }).trim();
    return out ? (JSON.parse(out) as T[]) : [];
  };
  return {
    users: query<OldUser>('users', 'id'),
    profile: query<OldProfile>('profile', 'id'),
    periods: query<OldPeriod>('periods', 'start_date'),
    day_logs: query<OldLog>('day_logs', 'log_date'),
    share_links: query<OldShare>('share_links'),
  };
}

function readJson(path: string): Dump {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Partial<Dump> & { profiles?: OldProfile[] };
  const d = emptyDump();
  d.users = raw.users ?? [];
  d.profile = raw.profile ?? raw.profiles ?? [];
  d.periods = raw.periods ?? [];
  d.day_logs = raw.day_logs ?? [];
  d.share_links = raw.share_links ?? [];
  return d;
}

function parseDate(v: string | null | undefined): Date | undefined {
  if (!v) return undefined;
  const iso = v.includes('T') ? v : v.replace(' ', 'T') + 'Z';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function parseSymptoms(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).slice(0, 30)).slice(0, 20);
  if (typeof v !== 'string' || !v.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(v);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((x) => String(x).slice(0, 30)).slice(0, 20);
  } catch {
    return [];
  }
}

function parseBbt(v: number | string | null | undefined): string | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return String(Math.round(n * 100) / 100);
}

async function main() {
  loadEnv();

  const args = process.argv.slice(2);
  const arg = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=');
  const sqlitePath = arg('sqlite');
  const jsonPath = arg('json');
  const userEmail = arg('user-email')?.trim().toLowerCase();

  if (!process.env.POSTGRES_URL && !process.env.DATABASE_URL) {
    console.error('Set POSTGRES_URL (or DATABASE_URL) in .env.local before running this script.');
    process.exit(1);
  }

  const source = jsonPath ? readJson(jsonPath) : readSqlite(sqlitePath ?? 'old_project_files/data/cycle.sqlite');
  console.log(
    `Source rows: users=${source.users.length}, profile=${source.profile.length}, periods=${source.periods.length}, ` +
    `day_logs=${source.day_logs.length}, share_links=${source.share_links.length}`
  );

  const { db, users, profiles, periods, dayLogs, shareLinks } = await import('../src/lib/db');
  const { eq, and } = await import('drizzle-orm');

  const counts = { users: 0, profiles: 0, periods: 0, logs: 0, shares: 0, skipped: 0 };

  await db.transaction(async (tx) => {
    const targetUsers = await tx.select().from(users);
    const byEmail = new Map(targetUsers.map((u) => [u.email.toLowerCase(), u.id]));

    const idMap = new Map<number, number>();
    for (const u of source.users) {
      const email = String(u.email ?? '').trim().toLowerCase();
      if (!email) continue;
      const existingId = byEmail.get(email);
      if (existingId) {
        idMap.set(u.id, existingId);
        counts.skipped++;
        continue;
      }
      const createdAt = parseDate(u.created_at);
      const updatedAt = parseDate(u.updated_at);
      const inserted = await tx.insert(users).values({
        displayName: String(u.display_name ?? 'You').slice(0, 80) || 'You',
        email,
        passwordHash: String(u.password_hash ?? ''),
        timezone: u.timezone || 'Africa/Johannesburg',
        ...(createdAt ? { createdAt } : {}),
        ...(updatedAt ? { updatedAt } : {}),
      }).returning();
      idMap.set(u.id, inserted[0].id);
      byEmail.set(email, inserted[0].id);
      counts.users++;
    }

    const legacyUsers = source.users.filter((u) => idMap.has(u.id));
    const legacyUserId = legacyUsers.length ? idMap.get(legacyUsers[0].id) ?? null : null;

    const resolveUser = (oldUid: number | null | undefined): number | null => {
      if (oldUid != null && idMap.has(oldUid)) return idMap.get(oldUid) ?? null;
      if (userEmail) {
        const id = byEmail.get(userEmail);
        if (id) return id;
        throw new Error(`No target user found with email ${userEmail}`);
      }
      if (legacyUserId) return legacyUserId;
      if (targetUsers.length === 1) return targetUsers[0].id;
      dataNeedsUser = true;
      return null;
    };
    let dataNeedsUser = false;

    for (const p of source.profile) {
      const uid = resolveUser(p.user_id);
      if (!uid) continue;
      const existing = await tx.select().from(profiles).where(eq(profiles.userId, uid)).limit(1);
      if (existing.length) { counts.skipped++; continue; }
      await tx.insert(profiles).values({
        userId: uid,
        name: String(p.name ?? 'You').slice(0, 60) || 'You',
        cycleLen: Math.max(18, Math.min(60, Number(p.cycle_len ?? 28) || 28)),
        periodLen: Math.max(1, Math.min(14, Number(p.period_len ?? 5) || 5)),
        lutealLen: Math.max(8, Math.min(18, Number(p.luteal_len ?? 14) || 14)),
      });
      counts.profiles++;
    }

    for (const p of source.periods) {
      const uid = resolveUser(p.user_id);
      if (!uid || !p.start_date) continue;
      const existing = await tx.select().from(periods)
        .where(and(eq(periods.userId, uid), eq(periods.startDate, p.start_date))).limit(1);
      if (existing.length) { counts.skipped++; continue; }
      await tx.insert(periods).values({ userId: uid, startDate: p.start_date, endDate: p.end_date || null });
      counts.periods++;
    }

    for (const l of source.day_logs) {
      const uid = resolveUser(l.user_id);
      if (!uid || !l.log_date) continue;
      const existing = await tx.select().from(dayLogs)
        .where(and(eq(dayLogs.userId, uid), eq(dayLogs.logDate, l.log_date))).limit(1);
      if (existing.length) { counts.skipped++; continue; }
      await tx.insert(dayLogs).values({
        userId: uid,
        logDate: l.log_date,
        flow: Math.max(0, Math.min(4, Number(l.flow ?? 0) || 0)),
        mood: l.mood ? String(l.mood).slice(0, 20) : null,
        pain: l.pain == null ? null : Math.max(0, Math.min(3, Number(l.pain) || 0)),
        discharge: l.discharge ? String(l.discharge).slice(0, 20) : null,
        symptoms: parseSymptoms(l.symptoms),
        bbt: parseBbt(l.bbt),
        notes: String(l.notes ?? '').slice(0, 500),
      });
      counts.logs++;
    }

    for (const s of source.share_links) {
      const uid = resolveUser(s.user_id);
      if (!uid || !s.token) continue;
      const existing = await tx.select().from(shareLinks).where(eq(shareLinks.userId, uid)).limit(1);
      if (existing.length) { counts.skipped++; continue; }
      const createdAt = parseDate(s.created_at);
      const revokedAt = parseDate(s.revoked_at);
      await tx.insert(shareLinks).values({
        userId: uid,
        token: s.token,
        ...(createdAt ? { createdAt } : {}),
        revokedAt: revokedAt ?? null,
      });
      counts.shares++;
    }

    if (dataNeedsUser) {
      throw new Error('Some legacy rows have no user. Create the user first, or pass --user-email=you@example.com.');
    }
  });

  console.log(
    `Migrated: users=${counts.users}, profiles=${counts.profiles}, periods=${counts.periods}, ` +
    `logs=${counts.logs}, share_links=${counts.shares}, skipped=${counts.skipped}`
  );
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
