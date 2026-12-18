import { describe, it, expect } from 'vitest';
import { predict } from '../src/lib/predict';
import type { Period, Profile } from '../src/lib/predict';
import { today, addDays } from '../src/lib/dates';

const profile: Profile = { cycle_len: 28, period_len: 5, luteal_len: 14 };

describe('predict edge cases', () => {
  it('one period starting today uses profile defaults', () => {
    const t = today();
    const P = predict([{ start_date: t, end_date: null }], profile);
    expect(P.ready).toBe(true);
    expect(P.cycle_len).toBe(28);
    expect(P.period_len).toBe(5);
    expect(P.confidence).toBe('low');
    expect(P.cycles_used).toBe(0);
    expect(P.cycle_day).toBe(1);
    expect(P.phase).toBe('menstrual');
    expect(P.days_until).toBe(28);
    expect(P.cycles).toHaveLength(3);
    expect(P.cycles[0].period_start).toBe(addDays(t, 28));
    expect(P.cycles[0].ovulation).toBe(addDays(t, 14));
    expect(P.cycles[0].fertile_start).toBe(addDays(t, 9));
    expect(P.cycles[0].fertile_end).toBe(addDays(t, 15));
    expect(P.cycles[2].period_start).toBe(addDays(t, 84));
  });

  it('ignores implausible gaps below 18 and above 60 days', () => {
    const periods: Period[] = [
      { start_date: '2026-01-01', end_date: '2026-01-05' },
      { start_date: '2026-01-06', end_date: '2026-01-10' }, // gap 5 -> ignored
      { start_date: '2026-02-24', end_date: '2026-03-01' }, // gap 49 -> kept
      { start_date: '2026-05-05', end_date: '2026-05-09' }, // gap 70 -> ignored
      { start_date: '2026-06-02', end_date: null },         // gap 28 -> kept
    ];
    const P = predict(periods, profile);
    expect(P.cycles_used).toBe(2);
    expect(P.cycle_len).toBe(39); // round((49 + 28) / 2) = round(38.5)
    expect(P.cycle_lengths.map((x) => x.len)).toEqual([49, 28]);
    expect(P.confidence).toBe('medium');
    expect(P.cycles[0].period_start).toBe(addDays('2026-06-02', 39));
  });

  it('two equal cycles give medium confidence', () => {
    const periods: Period[] = [
      { start_date: '2026-01-01', end_date: '2026-01-05' },
      { start_date: '2026-01-29', end_date: '2026-02-02' },
      { start_date: '2026-02-26', end_date: '2026-03-02' },
    ];
    const P = predict(periods, profile);
    expect(P.cycle_len).toBe(28);
    expect(P.confidence).toBe('medium');
    expect(P.cycles_used).toBe(2);
  });

  it('computes period length from finished periods only', () => {
    const periods: Period[] = [
      { start_date: '2026-01-01', end_date: '2026-01-04' }, // 4 days
      { start_date: '2026-01-29', end_date: '2026-02-03' }, // 6 days
      { start_date: '2026-02-26', end_date: null },         // open -> ignored
    ];
    expect(predict(periods, profile).period_len).toBe(5);
  });

  it('reports a late period when the next start date has passed', () => {
    const t = today();
    const start = addDays(t, -40);
    const P = predict([{ start_date: start, end_date: addDays(t, -36) }], profile);
    expect(P.phase).toBe('late');
    expect(P.days_until).toBe(-12);
    expect(P.cycle_day).toBe(41);
  });

  it('reports high confidence and standard deviation for regular cycles', () => {
    const periods: Period[] = [
      { start_date: '2026-01-01', end_date: '2026-01-05' },
      { start_date: '2026-01-27', end_date: '2026-01-31' }, // 26
      { start_date: '2026-02-24', end_date: '2026-02-28' }, // 28
      { start_date: '2026-03-26', end_date: '2026-03-30' }, // 30
    ];
    const P = predict(periods, profile);
    expect(P.cycle_len).toBe(28);
    expect(P.cycle_sd).toBe(1.6);
    expect(P.confidence).toBe('high');
    expect(P.cycle_lengths).toHaveLength(3);
  });

  it('does not change the input array order', () => {
    const periods: Period[] = [
      { start_date: '2026-02-26', end_date: '2026-03-02' },
      { start_date: '2026-01-01', end_date: '2026-01-05' },
      { start_date: '2026-01-29', end_date: '2026-02-02' },
    ];
    const P = predict(periods, profile);
    expect(P.cycles[0].period_start).toBe(addDays('2026-02-26', 28));
    expect(periods[0].start_date).toBe('2026-02-26');
  });

  it('empty periods is not ready and lists no cycles', () => {
    const P = predict([], profile);
    expect(P.ready).toBe(false);
    expect(P.cycles).toEqual([]);
    expect(P.cycle_lengths).toEqual([]);
    expect(P.cycle_sd).toBeNull();
  });
});
