# FloTracker → Vercel Migration Design

> Target stack: **Next.js (App Router) + TypeScript + Tailwind CSS + Vercel Postgres (Neon) + Drizzle ORM**, deployed on **Vercel**.
>
> Current app: PHP 8 + PDO (MySQL in prod, SQLite in dev), server-rendered shell + vanilla JS SPA (`assets/app.js`), session/PIN auth, partner share links, CSV export.

---

## 1. Goals & non-goals

**Goals**
- Host on Vercel with managed Postgres — no cPanel/Byethost, no PHP runtime.
- Keep the product identical: Today / Calendar / Insights / Settings tabs, cycle ring, daily logging, predictions, partner sharing, CSV export.
- Keep all existing data — one-time migration script from the current DB.
- Keep it cheap and simple: server components + server actions where possible, minimal client JS.

**Non-goals (this phase)**
- Offline PWA / service worker (can revisit later).
- Medical disclaimer changes, new prediction models.
- Multi-user collaboration — still one account per person.

---

## 2. Stack choices

| Concern | Choice | Why |
|---|---|---|
| Framework | **Next.js 15 (App Router) + TypeScript** | Vercel-native, server components, route handlers. |
| Styling | **Tailwind CSS** | Replaces `assets/app.css` tokens + Bootstrap utilities. Design tokens ported 1:1. |
| Database | **Vercel Postgres (Neon serverless Postgres)** | Managed, `POSTGRES_URL` env var, pooled connections for serverless. |
| ORM | **Drizzle ORM** | Lightweight, SQL-first, TypeScript types generated from schema, no codegen step needed at runtime. (Prisma is a fine alternative if preferred.) |
| Auth | **Auth.js (next-auth v5) Credentials provider** | Email + password with bcrypt hashing — direct port of `lib/auth.php` (`register_user`, `attempt_login`). Session = JWT cookie. Replaces PHP sessions and the legacy PIN mode (PIN mode can be kept as a dev-only fallback or dropped). |
| Validation | **zod** | Replaces the ad-hoc `is_date`, `max(0,min(4,…))` guards in `api.php`. |
| CSV export | Route handler streaming CSV | Direct port of `api.php?r=export`. |
| Fonts | `next/font/google` — Fraunces + Inter | Same type pairing. |

**Env vars on Vercel:**
```
POSTGRES_URL          # from Vercel Postgres integration
AUTH_SECRET           # next-auth secret
AUTH_URL              # https://<app>.vercel.app
DATABASE_URL          # alias some templates expect (set = POSTGRES_URL if needed)
```

---

## 3. Data model (Postgres)

Same five tables, cleaned up with real foreign keys, UUIDs optional — keep `bigint`/`serial` ids to make data migration trivial.

```sql
-- migrations/0001_init.sql (managed by drizzle-kit push / migrate)

CREATE TABLE users (
    id            BIGSERIAL PRIMARY KEY,
    display_name  VARCHAR(80)  NOT NULL,
    email         VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    timezone      VARCHAR(64)  NOT NULL DEFAULT 'Africa/Johannesburg',
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE profiles (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT       NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    name       VARCHAR(60)  NOT NULL DEFAULT 'You',
    cycle_len  SMALLINT     NOT NULL DEFAULT 28,   -- CHECK 18..60 enforced in app (zod)
    period_len SMALLINT     NOT NULL DEFAULT 5,    -- CHECK 1..14
    luteal_len SMALLINT     NOT NULL DEFAULT 14    -- CHECK 8..18
);

CREATE TABLE periods (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_date DATE         NOT NULL,
    end_date   DATE,                              -- NULL while ongoing
    INDEX idx_periods_user_start (user_id, start_date)
);

CREATE TABLE day_logs (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    log_date   DATE         NOT NULL,
    flow       SMALLINT     NOT NULL DEFAULT 0,   -- 0..4
    mood       VARCHAR(20),
    pain       SMALLINT,                          -- 0..3
    discharge  VARCHAR(20),
    symptoms   JSONB        NOT NULL DEFAULT '[]'::jsonb,  -- was TEXT holding JSON; jsonb is better in PG
    bbt        NUMERIC(4,2),
    notes      VARCHAR(500),
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    UNIQUE (user_id, log_date)
);

CREATE TABLE share_links (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT       NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    token      VARCHAR(64)  NOT NULL UNIQUE,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ
);
```

Notes:
- `user_id` moves from implicit/`DEFAULT 1` to a required FK — every query is scoped by the session user, same as current `api.php` already does via `current_uid()`.
- `symptoms` becomes `jsonb` (native array ops, still serialized the same way for CSV).
- CHECK constraints for `flow`, `pain`, and profile lengths can live in the DB **or** in zod — recommend zod only, to keep parity with the PHP validation bounds and allow identical error messages.
- Dates stay `DATE` → Drizzle maps to `date` columns; store as `'YYYY-MM-DD'` strings like today.

---

## 4. Project structure

```
flo-tracker/                        # new Next.js app (can live in this repo as ./web or a fresh repo)
├── app/
│   ├── layout.tsx                  # fonts (Fraunces/Inter), theme-color meta, manifest link
│   ├── page.tsx                    # server component: auth gate → renders <AppShell/>
│   ├── login/page.tsx              # credentials sign-in form
│   ├── register/page.tsx           # sign-up form (port of register.php)
│   ├── share/[token]/page.tsx      # public read-only partner view (port of share.php)
│   ├── api/
│   │   └── export/route.ts         # GET → streams CSV (port of api.php?r=export)
│   ├── (app)/                      # authenticated route group
│   │   ├── today/page.tsx          # or single-page tab shell — see §5.1
│   │   ├── calendar/page.tsx
│   │   ├── insights/page.tsx
│   │   └── settings/page.tsx
│   └── globals.css                 # Tailwind + design tokens (§6)
├── components/
│   ├── CycleRing.tsx               # SVG ring — port of ring() in app.js / share.php
│   ├── DayCell.tsx                 # calendar day button w/ period/predicted/fertile states
│   ├── LogSheet.tsx                # bottom-sheet day log form (flow, mood, pain, symptoms, discharge, BBT, notes)
│   ├── TabBar.tsx                  # Today · Calendar · Insights · Settings
│   ├── SharePanel.tsx              # create / copy / regenerate / revoke partner link
│   └── ui/                         # small primitives (Card, Chip, Field) replacing Bootstrap classes
├── lib/
│   ├── db.ts                       # Drizzle client (postgres-js, pooled)
│   ├── schema.ts                   # Drizzle schema mirroring §3
│   ├── auth.ts                     # Auth.js config (credentials provider, bcrypt)
│   ├── session.ts                  # getCurrentUser() helper → user row or redirect
│   ├── predict.ts                  # port of lib/predict.php → pure TS functions + unit tests
│   ├── dates.ts                    # today(), addDays(), daysBetween() helpers
│   └── actions.ts                  # server actions (see §5.2)
├── drizzle/                        # generated migrations
├── tests/                          # vitest — port of tests/predict_test.php
├── drizzle.config.ts
├── next.config.ts
├── tailwind.config.ts
├── .env.local                      # POSTGRES_URL, AUTH_SECRET (git-ignored)
└── middleware.ts                   # protect (app) routes; allow /share/*, /login, /register
```

---

## 5. Implementation plan

### 5.1 Routing decision — pick one

**Option A (recommended): one app page with client-side tabs** — mirrors today's SPA exactly.
- `app/(app)/page.tsx` is a server component that loads `state` once (profile, periods, logs, prediction) and passes it to a client `<TrackerApp>` that switches Today/Calendar/Insights/Settings and opens the log sheet.
- Mutations are **server actions**; each action calls `revalidatePath('/')` and returns fresh state — same "save → reload state" flow as `app.js`.

**Option B: four real routes** (`/today`, `/calendar`, …) sharing a layout with `<TabBar/>`.
- More idiomatic Next.js, better deep-linking, slightly more code. Data fetching duplicated or via a shared server helper.

Either works; **Option A is the lowest-risk port** of the existing UX. Start with A, split into routes later if desired.

### 5.2 API → Server Actions mapping

`api.php` endpoints become server actions in `lib/actions.ts` (all `use server`, all scoped to `session.user.id`):

| `api.php?r=` | Server action | Notes |
|---|---|---|
| `state` | `getState()` — not an action; called in the server component | Returns `{ profile, periods, logs (last 400 days), prediction, today, share }` |
| `period_start` | `startPeriod(date)` | insert if not exists for user |
| `period_end` | `endPeriod(id, date)` | verify ownership, then update |
| `period_delete` | `deletePeriod(id)` | verify ownership, then delete |
| `log` | `saveLog(input)` | zod-validated upsert on `(user_id, log_date)`; calls `attachFlowToPeriod` in a transaction |
| `log_delete` | `deleteLog(date)` | delete by `(user_id, log_date)` |
| `profile` | `saveProfile(input)` | upsert profile row for user |
| `share_create` | `createShareLink()` | rotate token (`crypto.randomBytes(24).toString('hex')`), clear `revoked_at` |
| `share_revoke` | `revokeShareLink()` | stamp `revoked_at` |
| `export` | `app/api/export/route.ts` GET | streams CSV; auth-checked |

Business logic ports:
- `attach_flow_to_period()` → `lib/periods.ts` — identical algorithm: extend open period if date within `end+2` days, else insert new period. Wrap `saveLog` + `attachFlowToPeriod` in a `db.transaction`.
- `predict()` → `lib/predict.ts` — pure function, ~60 lines, direct port. Runs server-side in `getState()` and in `/share/[token]`.
- `share.php` → `app/share/[token]/page.tsx` — server component; validate token format `/^[a-f0-9]{48}$/`, look up non-revoked link, render the same read-only summary (cycle day ring, countdown, fertile window, stats, disclaimer). Set `robots: noindex`.
- `register.php` / `login.php` → Next pages using Auth.js `signIn`/`signUp` actions. Keep the password-strength hint and validation messages.

### 5.3 Prediction engine port

`lib/predict.ts` is a line-for-line port of `lib/predict.php`:

```ts
export function predict(periods: Period[], profile: Profile): Prediction { ... }
// helpers: today(), addDays(d, n), daysBetween(a, b) — all UTC-safe, 'YYYY-MM-DD' strings
```

- Keep the same rules: gaps 18–60 days, last 6 cycles averaged, luteal-based ovulation, 3 projected cycles, confidence = high/medium/low.
- Port `tests/predict_test.php` → `tests/predict.test.ts` (vitest). Same fixtures, same assertions.

### 5.4 Auth details

- Credentials provider: `authorize()` does `SELECT … WHERE email = $1`, `bcrypt.compare(password, hash)`. Register action hashes with `bcrypt.hash(pw, 12)` — matches current `PASSWORD_BCRYPT` cost 12.
- Session strategy: JWT (default for Auth.js v5) — no DB session table needed.
- `middleware.ts` protects everything except `/login`, `/register`, `/share/*`, `/api/auth/*`.
- Legacy PIN mode: drop it, or keep a `DEV_PIN` env check in `authorize()` for local single-user use. Recommend dropping — user accounts already exist.
- CSRF: handled by Auth.js/Next server actions; no manual tokens needed (the PHP `csrf_field`/`csrf_verify` go away).

### 5.5 Data migration (one-time)

Script `scripts/migrate-from-php.ts` (run locally, `tsx`):
1. Connect to the old MySQL DB (or export from SQLite `data/cycle.sqlite` — that file is the dev DB and may hold real data; check before assuming prod data is in MySQL).
2. For each `users` row → insert into new `users` (keep same `id` via explicit insert or map old→new ids; simplest: `setval` sequences or insert with explicit ids since tables are fresh).
3. Copy `profiles`, `periods`, `day_logs` (parse `symptoms` TEXT → jsonb array), `share_links` preserving tokens so existing partner URLs keep working (optional — tokens may be regenerated anyway).
4. `password_hash` values are standard bcrypt — copy verbatim, passwords keep working.

Also provide `pg_dump`-free alternative: a small admin page or `npm run migrate` that reads a CSV/JSON export if direct DB access isn't available.

### 5.6 Rollout steps

1. `npx create-next-app` (TS, Tailwind, App Router, src dir optional).
2. Add Drizzle + `postgres` (postgres.js) driver; write `schema.ts`; `drizzle-kit push` to Vercel Postgres.
3. Auth.js credentials provider; login/register pages.
4. Port `predict.ts` + tests first (pure logic, zero deps).
5. Build `getState()` + the four views + `LogSheet` + server actions.
6. Port share page + export route.
7. Design tokens → Tailwind theme (colors, Fraunces/Inter via `next/font`).
8. `vercel` deploy; run migration script against prod DB; smoke-test all flows; keep PHP app live until verified, then point DNS / archive.

---

## 6. Design system port (Tailwind tokens)

From `assets/app.css` / `MPHO_CYCLE_TRACKER.md` §3:

```ts
// tailwind.config.ts theme.extend.colors
rose:    '#FFF4F6',   // page background
petal:   '#FFE1E9',
petal2:  '#F9C9D6',   // ring track, chip borders
berry:   '#D6336C',   // period / primary
berryDark:'#A61E4D',
plum:    '#3A1F3D',   // text (not black)
sky:     '#3F83F8',   // fertile window
skySoft: '#E2ECFF',
muted:   '#7A6A7E',
```

- `font-display: Fraunces` for headings + ring number; `font-sans: Inter` for UI.
- Keep: 480px max-width shell, bottom tab bar, `card-soft` → `rounded-3xl bg-white shadow-sm`, `tip` → petal card, SVG cycle ring component unchanged (same geometry: r=74, stroke 12, rotate −90).
- Calendar day states: `.period` (berry fill), `.predicted` (dashed berry border), `.fertile` (sky-soft fill), ovulation (solid sky).
- Accessibility kept: `aria-live`, ≥44px tap targets, visible focus rings (`focus-visible:ring-sky`).

---

## 7. What gets deleted after migration

- All `*.php`, `lib/`, `assets/app.js`, `assets/app.css`, `config.local.php`, `data/cycle.sqlite` (after export), `tests/predict_test.php`, `MPHO_CYCLE_TRACKER.md` (superseded by this doc — keep for history if desired).
- Keep: `assets/mpho.png` (favicon/app icon — move to `public/`), `manifest.json` → `app/manifest.ts`, `README.md` (update deploy URL).

---

## 8. Risks & notes

- **Vercel Postgres = Neon**: serverless, pauses on free tier (cold starts ~1s). Acceptable for a personal app; Pro tier or a direct Neon connection string removes pauses.
- **Serverless + transactions**: `attachFlowToPeriod` inside `db.transaction` is fine, but keep transactions short.
- **Time zones**: app pins `Africa/Johannesburg`. Use `date-fns`/`date-fns-tz` or plain UTC date math on `'YYYY-MM-DD'` strings — never `new Date()` for calendar days (JS `Date` parsing of `YYYY-MM-DD` is UTC, which is what we want).
- **Sensitive data**: health data — ensure `share/[token]` stays `noindex`, token stays 48-hex bearer secret, and consider Vercel's password protection or just relying on unguessable URLs as today.
- **phpMyAdmin → Drizzle**: schema is small; hand-porting is faster than any automated converter.
