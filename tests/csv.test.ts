import { describe, it, expect } from 'vitest';
import { buildCsv, csvEscape, CSV_HEADER } from '../src/lib/csv';

describe('CSV export', () => {
  it('writes the header for an empty list', () => {
    expect(buildCsv([])).toBe(CSV_HEADER + '\n');
    expect(CSV_HEADER).toBe('date,flow,mood,pain,discharge,symptoms,bbt,notes');
  });

  it('writes null and empty values as blank fields', () => {
    const csv = buildCsv([
      { logDate: '2026-03-01', flow: 2, mood: null, pain: null, discharge: null, symptoms: [], bbt: null, notes: null },
    ]);
    expect(csv.split('\n')[1]).toBe('2026-03-01,2,,,,,,');
  });

  it('joins symptoms with a semicolon and keeps simple text unquoted', () => {
    const csv = buildCsv([
      {
        logDate: '2026-03-02',
        flow: 3,
        mood: 'calm',
        pain: 1,
        discharge: 'creamy',
        symptoms: ['cramps', 'headache'],
        bbt: '36.55',
        notes: 'Good day',
      },
    ]);
    expect(csv.split('\n')[1]).toBe('2026-03-02,3,calm,1,creamy,cramps; headache,36.55,Good day');
  });

  it('escapes commas, quotes and newlines', () => {
    expect(csvEscape('plain')).toBe('plain');
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('line1\nline2')).toBe('"line1\nline2"');
    expect(csvEscape('')).toBe('');
  });

  it('escapes notes with commas', () => {
    const csv = buildCsv([
      { logDate: '2026-03-03', flow: 1, mood: 'tired', pain: null, discharge: null, symptoms: [], bbt: null, notes: 'slept late, felt fine' },
    ]);
    expect(csv.split('\n')[1]).toBe('2026-03-03,1,tired,,,,,"slept late, felt fine"');
  });

  it('ignores non-array symptoms', () => {
    const csv = buildCsv([
      { logDate: '2026-03-04', flow: 0, mood: null, pain: null, discharge: null, symptoms: 'cramps', bbt: null, notes: '' },
    ]);
    expect(csv.split('\n')[1]).toBe('2026-03-04,0,,,,,,');
  });
});
