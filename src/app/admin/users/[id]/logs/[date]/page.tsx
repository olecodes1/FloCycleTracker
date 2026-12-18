import { notFound } from 'next/navigation';
import Link from 'next/link';
import { eq, and } from 'drizzle-orm';
import { db, users, dayLogs } from '@/lib/db';
import { requireSuperuser } from '@/lib/session';
import { adminSaveLog, adminDeleteLog } from '@/lib/admin-actions';

export const dynamic = 'force-dynamic';

const FLOW: [number, string][] = [[0, 'None'], [1, 'Spotting'], [2, 'Light'], [3, 'Medium'], [4, 'Heavy']];
const MOOD: [string, string][] = [['', '—'], ['happy', 'Happy'], ['calm', 'Calm'], ['sad', 'Sad'], ['irritable', 'Irritable'], ['anxious', 'Anxious'], ['tired', 'Tired']];
const PAIN: [string, string][] = [['', '—'], ['0', 'None'], ['1', 'Mild'], ['2', 'Moderate'], ['3', 'Severe']];
const DISC: [string, string][] = [['', '—'], ['none', 'None'], ['dry', 'Dry'], ['sticky', 'Sticky'], ['creamy', 'Creamy'], ['eggwhite', 'Egg-white'], ['watery', 'Watery']];
const SYMP: [string, string][] = [['cramps', 'Cramps'], ['headache', 'Headache'], ['bloating', 'Bloating'], ['fatigue', 'Fatigue'], ['backache', 'Backache'], ['cravings', 'Cravings'], ['acne', 'Acne'], ['tender_breasts', 'Tender breasts'], ['nausea', 'Nausea'], ['insomnia', 'Poor sleep']];
const dateRe = /^\d{4}-\d{2}-\d{2}$/;

export default async function AdminLogPage({
  params,
}: {
  params: Promise<{ id: string; date: string }>;
}) {
  await requireSuperuser();
  const { id, date } = await params;
  const userId = Number(id);
  if (!Number.isInteger(userId) || userId <= 0) notFound();
  const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const target = userRows[0];
  if (!target) notFound();

  const isNew = date === 'new';
  if (!isNew && !dateRe.test(date)) notFound();

  let log: typeof dayLogs.$inferSelect | undefined;
  if (!isNew) {
    const rows = await db.select().from(dayLogs).where(and(eq(dayLogs.userId, userId), eq(dayLogs.logDate, date))).limit(1);
    log = rows[0];
  }
  const existingSymptoms = Array.isArray(log?.symptoms) ? log.symptoms.filter((s): s is string => typeof s === 'string') : [];

  return (
    <div>
      <p className="small"><Link href={`/admin/users/${target.id}`}>&larr; {target.displayName}</Link></p>
      <h1>{isNew ? 'Add day log' : 'Edit day log'}</h1>
      <p className="muted">{target.email}</p>

      <section className="card-soft mt-3">
        <form action={adminSaveLog.bind(null, target.id)}>
          <label className="field-label" htmlFor="log_date">Date</label>
          <input id="log_date" name="log_date" type="date" className="form-control mb-3" defaultValue={isNew ? '' : date} required />

          <label className="field-label" htmlFor="flow">Flow</label>
          <select id="flow" name="flow" className="form-control mb-3" defaultValue={String(log?.flow ?? 0)}>
            {FLOW.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>

          <label className="field-label" htmlFor="mood">Mood</label>
          <select id="mood" name="mood" className="form-control mb-3" defaultValue={log?.mood ?? ''}>
            {MOOD.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>

          <label className="field-label" htmlFor="pain">Pain</label>
          <select id="pain" name="pain" className="form-control mb-3" defaultValue={log?.pain == null ? '' : String(log.pain)}>
            {PAIN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>

          <label className="field-label" htmlFor="discharge">Discharge</label>
          <select id="discharge" name="discharge" className="form-control mb-3" defaultValue={log?.discharge ?? ''}>
            {DISC.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>

          <span className="field-label">Symptoms</span>
          <div className="mb-3">
            {SYMP.map(([v, l]) => (
              <label key={v} className="admin-check">
                <input type="checkbox" name="symptoms" value={v} defaultChecked={existingSymptoms.includes(v)} />
                {l}
              </label>
            ))}
          </div>

          <label className="field-label" htmlFor="bbt">Temperature (°C)</label>
          <input id="bbt" name="bbt" type="number" step="0.01" min={34} max={40} className="form-control mb-3" defaultValue={log?.bbt ?? ''} />

          <label className="field-label" htmlFor="notes">Notes</label>
          <textarea id="notes" name="notes" className="form-control mb-3" rows={3} maxLength={500} defaultValue={log?.notes ?? ''} />

          <button className="btn btn-berry w-100" type="submit">Save day</button>
        </form>

        {log ? (
          <form action={adminDeleteLog.bind(null, target.id)} style={{ marginTop: 10 }}>
            <input type="hidden" name="log_date" value={log.logDate} />
            <button className="btn btn-ghost w-100" type="submit">Delete this day log</button>
          </form>
        ) : null}
      </section>
    </div>
  );
}
