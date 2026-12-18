import { db, users, profiles, periods, dayLogs, shareLinks } from '@/lib/db';
import { sql, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { requireSuperuser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function AdminHome() {
  await requireSuperuser();
  const [userCount] = await db.select({ n: sql<number>`count(*)::int` }).from(users);
  const [adminCount] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(eq(users.role, 'superadmin'));
  const [profileCount] = await db.select({ n: sql<number>`count(*)::int` }).from(profiles);
  const [periodCount] = await db.select({ n: sql<number>`count(*)::int` }).from(periods);
  const [logCount] = await db.select({ n: sql<number>`count(*)::int` }).from(dayLogs);
  const [shareCount] = await db.select({ n: sql<number>`count(*)::int` }).from(shareLinks);

  const recent = await db.select({
    id: users.id,
    displayName: users.displayName,
    email: users.email,
    role: users.role,
    createdAt: users.createdAt,
  }).from(users).orderBy(desc(users.createdAt)).limit(8);

  const stats: [string, number][] = [
    ['Users', userCount?.n ?? 0],
    ['Superusers', adminCount?.n ?? 0],
    ['Profiles', profileCount?.n ?? 0],
    ['Periods', periodCount?.n ?? 0],
    ['Day logs', logCount?.n ?? 0],
    ['Share links', shareCount?.n ?? 0],
  ];

  return (
    <div>
      <h1>Admin</h1>
      <p className="muted">Manage accounts and cycle data.</p>

      <section className="admin-stats mt-3">
        {stats.map(([label, n]) => (
          <div className="admin-stat" key={label}>
            <b>{n}</b>
            <span className="small muted">{label}</span>
          </div>
        ))}
      </section>

      <section className="card-soft mt-3">
        <div className="admin-row" style={{ borderBottom: 0, paddingTop: 0 }}>
          <h2 className="h6 m-0">Recent users</h2>
          <Link href="/admin/users" className="btn btn-ghost btn-sm">All users</Link>
        </div>
        {recent.length === 0 ? (
          <p className="muted m-0">No users yet.</p>
        ) : recent.map((u) => (
          <div className="admin-row" key={u.id}>
            <div>
              <Link href={`/admin/users/${u.id}`} style={{ fontWeight: 600 }}>{u.displayName}</Link>
              <div className="small muted">{u.email}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span className="small">{u.role === 'superadmin' ? 'Superuser' : 'User'}</span>
              <div className="small muted">{new Date(u.createdAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
