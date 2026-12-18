# Flo Tracker — Mpho's Cycle

Private cycle tracker on Next.js (App Router) + TypeScript + Tailwind CSS + Drizzle ORM + Postgres (Neon / Vercel Postgres). This is the port of the PHP app in `old_project_files/`. See `VERCEL_MIGRATION.md` for the full design.

## Features

- Today, Calendar, Insights and Settings tabs on one page
- Cycle ring, phase tip, next-period countdown, fertile window
- Daily log: flow, mood, pain, symptoms, discharge, BBT, notes
- Predictions from logged periods (same rules and tests as the PHP app)
- Partner share link (read-only, `noindex`, revocable and rotatable)
- CSV export of day logs
- Email + password accounts (Auth.js credentials, bcrypt hashes)
- Superuser admin panel at `/admin`: manage users, profiles, periods, day logs, share links, passwords and roles

## Build phases

| Phase | Scope | Status |
|---|---|---|
| 0. Setup | Next.js + TypeScript + Tailwind, Drizzle, Auth.js, zod, vitest, configs | Done |
| 1. Data layer | Postgres schema (`src/lib/schema.ts`) and Drizzle client (`src/lib/db.ts`) | Done; schema pushed to Neon |
| 2. Logic + tests | Port `predict.ts`, `dates.ts`, `periods.ts`; port prediction tests | Done; 7 tests pass |
| 3. Auth | Login, register, session helper, route protection in `src/proxy.ts` | Done; register and sign-in checked against Neon |
| 4. Core app | Tabs, ring, calendar, log sheet, server actions scoped to session user | Done; page loads with live data; full smoke test open |
| 5. Share + export | `/share/[token]` page, share panel, `/api/export` CSV | Done; needs runtime check |
| 6. Migration | `scripts/migrate-from-php.ts` from old SQLite or JSON export | Done; needs a database |
| 7. Deploy + verify | Neon Postgres connected and schema pushed; Vercel deploy | Open |

## Setup

1. Install packages: `npm install`
2. Create a Postgres database (Neon or Vercel Postgres) and copy the connection string.
3. Create `.env.local`:

```bash
POSTGRES_URL=postgres://...
AUTH_SECRET=<random 32+ byte string, e.g. `openssl rand -base64 32`>
AUTH_URL=http://localhost:3000
```

4. Create the tables: `npm run db:push`
5. Start the app: `npm run dev` and open http://localhost:3000
6. Register an account on `/register`.

## Superuser and admin panel

The first account that registers becomes the superuser. You can also set `SUPERUSER_EMAIL` in `.env.local` to make that email a superuser when it registers. To promote an existing account:

```bash
npm run superuser -- --email=you@example.com
```

Sign in again after the change. A superuser sees **Open admin panel** in Settings and can open `/admin`. The admin panel lets a superuser:

- See counts of users, profiles, periods, logs and share links
- Search users and create new users
- Edit a user's account (name, email, role, password) and profile
- Add, edit and delete periods
- Add, edit and delete day logs
- Create or revoke a partner share link
- Delete a user and all their data
- Delete is blocked for your own account, and you cannot remove your own superuser role

## Migrate old data

The old PHP app stored data in MySQL (prod) or SQLite (`old_project_files/data/cycle.sqlite`).

SQLite source:

```bash
npm run db:migrate-old
```

JSON source (export each table from phpMyAdmin into one JSON file):

```bash
npm run db:migrate-old -- --json=export.json --user-email=you@example.com
```

The script matches users by email. It copies bcrypt password hashes and share tokens unchanged, and skips rows that already exist. The legacy SQLite file currently has no users, periods or logs, only one profile row.

## Testing

Automated tests (no database needed):

```bash
npm test        # vitest unit tests
npm run check   # lint + typecheck + tests
```

Test files:
- `tests/predict.test.ts` — port of the PHP prediction tests (same fixtures)
- `tests/predict-edge.test.ts` — one period, odd gaps, confidence levels, late phase, standard deviation, input order
- `tests/dates.test.ts` — date math, month ends, leap years, timezone day
- `tests/periods.test.ts` — flow-to-period rules (extend, create, no change)
- `tests/csv.test.ts` — CSV header, nulls, quoting and symptom joining
- `tests/routes.test.ts` — which routes are public and which need login

Manual smoke test after you add `POSTGRES_URL` and run `npm run db:push`:
1. Register the first account and check that `/admin` opens from Settings.
2. Start a period, log a day with flow 3, and check the calendar and Insights.
3. End the period and check the countdown and predicted dates.
4. Create a share link and open it in a private window.
5. Download the CSV export and check the rows.
6. As admin: edit a user's profile, add a period, edit and delete a day log, reset a password, revoke a share link.
7. Sign in as a normal user and check that `/admin` redirects to `/`.

## Scripts

- `npm run dev` — dev server
- `npm run build` — production build
- `npm test` — vitest unit tests
- `npm run typecheck` — TypeScript check
- `npm run check` — lint, typecheck and tests together
- `npm run lint` — eslint
- `npm run db:push` — push Drizzle schema to Postgres
- `npm run db:migrate-old` — migrate old PHP data to Postgres
- `npm run superuser -- --email=...` — grant the superuser role to an existing account

## Deploy to Vercel

1. Push the repo to GitHub and import it in Vercel.
2. Add the Vercel Postgres (Neon) integration and set `POSTGRES_URL`, `AUTH_SECRET`, `AUTH_URL` in project env vars.
3. Run `npm run db:push` against the production database.
4. Run the migration script against the production database.
5. Deploy, then smoke-test register, login, log a day, start/end a period, share link, and CSV export.
