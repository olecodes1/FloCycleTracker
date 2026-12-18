import Link from 'next/link';
import { requireSuperuser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireSuperuser();
  return (
    <div className="shell admin">
      <nav className="admin-nav">
        <Link href="/admin" className="admin-brand">Admin</Link>
        <div className="admin-links">
          <Link href="/admin/users">Users</Link>
          <Link href="/">Open app</Link>
        </div>
      </nav>
      {children}
    </div>
  );
}
