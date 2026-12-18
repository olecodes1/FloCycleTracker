import { describe, it, expect } from 'vitest';
import { predict } from '../src/lib/predict';
import type { Period, Profile } from '../src/lib/predict';

describe('predict', () => {
  const profile: Profile = { cycle_len: 28, period_len: 5, luteal_len: 14 };
  const periods: Period[] = [
    { start_date: '2026-01-01', end_date: '2026-01-05' },
    { start_date: '2026-01-29', end_date: '2026-02-02' },
    { start_date: '2026-02-26', end_date: '2026-03-02' },
    { start_date: '2026-03-26', end_date: '2026-03-30' },
  ];

  it('avg cycle is 28', () => {
    expect(predict(periods, profile).cycle_len).toBe(28);
  });
  it('period length is 5', () => {
    expect(predict(periods, profile).period_len).toBe(5);
  });
  it('next period 2026-04-23', () => {
    expect(predict(periods, profile).cycles[0].period_start).toBe('2026-04-23');
  });
  it('ovulation 2026-04-09', () => {
    expect(predict(periods, profile).cycles[0].ovulation).toBe('2026-04-09');
  });
  it('fertile 04-04 to 04-10', () => {
    const c = predict(periods, profile).cycles[0];
    expect(c.fertile_start).toBe('2026-04-04');
    expect(c.fertile_end).toBe('2026-04-10');
  });
  it('high confidence', () => {
    expect(predict(periods, profile).confidence).toBe('high');
  });
  it('empty state not ready', () => {
    expect(predict([], profile).ready).toBe(false);
  });
});
