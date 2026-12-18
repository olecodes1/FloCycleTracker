export const CSV_HEADER = 'date,flow,mood,pain,discharge,symptoms,bbt,notes';

export interface CsvLog {
  logDate: string;
  flow: number;
  mood: string | null;
  pain: number | null;
  discharge: string | null;
  symptoms: unknown;
  bbt: string | null;
  notes: string | null;
}

export function csvEscape(v: string): string {
  if (/[,"\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

/** Build the CSV export, matching api.php?r=export column for column. */
export function buildCsv(rows: CsvLog[]): string {
  const lines = [CSV_HEADER];
  for (const l of rows) {
    const symptoms = Array.isArray(l.symptoms) ? l.symptoms.join('; ') : '';
    lines.push([
      l.logDate,
      String(l.flow),
      l.mood ?? '',
      l.pain == null ? '' : String(l.pain),
      l.discharge ?? '',
      csvEscape(symptoms),
      l.bbt ?? '',
      csvEscape(l.notes ?? ''),
    ].join(','));
  }
  return lines.join('\n') + '\n';
}
