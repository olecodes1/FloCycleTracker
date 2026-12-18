import { notFound } from 'next/navigation';
import { db, users, profiles, periods, shareLinks } from '@/lib/db';
import { eq, and } from 'drizzle-orm';
import { predict } from '@/lib/predict';
import Link from 'next/link';

export const metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const PHASES: Record<string, string> = {
  menstrual: 'On her period',
  follicular: 'Follicular phase',
  fertile: 'Fertile window',
  ovulation: 'Ovulation day',
  luteal: 'Luteal phase',
  late: 'Period is late',
};

function fmtShort(d: string) {
  return new Date(d + 'T00:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
}

function fmtLong() {
  return new Intl.DateTimeFormat('en-ZA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Johannesburg',
  }).format(new Date());
}

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{48}$/.test(token)) notFound();

  const linkRows = await db.select().from(shareLinks).where(and(eq(shareLinks.token, token))).limit(1);
  const link = linkRows[0];
  if (!link || link.revokedAt) notFound();

  const userRows = await db.select().from(users).where(eq(users.id, link.userId)).limit(1);
  const user = userRows[0];
  if (!user) notFound();

  const profileRows = await db.select().from(profiles).where(eq(profiles.userId, user.id)).limit(1);
  const profile = profileRows[0] ?? { name: user.displayName, cycleLen: 28, periodLen: 5, lutealLen: 14 };
  const periodRows = await db.select().from(periods).where(eq(periods.userId, user.id)).orderBy(periods.startDate);
  const P = predict(
    periodRows.map((p) => ({ start_date: p.startDate, end_date: p.endDate })),
    { cycle_len: profile.cycleLen ?? 28, period_len: profile.periodLen ?? 5, luteal_len: profile.lutealLen ?? 14 }
  );

  const name = profile.name ?? user.displayName;
  const dateLine = fmtLong();

  if (P.ready) {
    // cycle ring svg
    const r = 74, c = 2 * Math.PI * r;
    const day = P.cycle_day ?? 1;
    const len = P.cycle_len ?? 28;
    const pct = Math.min(Math.max(day, 0) / len, 1);
    const phaseLabel = PHASES[P.phase ?? ''] ?? 'Cycle in progress';
    const u = P.days_until ?? 0;
    const c0 = P.cycles[0];

    return (
      <main className="shell">
        <p className="small muted text-center mb-0" style={{ letterSpacing: '.04em', textTransform: 'uppercase' }}>Partner view · read only</p>
        <h1 className="text-center mt-1">{name}&apos;s cycle</h1>
        <p className="muted text-center">{dateLine}</p>
        <svg viewBox="0 0 180 180" className="cycle-ring" role="img" aria-label={`Cycle day ${day}, ${phaseLabel}`}>
          <defs>
            <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FF8AB0" />
              <stop offset="55%" stopColor="#D6336C" />
              <stop offset="100%" stopColor="#7C3AED" />
            </linearGradient>
          </defs>
          <circle cx="90" cy="90" r="62" className="ring-core" />
          <circle cx="90" cy="90" r={r} className="ring-bg" />
          <circle cx="90" cy="90" r={r} className="ring-fg" strokeDasharray={`${(c * pct).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 90 90)" />
          <text x="90" y="88" className="ring-day">Day {day}</text>
          <text x="90" y="110" className="ring-sub">{phaseLabel}</text>
        </svg>
        <p className="headline">
          {u > 0 ? <>Next period in <b>{u}</b> day{u === 1 ? '' : 's'}</>
            : u === 0 ? <>Period expected <b>today</b></>
            : <>Period is <b>{-u}</b> day{u === -1 ? '' : 's'} late</>}
        </p>
        <p className="sub muted">Fertile window {fmtShort(c0.fertile_start)} to {fmtShort(c0.fertile_end)}</p>
        <section className="card-soft">
          <div className="stat"><span>Cycle length</span><b>{P.cycle_len} days</b></div>
          <div className="stat"><span>Period length</span><b>{P.period_len} days</b></div>
          <div className="stat"><span>Typical ovulation</span><b>{fmtShort(c0.ovulation)}</b></div>
        </section>
        <div className="tip">
          This is a shared, read-only view. It shows cycle estimates only — never logs,
          symptoms or notes. Predictions are estimates, not medical advice or birth control.
        </div>
        <p className="small muted text-center" style={{ marginTop: 26 }}>
          Shared via <Link href="/" style={{ color: 'var(--color-berry)' }}>Mpho&apos;s Cycle</Link>
        </p>
      </main>
    );
  }

  return (
    <main className="shell" style={{ paddingTop: 28 }}>
      <h1>{name}&apos;s cycle</h1>
      <p className="muted">{dateLine}</p>
      <section className="card-soft mt-3">
        <p className="m-0">Cycle tracking hasn&apos;t been set up yet, so there&apos;s nothing to show here yet.</p>
      </section>
      <p className="small muted text-center" style={{ marginTop: 26 }}>
        Shared via <Link href="/" style={{ color: 'var(--color-berry)' }}>Mpho&apos;s Cycle</Link>
      </p>
    </main>
  );
}
