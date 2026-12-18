import { describe, it, expect } from 'vitest';
import { planFlowAttachment } from '../src/lib/flow';

describe('planFlowAttachment', () => {
  it('starts a new period when there are no periods', () => {
    expect(planFlowAttachment([], '2026-03-02')).toEqual({
      type: 'create',
      startDate: '2026-03-02',
      endDate: '2026-03-02',
    });
  });

  it('extends an open period, including on its start day', () => {
    const open = [{ id: 7, start_date: '2026-03-01', end_date: null }];
    expect(planFlowAttachment(open, '2026-03-03')).toEqual({ type: 'extend', id: 7, endDate: '2026-03-03' });
    // Same as the PHP app: an open period gets an end date when flow is logged.
    expect(planFlowAttachment(open, '2026-03-01')).toEqual({ type: 'extend', id: 7, endDate: '2026-03-01' });
  });

  it('extends a closed period up to 2 days after its end', () => {
    const closed = [{ id: 3, start_date: '2026-03-01', end_date: '2026-03-05' }];
    expect(planFlowAttachment(closed, '2026-03-05')).toEqual({ type: 'noop' });
    expect(planFlowAttachment(closed, '2026-03-04')).toEqual({ type: 'noop' });
    expect(planFlowAttachment(closed, '2026-03-07')).toEqual({ type: 'extend', id: 3, endDate: '2026-03-07' });
    expect(planFlowAttachment(closed, '2026-03-08')).toEqual({
      type: 'create',
      startDate: '2026-03-08',
      endDate: '2026-03-08',
    });
  });

  it('uses a 10 day window for an open period without an end date', () => {
    const open = [{ id: 1, start_date: '2026-03-01', end_date: null }];
    expect(planFlowAttachment(open, '2026-03-12')).toEqual({ type: 'extend', id: 1, endDate: '2026-03-12' });
    expect(planFlowAttachment(open, '2026-03-13')).toEqual({
      type: 'create',
      startDate: '2026-03-13',
      endDate: '2026-03-13',
    });
  });

  it('creates a new period for days before the first start', () => {
    const list = [{ id: 1, start_date: '2026-03-10', end_date: '2026-03-14' }];
    expect(planFlowAttachment(list, '2026-03-01')).toEqual({
      type: 'create',
      startDate: '2026-03-01',
      endDate: '2026-03-01',
    });
  });

  it('picks the matching period even when the input is unsorted', () => {
    const list = [
      { id: 2, start_date: '2026-04-01', end_date: '2026-04-05' },
      { id: 1, start_date: '2026-02-01', end_date: '2026-02-05' },
    ];
    expect(planFlowAttachment(list, '2026-02-06')).toEqual({ type: 'extend', id: 1, endDate: '2026-02-06' });
    expect(planFlowAttachment(list, '2026-04-07')).toEqual({ type: 'extend', id: 2, endDate: '2026-04-07' });
  });
});
