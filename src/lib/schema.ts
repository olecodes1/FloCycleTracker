import { pgTable, bigserial, bigint, varchar, timestamp, date, smallint, jsonb, numeric, index, unique } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  displayName: varchar('display_name', { length: 80 }).notNull(),
  email: varchar('email', { length: 254 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  role: varchar('role', { length: 20 }).notNull().default('user'), // 'user' | 'superadmin'
  timezone: varchar('timezone', { length: 64 }).notNull().default('Africa/Johannesburg'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const profiles = pgTable('profiles', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: bigint('user_id', { mode: 'number' }).notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 60 }).notNull().default('You'),
  cycleLen: smallint('cycle_len').notNull().default(28),
  periodLen: smallint('period_len').notNull().default(5),
  lutealLen: smallint('luteal_len').notNull().default(14),
});

export const periods = pgTable('periods', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: bigint('user_id', { mode: 'number' }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  startDate: date('start_date').notNull(),
  endDate: date('end_date'),
}, (t) => ({
  userIdx: index('idx_periods_user_start').on(t.userId, t.startDate),
}));

export const dayLogs = pgTable('day_logs', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: bigint('user_id', { mode: 'number' }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  logDate: date('log_date').notNull(),
  flow: smallint('flow').notNull().default(0),
  mood: varchar('mood', { length: 20 }),
  pain: smallint('pain'),
  discharge: varchar('discharge', { length: 20 }),
  symptoms: jsonb('symptoms').notNull().default([]),
  bbt: numeric('bbt', { precision: 4, scale: 2 }),
  notes: varchar('notes', { length: 500 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: unique('day_logs_user_date_uniq').on(t.userId, t.logDate),
}));

export const shareLinks = pgTable('share_links', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: bigint('user_id', { mode: 'number' }).notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  token: varchar('token', { length: 64 }).notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});
