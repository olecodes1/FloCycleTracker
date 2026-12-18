import { addDays } from './dates';

export interface PeriodRange {
  id: number;
  start_date: string;
  end_date: string | null;
}

export type FlowPlan =
  | { type: 'noop' }
  | { type: 'extend'; id: number; endDate: string }
  | { type: 'create'; startDate: string; endDate: string };

/**
 * Decide what logging flow on day `d` does to a user's periods.
 * Same rules as attach_flow_to_period() in the PHP app:
 * day inside a period or up to 2 days after its end extends that period,
 * otherwise a new period starts and ends on `d`.
 */
export function planFlowAttachment(periodsList: PeriodRange[], d: string): FlowPlan {
  const sorted = [...periodsList].sort((a, b) => a.start_date.localeCompare(b.start_date));
  for (const p of sorted) {
    const end = p.end_date ?? addDays(p.start_date, 9);
    if (d >= p.start_date && d <= addDays(end, 2)) {
      if (!p.end_date || d > p.end_date) return { type: 'extend', id: p.id, endDate: d };
      return { type: 'noop' };
    }
  }
  return { type: 'create', startDate: d, endDate: d };
}
