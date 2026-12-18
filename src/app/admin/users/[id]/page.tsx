import { notFound } from 'next/navigation';
import Link from 'next/link';
import { eq, desc } from 'drizzle-orm';
import { db, users, profiles, periods, dayLogs, shareLinks } from '@/lib/db';
import { requireSuperuser } from '@/lib/session';
import {
  adminUpdateAccount,
  adminDeleteUser,
  adminSaveProfile,
  adminAddPeriod,
  adminUpdatePeriod,
  adminDeletePeriod,
  adminCreateShare,
  adminRevokeShare,
} from '@/lib/admin-actions';

export const dynamic = 'force-dynamic';

export default async function AdminUserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const me = await requireSuperuser();
  const { id } = await params;
  const { notice, error } = await searchParams;
  const userId = Number(id);
  if (!Number.isInteger(userId) || userId <= 0) notFound();

  const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const target = userRows[0];
  if (!target) notFound();

  const profileRows = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  const profile = profileRows[0];
  const periodRows = await db.select().from(periods).where(eq(periods.userId, userId)).orderBy(desc(periods.startDate));
  const logRows = await db.select().from(dayLogs).where(eq(dayLogs.userId, userId)).orderBy(desc(dayLogs.logDate)).limit(200);
  const shareRows = await db.select().from(shareLinks).where(eq(shareLinks.userId, userId)).limit(1);
  const share = shareRows[0];
  const activeShare = share && !share.revokedAt ? share : null;

  return (
    <div>
      <p className="small"><Link href="/admin/users">&larr; All users</Link></p>
      <h1>{target.displayName}</h1>
      <p className="muted">{target.email}</p>
      {error ? <div className="alert alert-error" role="alert">{error}</div> : null}
      {notice ? <div className="alert alert-notice" role="status">{notice}</div> : null}

      <section className="card-soft">
        <h2 className="h6">Account</h2>
        <form action={adminUpdateAccount.bind(null, target.id)}>
          <label className="field-label" htmlFor="display_name">Display name</label>
          <input id="display_name" name="display_name" className="form-control mb-3" defaultValue={target.displayName} />
          <label className="field-label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" className="form-control mb-3" defaultValue={target.email} required />
          <label className="field-label" htmlFor="role">Role</label>
          <select id="role" name="role" className="form-control mb-3" defaultValue={target.role}>
            <option value="user">User</option>
            <option value="superadmin">Superuser</option>
          </select>
          <label className="field-label" htmlFor="new_password">New password (leave blank to keep)</label>
          <input id="new_password" name="new_password" type="password" className="form-control mb-3" minLength={6} autoComplete="new-password" />
          <button className="btn btn-berry w-100" type="submit">Save account</button>
        </form>
      </section>

      <section className="card-soft">
        <h2 className="h6">Profile</h2>
        <form action={adminSaveProfile.bind(null, target.id)}>
          <label className="field-label" htmlFor="p-name">Name</label>
          <input id="p-name" name="name" className="form-control mb-3" defaultValue={profile?.name ?? target.displayName} />
          <div className="admin-grid mb-3">
            <div>
              <label className="field-label" htmlFor="cycle_len">Cycle length</label>
              <input id="cycle_len" name="cycle_len" type="number" min={18} max={60} className="form-control" defaultValue={profile?.cycleLen ?? 28} />
            </div>
            <div>
              <label className="field-label" htmlFor="period_len">Period length</label>
              <input id="period_len" name="period_len" type="number" min={1} max={14} className="form-control" defaultValue={profile?.periodLen ?? 5} />
            </div>
          </div>
          <label className="field-label" htmlFor="luteal_len">Luteal phase length</label>
          <input id="luteal_len" name="luteal_len" type="number" min={8} max={18} className="form-control mb-3" defaultValue={profile?.lutealLen ?? 14} />
          <button className="btn btn-berry w-100" type="submit">Save profile</button>
        </form>
      </section>

      <section className="card-soft">
        <h2 className="h6">Periods ({periodRows.length})</h2>
        {periodRows.length === 0 ? <p className="muted m-0">No periods logged.</p> : periodRows.map((p) => (
          <div key={p.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--color-petal)' }}>
            <form action={adminUpdatePeriod.bind(null, target.id)} className="d-grid gap-2" style={{ gridTemplateColumns: '1fr 1fr auto' }}>
              <input type="hidden" name="period_id" value={p.id} />
              <input type="date" name="start_date" className="form-control" defaultValue={p.startDate} aria-label="Start date" required />
              <input type="date" name="end_date" className="form-control" defaultValue={p.endDate ?? ''} aria-label="End date" />
              <button className="btn btn-ghost btn-sm" type="submit">Save</button>
            </form>
            <form action={adminDeletePeriod.bind(null, target.id)} style={{ marginTop: 6 }}>
              <input type="hidden" name="period_id" value={p.id} />
              <button className="btn btn-ghost btn-sm" type="submit">Delete period</button>
            </form>
          </div>
        ))}
        <form action={adminAddPeriod.bind(null, target.id)} style={{ marginTop: 12 }}>
          <h3 className="field-label">Add period</h3>
          <div className="d-grid gap-2 mb-2" style={{ gridTemplateColumns: '1fr 1fr auto' }}>
            <input type="date" name="start_date" className="form-control" aria-label="New period start date" required />
            <input type="date" name="end_date" className="form-control" aria-label="New period end date (optional)" />
            <button className="btn btn-berry btn-sm" type="submit">Add</button>
          </div>
        </form>
      </section>

      <section className="card-soft">
        <div className="admin-row" style={{ borderBottom: 0, paddingTop: 0 }}>
          <h2 className="h6 m-0">Day logs ({logRows.length})</h2>
          <Link href={`/admin/users/${target.id}/logs/new`} className="btn btn-ghost btn-sm">Add log</Link>
        </div>
        {logRows.length === 0 ? <p className="muted m-0">No day logs.</p> : logRows.map((l) => (
          <div className="admin-row" key={l.id}>
            <div>
              <b className="small">{l.logDate}</b>
              <div className="small muted">
                Flow {l.flow}
                {l.mood ? ` · ${l.mood}` : ''}
                {l.pain !== null ? ` · pain ${l.pain}` : ''}
              </div>
            </div>
            <Link href={`/admin/users/${target.id}/logs/${l.logDate}`} className="btn btn-ghost btn-sm">Edit</Link>
          </div>
        ))}
      </section>

      <section className="card-soft">
        <h2 className="h6">Partner share link</h2>
        {activeShare ? (
          <>
            <code style={{ wordBreak: 'break-all', fontSize: 12 }}>/share/{activeShare.token}</code>
            <form action={adminCreateShare.bind(null, target.id)} style={{ marginTop: 10 }}>
              <button className="btn btn-ghost w-100 mb-2" type="submit">New link (old link stops working)</button>
            </form>
            <form action={adminRevokeShare.bind(null, target.id)}>
              <button className="btn btn-ghost w-100" type="submit">Revoke access</button>
            </form>
          </>
        ) : (
          <form action={adminCreateShare.bind(null, target.id)}>
            <p className="small muted">{share ? 'The link is revoked.' : 'No share link yet.'}</p>
            <button className="btn btn-berry w-100" type="submit">Create share link</button>
          </form>
        )}
      </section>

      {target.id !== me.id ? (
        <section className="card-soft">
          <h2 className="h6">Danger zone</h2>
          <p className="small muted">Deleting this user also deletes the profile, periods, day logs and share link.</p>
          <form action={adminDeleteUser.bind(null, target.id)}>
            <button className="btn btn-ghost w-100" type="submit">Delete user</button>
          </form>
        </section>
      ) : null}
    </div>
  );
}
