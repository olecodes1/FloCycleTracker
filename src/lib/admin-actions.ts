'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { eq, and, ne } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { db, users, profiles, periods, dayLogs, shareLinks } from './db';
import { requireSuperuser } from './session';
import { attachFlowToPeriod } from './periods';

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (s: unknown): s is string => typeof s === 'string' && dateRe.test(s);

function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === 'string' ? v.trim() : '';
}

function num(fd: FormData, key: string): number | null {
  const s = str(fd, key);
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function back(userId: number, message: string, kind: 'notice' | 'error' = 'notice'): never {
  redirect(`/admin/users/${userId}?${kind}=${encodeURIComponent(message)}`);
}

async function assertExists(userId: number) {
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!rows[0]) redirect('/admin/users?error=User+not+found');
  return rows[0];
}

function touchAdmin(userId?: number) {
  revalidatePath('/admin');
  revalidatePath('/admin/users');
  if (userId !== undefined) revalidatePath(`/admin/users/${userId}`);
}

export async function adminCreateUser(formData: FormData) {
  await requireSuperuser();
  const name = str(formData, 'name').slice(0, 80) || 'You';
  const email = str(formData, 'email').toLowerCase();
  const password = str(formData, 'password');
  const role = str(formData, 'role') === 'superadmin' ? 'superadmin' : 'user';
  if (!email || !email.includes('@')) redirect('/admin/users?error=' + encodeURIComponent('Enter a valid email'));
  if (password.length < 6) redirect('/admin/users?error=' + encodeURIComponent('Password must be at least 6 characters'));
  const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing.length) redirect('/admin/users?error=' + encodeURIComponent('Email already registered'));
  const hash = await bcrypt.hash(password, 12);
  const inserted = await db.insert(users).values({ displayName: name, email, passwordHash: hash, role }).returning();
  const user = inserted[0];
  await db.insert(profiles).values({ userId: user.id, name }).onConflictDoNothing();
  touchAdmin();
  redirect(`/admin/users/${user.id}?notice=${encodeURIComponent('User created')}`);
}

export async function adminUpdateAccount(userId: number, formData: FormData) {
  const me = await requireSuperuser();
  await assertExists(userId);
  const displayName = str(formData, 'display_name').slice(0, 80) || 'You';
  const email = str(formData, 'email').toLowerCase();
  const role = str(formData, 'role') === 'superadmin' ? 'superadmin' : 'user';
  const newPassword = str(formData, 'new_password');
  if (!email || !email.includes('@')) back(userId, 'Enter a valid email', 'error');
  if (userId === me.id && role !== 'superadmin') back(userId, 'You cannot remove your own superuser role', 'error');
  const clash = await db.select().from(users).where(and(eq(users.email, email), ne(users.id, userId))).limit(1);
  if (clash.length) back(userId, 'That email is used by another account', 'error');
  if (newPassword && newPassword.length < 6) back(userId, 'New password must be at least 6 characters', 'error');

  const update: { displayName: string; email: string; role: string; updatedAt: Date; passwordHash?: string } = {
    displayName,
    email,
    role,
    updatedAt: new Date(),
  };
  if (newPassword) update.passwordHash = await bcrypt.hash(newPassword, 12);
  await db.update(users).set(update).where(eq(users.id, userId));
  touchAdmin(userId);
  back(userId, 'Account updated' + (newPassword ? ' — password changed' : ''));
}

export async function adminDeleteUser(userId: number) {
  const me = await requireSuperuser();
  if (userId === me.id) redirect('/admin/users?error=' + encodeURIComponent('You cannot delete your own account here'));
  await assertExists(userId);
  await db.delete(users).where(eq(users.id, userId));
  touchAdmin();
  redirect('/admin/users?notice=' + encodeURIComponent('User deleted'));
}

export async function adminSaveProfile(userId: number, formData: FormData) {
  await requireSuperuser();
  await assertExists(userId);
  const name = str(formData, 'name').slice(0, 60) || 'You';
  const cycleLen = Math.max(18, Math.min(60, Number(str(formData, 'cycle_len')) || 28));
  const periodLen = Math.max(1, Math.min(14, Number(str(formData, 'period_len')) || 5));
  const lutealLen = Math.max(8, Math.min(18, Number(str(formData, 'luteal_len')) || 14));
  const existing = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (existing.length) {
    await db.update(profiles).set({ name, cycleLen, periodLen, lutealLen }).where(eq(profiles.userId, userId));
  } else {
    await db.insert(profiles).values({ userId, name, cycleLen, periodLen, lutealLen });
  }
  touchAdmin(userId);
  back(userId, 'Profile saved');
}

export async function adminAddPeriod(userId: number, formData: FormData) {
  await requireSuperuser();
  await assertExists(userId);
  const startDate = str(formData, 'start_date');
  const endDate = str(formData, 'end_date') || null;
  if (!isDate(startDate)) back(userId, 'Enter a valid start date', 'error');
  if (endDate && !isDate(endDate)) back(userId, 'Enter a valid end date', 'error');
  if (endDate && endDate < startDate) back(userId, 'End date must be on or after the start date', 'error');
  const dup = await db.select().from(periods).where(and(eq(periods.userId, userId), eq(periods.startDate, startDate))).limit(1);
  if (dup.length) back(userId, 'A period already starts on that date', 'error');
  await db.insert(periods).values({ userId, startDate, endDate });
  touchAdmin(userId);
  back(userId, 'Period added');
}

export async function adminUpdatePeriod(userId: number, formData: FormData) {
  await requireSuperuser();
  await assertExists(userId);
  const id = Number(str(formData, 'period_id'));
  const startDate = str(formData, 'start_date');
  const endDate = str(formData, 'end_date') || null;
  if (!Number.isFinite(id) || id <= 0) back(userId, 'Invalid period', 'error');
  if (!isDate(startDate)) back(userId, 'Enter a valid start date', 'error');
  if (endDate && !isDate(endDate)) back(userId, 'Enter a valid end date', 'error');
  if (endDate && endDate < startDate) back(userId, 'End date must be on or after the start date', 'error');
  await db.update(periods).set({ startDate, endDate }).where(and(eq(periods.id, id), eq(periods.userId, userId)));
  touchAdmin(userId);
  back(userId, 'Period updated');
}

export async function adminDeletePeriod(userId: number, formData: FormData) {
  await requireSuperuser();
  const id = Number(str(formData, 'period_id'));
  if (Number.isFinite(id) && id > 0) {
    await db.delete(periods).where(and(eq(periods.id, id), eq(periods.userId, userId)));
  }
  touchAdmin(userId);
  back(userId, 'Period deleted');
}

export async function adminSaveLog(userId: number, formData: FormData) {
  await requireSuperuser();
  await assertExists(userId);
  const logDate = str(formData, 'log_date');
  if (!isDate(logDate)) back(userId, 'Enter a valid date', 'error');
  const flow = Math.max(0, Math.min(4, Number(str(formData, 'flow')) || 0));
  const mood = str(formData, 'mood') || null;
  const painRaw = num(formData, 'pain');
  const pain = painRaw === null ? null : Math.max(0, Math.min(3, painRaw));
  const discharge = str(formData, 'discharge') || null;
  const symptoms = formData.getAll('symptoms').filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 30)).slice(0, 20);
  const bbtRaw = num(formData, 'bbt');
  const bbt = bbtRaw === null ? null : String(Math.round(bbtRaw * 100) / 100);
  const notes = str(formData, 'notes').slice(0, 500);
  const values = {
    userId,
    logDate,
    flow,
    mood: mood ? mood.slice(0, 20) : null,
    pain,
    discharge: discharge ? discharge.slice(0, 20) : null,
    symptoms,
    bbt,
    notes,
  };
  const existing = await db.select().from(dayLogs).where(and(eq(dayLogs.userId, userId), eq(dayLogs.logDate, logDate))).limit(1);
  await db.transaction(async (tx) => {
    if (existing.length) {
      await tx.update(dayLogs).set({ ...values, updatedAt: new Date() }).where(and(eq(dayLogs.userId, userId), eq(dayLogs.logDate, logDate)));
    } else {
      await tx.insert(dayLogs).values(values);
    }
    if (flow > 0) await attachFlowToPeriod(tx, userId, logDate);
  });
  touchAdmin(userId);
  back(userId, 'Day log saved');
}

export async function adminDeleteLog(userId: number, formData: FormData) {
  await requireSuperuser();
  const logDate = str(formData, 'log_date');
  if (isDate(logDate)) {
    await db.delete(dayLogs).where(and(eq(dayLogs.userId, userId), eq(dayLogs.logDate, logDate)));
  }
  touchAdmin(userId);
  back(userId, 'Day log deleted');
}

export async function adminCreateShare(userId: number) {
  await requireSuperuser();
  await assertExists(userId);
  const token = crypto.randomBytes(24).toString('hex');
  const existing = await db.select().from(shareLinks).where(eq(shareLinks.userId, userId)).limit(1);
  if (existing.length) {
    await db.update(shareLinks).set({ token, revokedAt: null, createdAt: new Date() }).where(eq(shareLinks.userId, userId));
  } else {
    await db.insert(shareLinks).values({ userId, token, revokedAt: null });
  }
  touchAdmin(userId);
  back(userId, 'Share link created');
}

export async function adminRevokeShare(userId: number) {
  await requireSuperuser();
  await db.update(shareLinks).set({ revokedAt: new Date() }).where(eq(shareLinks.userId, userId));
  touchAdmin(userId);
  back(userId, 'Share link revoked');
}
