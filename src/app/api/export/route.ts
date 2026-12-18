import { auth } from '@/lib/auth';
import { db, dayLogs } from '@/lib/db';
import { eq, asc } from 'drizzle-orm';
import { today } from '@/lib/dates';
import { buildCsv } from '@/lib/csv';

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response('Unauthorized', { status: 401 });
  }
  const uid = Number(session.user.id);
  const rows = await db.select().from(dayLogs).where(eq(dayLogs.userId, uid)).orderBy(asc(dayLogs.logDate));
  const csv = buildCsv(rows);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="mpho-cycle-${today()}.csv"`,
    },
  });
}
