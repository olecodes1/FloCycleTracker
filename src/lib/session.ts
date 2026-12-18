import { auth } from './auth';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, users } from './db';

export async function getCurrentUser() {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) redirect('/login');
  const rows = await db.select().from(users).where(eq(users.id, Number(id))).limit(1);
  if (!rows[0]) redirect('/api/session-expired');
  return rows[0];
}

export async function requireSuperuser() {
  const user = await getCurrentUser();
  if (user.role !== 'superadmin') redirect('/');
  return user;
}
