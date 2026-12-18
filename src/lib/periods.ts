import { eq } from 'drizzle-orm';
import { db, periods } from './db';
import { planFlowAttachment } from './flow';

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Apply planFlowAttachment() inside the caller's transaction. */
export async function attachFlowToPeriod(tx: Tx, userId: number, d: string) {
  const rows = await tx.select().from(periods).where(eq(periods.userId, userId));
  const plan = planFlowAttachment(
    rows.map((p) => ({ id: p.id, start_date: p.startDate, end_date: p.endDate })),
    d
  );
  if (plan.type === 'extend') {
    await tx.update(periods).set({ endDate: plan.endDate }).where(eq(periods.id, plan.id));
  } else if (plan.type === 'create') {
    await tx.insert(periods).values({ userId, startDate: plan.startDate, endDate: plan.endDate });
  }
}
