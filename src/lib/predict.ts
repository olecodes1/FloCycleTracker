import { today, addDays, daysBetween } from './dates';

export interface Period {
  start_date: string;
  end_date: string | null;
}

export interface Profile {
  cycle_len: number;
  period_len: number;
  luteal_len: number;
}

export interface PredictionCycle {
  period_start: string;
  period_end: string;
  ovulation: string;
  fertile_start: string;
  fertile_end: string;
}

export interface Prediction {
  ready: boolean;
  cycle_len: number;
  period_len: number;
  cycle_sd: number | null;
  cycles_used: number;
  confidence: 'high' | 'medium' | 'low';
  cycle_day?: number;
  phase?: string;
  days_until?: number;
  cycles: PredictionCycle[];
  cycle_lengths: { start: string; len: number }[];
}

export function predict(periods: Period[], profile: Profile): Prediction {
  const cycleDef = profile.cycle_len;
  const plenDef = profile.period_len;
  const luteal = profile.luteal_len;
  if (!periods || periods.length === 0) {
    return { ready: false, cycle_len: cycleDef, period_len: plenDef, cycles: [], cycle_lengths: [], cycle_sd: null, cycles_used: 0, confidence: 'low' };
  }
  const sorted = [...periods].sort((a, b) => a.start_date.localeCompare(b.start_date));

  const lens: { start: string; len: number }[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const d = daysBetween(sorted[i - 1].start_date, sorted[i].start_date);
    if (d >= 18 && d <= 60) lens.push({ start: sorted[i - 1].start_date, len: d });
  }
  const recent = lens.slice(-6).map((x) => x.len);
  const avg = recent.length ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length) : cycleDef;
  const sd = recent.length > 1
    ? Math.sqrt(recent.reduce((s, x) => s + (x - avg) ** 2, 0) / recent.length)
    : null;

  const plens: number[] = [];
  for (const p of sorted.slice(-6)) {
    if (p.end_date) plens.push(daysBetween(p.start_date, p.end_date) + 1);
  }
  const plen = plens.length ? Math.round(plens.reduce((a, b) => a + b, 0) / plens.length) : plenDef;

  const lastP = sorted[sorted.length - 1];
  const last = lastP.start_date;

  const cycles: PredictionCycle[] = [];
  for (let n = 1; n <= 3; n++) {
    const next = addDays(last, avg * n);
    const ov = addDays(next, -luteal);
    cycles.push({
      period_start: next,
      period_end: addDays(next, plen - 1),
      ovulation: ov,
      fertile_start: addDays(ov, -5),
      fertile_end: addDays(ov, 1),
    });
  }

  const t = today();
  const day = daysBetween(last, t) + 1;
  const c = cycles[0];
  const menEnd = lastP.end_date ? lastP.end_date : addDays(last, plen - 1);
  let phase = 'menstrual';
  if (t <= menEnd) phase = 'menstrual';
  else if (t > c.period_start) phase = 'late';
  else if (t < c.fertile_start) phase = 'follicular';
  else if (t === c.ovulation) phase = 'ovulation';
  else if (t <= c.fertile_end) phase = 'fertile';
  else phase = 'luteal';

  const confidence: 'high' | 'medium' | 'low' =
    recent.length >= 3 && sd !== null && sd <= 2 ? 'high' : recent.length >= 2 ? 'medium' : 'low';

  return {
    ready: true,
    cycle_len: avg,
    period_len: plen,
    cycle_sd: sd === null ? null : Math.round(sd * 10) / 10,
    cycles_used: recent.length,
    confidence,
    cycle_day: day,
    phase,
    days_until: daysBetween(t, c.period_start),
    cycles,
    cycle_lengths: lens.slice(-8),
  };
}
