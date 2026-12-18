'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { eq, and, sql } from 'drizzle-orm';
import { db, users, profiles, periods, dayLogs, shareLinks } from './db';
import { getCurrentUser } from './session';
import { predict } from './predict';
import { today, addDays } from './dates';
import { attachFlowToPeriod } from './periods';
import type { AppState } from './types';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (s: unknown) => typeof s === 'string' && dateRe.test(s);

export interface LogInput {
  log_date: string;
  flow?: number | string;
  mood?: string | null;
  pain?: number | string | null;
  discharge?: string | null;
  symptoms?: string[];
  bbt?: number | string | null;
  notes?: string | null;
}

export interface ProfileInput {
  name?: string;
  cycle_len?: number | string;
  period_len?: number | string;
  luteal_len?: number | string;
}

const logSchema = z.object({
  log_date: z.string().refine(isDate),
  flow: z.number().int().min(0).max(4).default(0),
  mood: z.string().max(20).nullable().optional(),
  pain: z.number().int().min(0).max(3).nullable().optional(),
  discharge: z.string().max(20).nullable().optional(),
  symptoms: z.array(z.string().max(30)).max(20).default([]),
  bbt: z.number().nullable().optional(),
  notes: z.string().max(500).optional(),
});

function toNum(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function getState(): Promise<AppState> {
  const user = await getCurrentUser();
  const uid = user.id;
  const profileRows = await db.select().from(profiles).where(eq(profiles.userId, uid)).limit(1);
  let profile = profileRows[0];
  if (!profile) {
    const inserted = await db.insert(profiles).values({ userId: uid, name: user.displayName || 'You' }).returning();
    profile = inserted[0];
  }
  const periodRows = await db.select().from(periods).where(eq(periods.userId, uid)).orderBy(periods.startDate);
  const logs = await db.select().from(dayLogs).where(eq(dayLogs.userId, uid)).orderBy(dayLogs.logDate);
  // filter last 400 days
  const cutoff = addDays(today(), -400);
  const filteredLogs = logs.filter((l) => l.logDate >= cutoff);
  const shareRows = await db.select().from(shareLinks).where(eq(shareLinks.userId, uid)).limit(1);
  const prediction = predict(
    periodRows.map((p) => ({ start_date: p.startDate, end_date: p.endDate })),
    { cycle_len: profile.cycleLen, period_len: profile.periodLen, luteal_len: profile.lutealLen }
  );
  return {
    role: user.role,
    profile: {
      id: profile.id,
      user_id: profile.userId,
      name: profile.name,
      cycle_len: profile.cycleLen,
      period_len: profile.periodLen,
      luteal_len: profile.lutealLen,
    },
    periods: periodRows.map((p) => ({ id: p.id, start_date: p.startDate, end_date: p.endDate })),
    logs: filteredLogs.map((l) => ({
      id: l.id,
      log_date: l.logDate,
      flow: l.flow,
      mood: l.mood,
      pain: l.pain,
      discharge: l.discharge,
      symptoms: Array.isArray(l.symptoms) ? l.symptoms.filter((s): s is string => typeof s === 'string') : [],
      bbt: l.bbt,
      notes: l.notes,
    })),
    prediction,
    today: today(),
    share: shareRows[0]
      ? {
          token: shareRows[0].token,
          revoked_at: shareRows[0].revokedAt ? shareRows[0].revokedAt.toISOString() : null,
          created_at: shareRows[0].createdAt ? shareRows[0].createdAt.toISOString() : null,
        }
      : null,
  };
}

export async function startPeriod(date: string) {
  const user = await getCurrentUser();
  if (!isDate(date)) throw new Error('Invalid date');
  const existing = await db.select().from(periods).where(and(eq(periods.userId, user.id), eq(periods.startDate, date))).limit(1);
  if (!existing.length) {
    await db.insert(periods).values({ userId: user.id, startDate: date, endDate: null });
  }
  revalidatePath('/');
  return { ok: true };
}

export async function endPeriod(id: number, date: string) {
  const user = await getCurrentUser();
  if (!isDate(date)) throw new Error('Invalid date');
  await db.update(periods).set({ endDate: date }).where(and(eq(periods.id, id), eq(periods.userId, user.id)));
  revalidatePath('/');
  return { ok: true };
}

export async function deletePeriod(id: number) {
  const user = await getCurrentUser();
  await db.delete(periods).where(and(eq(periods.id, id), eq(periods.userId, user.id)));
  revalidatePath('/');
  return { ok: true };
}

export async function saveLog(input: LogInput) {
  const user = await getCurrentUser();
  const flow = toNum(input.flow) ?? 0;
  const pain = toNum(input.pain);
  const bbt = toNum(input.bbt);
  const parsed = logSchema.parse({
    log_date: input.log_date,
    flow,
    mood: input.mood ?? null,
    pain,
    discharge: input.discharge ?? null,
    symptoms: Array.isArray(input.symptoms) ? input.symptoms : [],
    bbt,
    notes: input.notes ?? '',
  });
  const d = parsed.log_date;
  const sym = parsed.symptoms.map((x) => String(x).slice(0, 30)).slice(0, 20);
  // upsert
  const existing = await db.select().from(dayLogs).where(and(eq(dayLogs.userId, user.id), eq(dayLogs.logDate, d))).limit(1);
  const values = {
    userId: user.id,
    logDate: d,
    flow: Math.max(0, Math.min(4, parsed.flow)),
    mood: parsed.mood ? String(parsed.mood).slice(0, 20) : null,
    pain: parsed.pain == null ? null : Math.max(0, Math.min(3, parsed.pain)),
    discharge: parsed.discharge ? String(parsed.discharge).slice(0, 20) : null,
    symptoms: sym,
    bbt: parsed.bbt == null ? null : String(Math.round(parsed.bbt * 100) / 100),
    notes: String(parsed.notes ?? '').slice(0, 500),
  };
  await db.transaction(async (tx) => {
    if (existing.length) {
      await tx.update(dayLogs).set({
        flow: values.flow,
        mood: values.mood,
        pain: values.pain,
        discharge: values.discharge,
        symptoms: values.symptoms,
        bbt: values.bbt,
        notes: values.notes,
        updatedAt: new Date(),
      }).where(and(eq(dayLogs.userId, user.id), eq(dayLogs.logDate, d)));
    } else {
      await tx.insert(dayLogs).values(values);
    }
    if (values.flow > 0) {
      await attachFlowToPeriod(tx, user.id, d);
    }
  });
  revalidatePath('/');
  return { ok: true };
}

export async function deleteLog(date: string) {
  const user = await getCurrentUser();
  if (!isDate(date)) throw new Error('Invalid date');
  await db.delete(dayLogs).where(and(eq(dayLogs.userId, user.id), eq(dayLogs.logDate, date)));
  revalidatePath('/');
  return { ok: true };
}

export async function saveProfile(input: ProfileInput) {
  const user = await getCurrentUser();
  const name = String(input?.name ?? user.displayName ?? 'You').trim().slice(0, 60) || 'You';
  const cycleLen = Math.max(18, Math.min(60, Number(input?.cycle_len ?? 28)));
  const periodLen = Math.max(1, Math.min(14, Number(input?.period_len ?? 5)));
  const lutealLen = Math.max(8, Math.min(18, Number(input?.luteal_len ?? 14)));
  const existing = await db.select().from(profiles).where(eq(profiles.userId, user.id)).limit(1);
  if (existing.length) {
    await db.update(profiles).set({ name, cycleLen, periodLen, lutealLen }).where(eq(profiles.userId, user.id));
  } else {
    await db.insert(profiles).values({ userId: user.id, name, cycleLen, periodLen, lutealLen });
  }
  revalidatePath('/');
  return { ok: true };
}

export async function createShareLink() {
  const user = await getCurrentUser();
  const token = crypto.randomBytes(24).toString('hex');
  const existing = await db.select().from(shareLinks).where(eq(shareLinks.userId, user.id)).limit(1);
  if (existing.length) {
    await db.update(shareLinks).set({ token, revokedAt: null, createdAt: new Date() }).where(eq(shareLinks.userId, user.id));
  } else {
    await db.insert(shareLinks).values({ userId: user.id, token, revokedAt: null });
  }
  revalidatePath('/');
  return { ok: true, token };
}

export async function revokeShareLink() {
  const user = await getCurrentUser();
  await db.update(shareLinks).set({ revokedAt: new Date() }).where(eq(shareLinks.userId, user.id));
  revalidatePath('/');
  return { ok: true };
}

export interface RegisterResult {
  ok: boolean;
  error?: string;
}

export async function registerUser(input: { email: string; password: string; name?: string }): Promise<RegisterResult> {
  const email = String(input?.email ?? '').trim().toLowerCase();
  const password = String(input?.password ?? '');
  const name = String(input?.name ?? 'You').trim().slice(0, 60) || 'You';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Enter a valid email address.' };
  if (!password) return { ok: false, error: 'Enter a password.' };
  if (password.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };
  try {
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing.length) return { ok: false, error: 'This email is already registered. Sign in instead.' };
    // First account becomes superuser. SUPERUSER_EMAIL can also name the superuser.
    const superEmail = (process.env.SUPERUSER_EMAIL ?? '').trim().toLowerCase();
    const admins = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(eq(users.role, 'superadmin'));
    const role = superEmail && email === superEmail ? 'superadmin' : (admins[0]?.n ?? 0) === 0 ? 'superadmin' : 'user';
    const hash = await bcrypt.hash(password, 12);
    await db.transaction(async (tx) => {
      const inserted = await tx.insert(users).values({ displayName: name, email, passwordHash: hash, role }).returning({ id: users.id });
      await tx.insert(profiles).values({ userId: inserted[0].id, name });
    });
    return { ok: true };
  } catch (err: unknown) {
    console.error('[registerUser] failed:', err);
    const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
    const code = e?.code ?? e?.cause?.code;
    const message = `${e?.message ?? ''} ${e?.cause?.message ?? ''}`;
    if (code === '23505') return { ok: false, error: 'This email is already registered. Sign in instead.' };
    if (code === '42P01') return { ok: false, error: 'The database tables are missing. Run npm run db:push with the production database URL.' };
    if (!process.env.POSTGRES_URL && !process.env.DATABASE_URL) return { ok: false, error: 'The database is not configured. Set POSTGRES_URL in the hosting environment.' };
    if (code === '28P01' || code === '28000') return { ok: false, error: 'The database refused the sign-in. Check POSTGRES_URL in the hosting environment.' };
    if (code === '3D000') return { ok: false, error: 'The database was not found. Check POSTGRES_URL in the hosting environment.' };
    if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ETIMEDOUT' || code === 'ECONNRESET' || /connect/i.test(message)) {
      return { ok: false, error: 'Cannot reach the database. Check POSTGRES_URL and the database status.' };
    }
    return { ok: false, error: 'Could not create the account. Check the server logs and try again.' };
  }
}
