import { db, users } from '@/lib/db';
import { ilike, or, desc } from 'drizzle-orm';
import Link from 'next/link';
import { adminCreateUser } from '@/lib/admin-actions';
import { requireSuperuser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; notice?: string; error?: string }>;
}) {
  await requireSuperuser();
  const { q = '', notice, error } = await searchParams;
  const term = q.trim();
  const where = term ? or(ilike(users.email, `%${term}%`), ilike(users.displayName, `%${term}%`)) : undefined;
  const rows = await db.select({
    id: users.id,
    displayName: users.displayName,
    email: users.email,
    role: users.role,
    createdAt: users.createdAt,
  }).from(users).where(where).orderBy(desc(users.createdAt));

  return (
    <div>
      <h1>Users</h1>
      {error ? <div className="alert alert-error mt-3" role="alert">{error}</div> : null}
      {notice ? <div className="alert alert-notice mt-3" role="status">{notice}</div> : null}

      <form className="card-soft mt-3" method="get" action="/admin/users">
        <label className="field-label" htmlFor="q">Search users</label>
        <div className="d-grid gap-2" style={{ gridTemplateColumns: '1fr auto' }}>
          <input id="q" name="q" className="form-control" defaultValue={term} placeholder="Name or email" />
          <button className="btn btn-berry" type="submit">Search</button>
        </div>
      </form>

      <section className="card-soft">
        <h2 className="h6">All accounts ({rows.length})</h2>
        {rows.length === 0 ? (
          <p className="muted m-0">No matching users.</p>
        ) : rows.map((u) => (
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

      <section className="card-soft">
        <h2 className="h6">Create user</h2>
        <form action={adminCreateUser}>
          <label className="field-label" htmlFor="new-name">Name</label>
          <input id="new-name" name="name" className="form-control mb-3" />
          <label className="field-label" htmlFor="new-email">Email</label>
          <input id="new-email" name="email" type="email" className="form-control mb-3" required />
          <label className="field-label" htmlFor="new-password">Password</label>
          <input id="new-password" name="password" type="password" className="form-control mb-3" required minLength={6} />
          <label className="field-label" htmlFor="new-role">Role</label>
          <select id="new-role" name="role" className="form-control mb-3" defaultValue="user">
            <option value="user">User</option>
            <option value="superadmin">Superuser</option>
          </select>
          <button className="btn btn-berry w-100" type="submit">Create user</button>
        </form>
      </section>
    </div>
  );
}
