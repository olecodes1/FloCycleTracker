'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import { signOut } from 'next-auth/react';
import { getState, startPeriod, endPeriod, deletePeriod, saveLog, deleteLog, saveProfile, createShareLink, revokeShareLink } from '@/lib/actions';
import { addDays } from '@/lib/dates';
import type { AppState, LogState, PeriodState } from '@/lib/types';

const PHASES: Record<string, { label: string; tip: string }> = {
  menstrual: { label: 'Period', tip: 'Warmth, rest and iron-rich food can help. Log your flow so predictions stay accurate.' },
  follicular: { label: 'Follicular phase', tip: 'Many people feel energy rising now. A good time for harder workouts and new plans.' },
  fertile: { label: 'Fertile window', tip: 'Pregnancy is most likely in these days. This app is not a method of birth control.' },
  ovulation: { label: 'Likely ovulation', tip: 'Your most fertile day is estimated to be today. Predictions are estimates, so treat this as a guide.' },
  luteal: { label: 'Luteal phase', tip: 'PMS symptoms can show up now. Gentle movement and good sleep often help.' },
  late: { label: 'Period is late', tip: 'Cycles shift with stress, travel and illness. If you are worried, a clinician can help.' },
};
const FLOW: [number, string][] = [[0, 'None'], [1, 'Spotting'], [2, 'Light'], [3, 'Medium'], [4, 'Heavy']];
const MOOD: [string, string][] = [['happy', 'Happy'], ['calm', 'Calm'], ['sad', 'Sad'], ['irritable', 'Irritable'], ['anxious', 'Anxious'], ['tired', 'Tired']];
const PAIN: [number, string][] = [[0, 'None'], [1, 'Mild'], [2, 'Moderate'], [3, 'Severe']];
const SYMP: [string, string][] = [['cramps', 'Cramps'], ['headache', 'Headache'], ['bloating', 'Bloating'], ['fatigue', 'Fatigue'], ['backache', 'Backache'], ['cravings', 'Cravings'], ['acne', 'Acne'], ['tender_breasts', 'Tender breasts'], ['nausea', 'Nausea'], ['insomnia', 'Poor sleep']];
const DISC: [string, string][] = [['none', 'None'], ['dry', 'Dry'], ['sticky', 'Sticky'], ['creamy', 'Creamy'], ['eggwhite', 'Egg-white'], ['watery', 'Watery']];

function fmtDate(s: string) {
  const d = new Date(s + 'T00:00:00');
  return d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
}
function parse(s: string) { return new Date(s + 'T00:00:00'); }
function range(a: string, b: string) {
  const out: string[] = [];
  let cur = a;
  while (cur <= b) { out.push(cur); cur = addDays(cur, 1); }
  return out;
}

export default function TrackerApp({ initial }: { initial: AppState }) {
  const [S, setS] = useState<AppState>(initial);
  const [view, setView] = useState('today');
  const [cal, setCal] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const [logDate, setLogDate] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const fresh = await getState();
    setS(fresh);
  }

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try { await fn(); await refresh(); }
    finally { setBusy(false); }
  }

  const periodDays = () => {
    const set = new Set<string>();
    const plen = S.prediction.period_len;
    S.periods.forEach((p) => {
      let end = p.end_date || addDays(p.start_date, plen - 1);
      if (!p.end_date && end > S.today) end = S.today;
      range(p.start_date, end).forEach((d) => set.add(d));
    });
    return set;
  };
  const predictedSets = () => {
    const out = { period: new Set<string>(), fertile: new Set<string>(), ovulation: new Set<string>() };
    S.prediction.cycles.forEach((c) => {
      range(c.period_start, c.period_end).forEach((d) => out.period.add(d));
      range(c.fertile_start, c.fertile_end).forEach((d) => out.fertile.add(d));
      out.ovulation.add(c.ovulation);
    });
    return out;
  };

  function ring(day: number, len: number, label: string) {
    const r = 74, c = 2 * Math.PI * r, pct = Math.min(Math.max(day, 0) / len, 1);
    return (
      <svg viewBox="0 0 180 180" className="cycle-ring" role="img" aria-label={`Cycle day ${day}, ${label}`}>
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FF8AB0" />
            <stop offset="55%" stopColor="#D6336C" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <circle cx="90" cy="90" r="62" className="ring-core" />
        <circle cx="90" cy="90" r={r} className="ring-bg" />
        <circle cx="90" cy="90" r={r} className="ring-fg" strokeDasharray={`${(c * pct).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 90 90)" />
        <text x="90" y="88" className="ring-day">Day {day}</text>
        <text x="90" y="110" className="ring-sub">{label}</text>
      </svg>
    );
  }

  // Today view
  function viewToday() {
    const P = S.prediction;
    const name = S.profile.name;
    const dateLine = parse(S.today).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' });
    if (!P.ready) {
      return (
        <div>
          <h1>Hi {name}</h1>
          <p className="muted">{dateLine}</p>
          <section className="card-soft mt-3">
            <h2 className="h5">Let&apos;s start with your last period</h2>
            <label className="field-label" htmlFor="first">First day of your last period</label>
            <input id="first" type="date" className="form-control mb-3" max={S.today} />
            <button className="btn btn-berry w-100" onClick={async () => {
              const v = (document.getElementById('first') as HTMLInputElement).value;
              if (!v) return;
              await run(() => startPeriod(v));
            }}>Save and see my cycle</button>
          </section>
        </div>
      );
    }
    const ph = PHASES[P.phase ?? ''] ?? PHASES.follicular;
    const c = P.cycles[0];
    const u = P.days_until ?? 0;
    const next = u > 0 ? <>Next period in <b>{u}</b> day{u === 1 ? '' : 's'}</>
      : u === 0 ? <>Period expected <b>today</b></>
      : <>Period is <b>{-u}</b> day{u === -1 ? '' : 's'} late</>;
    const last = S.periods[S.periods.length - 1];
    const open = last && !last.end_date;
    return (
      <div>
        <h1>Hi {name}</h1>
        <p className="muted">{dateLine}</p>
        {ring(P.cycle_day ?? 1, P.cycle_len, ph.label)}
        <p className="headline">{next}</p>
        <p className="sub muted">Fertile window {fmtDate(c.fertile_start)} to {fmtDate(c.fertile_end)}</p>
        <div className="d-grid gap-2 mb-3" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <button className="btn btn-berry" onClick={() => setLogDate(S.today)}>Log today</button>
          {open ? (
            <button className="btn btn-ghost" onClick={() => run(() => endPeriod(last.id, S.today))}>Period ended</button>
          ) : (
            <button className="btn btn-ghost" onClick={() => run(() => startPeriod(S.today))}>Period started</button>
          )}
        </div>
        <div className="tip">{ph.tip}</div>
        <p className="small muted">Predictions use your last {P.cycles_used || 'few'} cycle{P.cycles_used === 1 ? '' : 's'} ({P.confidence} confidence). They are estimates, not birth control.</p>
      </div>
    );
  }

  function viewCalendar() {
    const y = cal.getFullYear(), m = cal.getMonth();
    const lead = (new Date(y, m, 1).getDay() + 6) % 7;
    const days = new Date(y, m + 1, 0).getDate();
    const per = periodDays();
    const pred = predictedSets();
    const logged = new Set<string>(S.logs.map((l) => l.log_date));
    const cells: React.ReactNode[] = [];
    for (let i = 0; i < lead; i++) cells.push(<span key={`e${i}`} />);
    for (let d = 1; d <= days; d++) {
      const date = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const cls = ['day',
        per.has(date) && 'period',
        !per.has(date) && pred.period.has(date) && 'predicted',
        pred.fertile.has(date) && 'fertile',
        pred.ovulation.has(date) && 'ovulation',
        date === S.today && 'today'].filter(Boolean).join(' ');
      cells.push(
        <button key={date} className={cls} onClick={() => setLogDate(date)} aria-label={date}>
          {d}{logged.has(date) ? <i /> : null}
        </button>
      );
    }
    return (
      <div>
        <div className="cal-head">
          <button onClick={() => { const c = new Date(cal); c.setMonth(c.getMonth() - 1); setCal(c); }} aria-label="Previous month">&lsaquo;</button>
          <h2 className="h4 m-0">{cal.toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' })}</h2>
          <button onClick={() => { const c = new Date(cal); c.setMonth(c.getMonth() + 1); setCal(c); }} aria-label="Next month">&rsaquo;</button>
        </div>
        <div className="dow">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
        <div className="days">{cells}</div>
        <div className="legend"><span className="l-p">Period</span><span className="l-pr">Predicted</span><span className="l-f">Fertile</span><span className="l-o">Ovulation</span></div>
      </div>
    );
  }

  function viewInsights() {
    const P = S.prediction;
    const lens = P.cycle_lengths || [];
    if (!P.ready || !lens.length) {
      return <div><h1>Insights</h1><section className="card-soft mt-3"><p className="m-0">Log two periods and your cycle patterns will show up here.</p></section></div>;
    }
    const max = Math.max(35, ...lens.map((x) => x.len));
    const sd = P.cycle_sd;
    const reg = sd === null ? 'Needs more cycles' : sd <= 2 ? 'Very regular' : sd <= 4 ? 'Fairly regular' : 'Varies a lot';

    const symCounts: Record<string, number> = {};
    const moodCounts: Record<string, number> = {};
    S.logs.forEach((l) => {
      let syms: string[] = [];
      try { syms = Array.isArray(l.symptoms) ? l.symptoms : JSON.parse(l.symptoms || '[]'); } catch { syms = []; }
      syms.forEach((s) => { symCounts[s] = (symCounts[s] || 0) + 1; });
      if (l.mood) moodCounts[l.mood] = (moodCounts[l.mood] || 0) + 1;
    });
    const top = Object.entries(symCounts).sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([k, n]) => {
        const label = (SYMP.find((s) => s[0] === k) || [k, k])[1];
        return <div className="stat" key={k}><span>{label}</span><b>{n} day{n === 1 ? '' : 's'}</b></div>;
      });
    const moodRows = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])
      .map(([k, n]) => {
        const label = (MOOD.find((m) => m[0] === k) || [k, k])[1];
        return <div className="stat" key={k}><span>{label}</span><b>{n} day{n === 1 ? '' : 's'}</b></div>;
      });
    const flowLogs = S.logs.filter((l) => l.flow > 0);
    const avgFlow = flowLogs.length ? flowLogs.reduce((s, l) => s + l.flow, 0) / flowLogs.length : 0;
    const avgFlowLabel = avgFlow ? (FLOW.find((f) => f[0] === Math.round(avgFlow)) || [0, 'None'])[1] : null;
    const note = (P.cycle_len < 21 || P.cycle_len > 35)
      ? <p className="small muted mt-2 mb-0">Your average cycle is outside the usual 21 to 35 day range. It is worth mentioning to a doctor.</p> : null;
    return (
      <div>
        <h1>Insights</h1>
        <section className="card-soft mt-3"><h2 className="h6">Recent cycle lengths (days)</h2><div className="bars">
          {lens.map((x, i) => (
            <div className="bar" key={i} title={fmtDate(x.start)}>
              <div style={{ height: `${(x.len / max * 100).toFixed(0)}%` }} />
              <small>{x.len}</small>
            </div>
          ))}
        </div></section>
        <section className="card-soft">
          <div className="stat"><span>Average cycle</span><b>{P.cycle_len} days</b></div>
          <div className="stat"><span>Average period</span><b>{P.period_len} days</b></div>
          <div className="stat"><span>Regularity</span><b>{reg}</b></div>
          {avgFlowLabel ? <div className="stat"><span>Typical flow</span><b>{avgFlowLabel}</b></div> : null}
          {note}
        </section>
        <section className="card-soft"><h2 className="h6">Most logged symptoms</h2>{top.length ? top : <p className="muted m-0">No symptoms logged yet.</p>}</section>
        {moodRows.length ? <section className="card-soft"><h2 className="h6">Mood patterns</h2>{moodRows}</section> : null}
      </div>
    );
  }

  function viewSettings() {
    const p = S.profile;
    return (
      <div>
        <h1>Settings</h1>
        {S.role === 'superadmin' ? (
          <section className="card-soft mt-3">
            <h2 className="h6">Superuser</h2>
            <p className="small muted">Manage accounts and cycle data.</p>
            <Link className="btn btn-berry w-100" href="/admin">Open admin panel</Link>
          </section>
        ) : null}
        <section className="card-soft mt-3">
          <label className="field-label" htmlFor="s-name">Name</label>
          <input id="s-name" className="form-control mb-3" defaultValue={p.name} />
          <label className="field-label" htmlFor="s-cycle">Typical cycle length (days)</label>
          <input id="s-cycle" type="number" min={18} max={60} className="form-control mb-3" defaultValue={p.cycle_len} />
          <label className="field-label" htmlFor="s-period">Typical period length (days)</label>
          <input id="s-period" type="number" min={1} max={14} className="form-control mb-3" defaultValue={p.period_len} />
          <label className="field-label" htmlFor="s-luteal">Luteal phase length (days)</label>
          <input id="s-luteal" type="number" min={8} max={18} className="form-control mb-3" defaultValue={p.luteal_len} />
          <button className="btn btn-berry w-100" onClick={() => run(async () => {
            await saveProfile({
              name: (document.getElementById('s-name') as HTMLInputElement).value,
              cycle_len: (document.getElementById('s-cycle') as HTMLInputElement).value,
              period_len: (document.getElementById('s-period') as HTMLInputElement).value,
              luteal_len: (document.getElementById('s-luteal') as HTMLInputElement).value,
            });
          })}>Save settings</button>
          <p className="small muted mt-2 mb-0">These only guide predictions until you have a few logged cycles.</p>
        </section>
        <section className="card-soft">
          <a className="btn btn-ghost w-100" href="/api/export">Download my data (CSV) for a doctor visit</a>
        </section>
        <SharePanel S={S} refresh={refresh} />
        <section className="card-soft">
          <button className="btn btn-ghost w-100" onClick={() => signOut({ redirectTo: '/login' })}>Sign out</button>
        </section>
      </div>
    );
  }

  return (
    <div className="shell">
      {view === 'today' && viewToday()}
      {view === 'calendar' && viewCalendar()}
      {view === 'insights' && viewInsights()}
      {view === 'settings' && viewSettings()}

      <nav className="tabbar" aria-label="Main">
        {['today', 'calendar', 'insights', 'settings'].map((v) => (
          <button key={v} className={view === v ? 'on' : ''} onClick={() => { setView(v); window.scrollTo(0, 0); }}>
            {v.charAt(0).toUpperCase() + v.slice(1)}
          </button>
        ))}
      </nav>

      {logDate && (
        <LogSheet date={logDate} S={S} onClose={() => setLogDate(null)} onSaved={async () => { setLogDate(null); await refresh(); }} />
      )}
      {busy && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.1)', pointerEvents: 'none' }} />}
    </div>
  );
}

function SharePanel({ S, refresh }: { S: AppState; refresh: () => Promise<void> }) {
  const [msg, setMsg] = useState('');
  const origin = useSyncExternalStore(() => () => {}, () => window.location.origin, () => '');
  const active = S.share && !S.share.revoked_at ? S.share : null;
  const url = active && origin ? `${origin}/share/${active.token}` : '';

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setMsg('Link copied');
    } catch {
      setMsg('Could not copy. Select the link and copy it.');
    }
  }

  return (
    <section className="card-soft mt-3">
      <h2 className="h6">Partner sharing</h2>
      <p className="small muted">Share a read-only link so your partner can see cycle day, phase and the fertile window. They can&apos;t see logs, symptoms, mood or notes.</p>
      {active ? (
        <div>
          <code style={{ wordBreak: 'break-all', fontSize: 12 }}>{url}</code>
          {S.share?.created_at ? (
            <p className="small muted mt-2 mb-2">Created {new Date(S.share.created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
          ) : null}
          {url ? (
            <div className="text-center mt-3">
              <div style={{ display: 'inline-block', padding: 12, background: '#fff', borderRadius: 16, boxShadow: '0 4px 14px rgba(214,51,108,.15)' }}>
                <QRCodeSVG value={url} size={168} level="M" marginSize={0} bgColor="#ffffff" fgColor="#3b1d2e" title="Partner sharing QR code" />
              </div>
              <p className="small muted mt-2 mb-0">Scan this code with a phone camera to open the partner view.</p>
            </div>
          ) : null}
          <div className="d-grid gap-2 mt-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button className="btn btn-ghost" onClick={copy}>Copy</button>
            <button className="btn btn-ghost" onClick={async () => { await refresh(); }}>Refresh</button>
          </div>
          <div className="d-grid gap-2 mt-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button className="btn btn-ghost" onClick={async () => {
              await createShareLink();
              await refresh();
              setMsg('New link created — the old one no longer works');
            }}>New link</button>
            <button className="btn btn-ghost" onClick={async () => {
              await revokeShareLink();
              await refresh();
              setMsg('Partner access revoked');
            }}>Revoke access</button>
          </div>
        </div>
      ) : (
        <button className="btn btn-ghost w-100" onClick={async () => {
          await createShareLink();
          await refresh();
          setMsg('Partner link created');
        }}>Create partner link</button>
      )}
      {msg ? <p className="small muted mt-2 mb-0" role="status">{msg}</p> : null}
    </section>
  );
}

function LogSheet({ date, S, onClose, onSaved }: { date: string; S: AppState; onClose: () => void; onSaved: () => Promise<void> }) {
  const existing: LogState | undefined = S.logs.find((l) => l.log_date === date);
  const sym = existing?.symptoms ?? [];
  const plen = S.prediction.period_len;
  const per: PeriodState | undefined = S.periods.find((p) => date >= p.start_date && date <= (p.end_date || addDays(p.start_date, plen - 1)));
  const title = parse(date).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' });

  const [flow, setFlow] = useState<number>(existing?.flow ?? 0);
  const [mood, setMood] = useState<string | null>(existing?.mood ?? null);
  const [pain, setPain] = useState<number | null>(existing?.pain ?? null);
  const [symptoms, setSymptoms] = useState<string[]>(sym);
  const [discharge, setDischarge] = useState<string | null>(existing?.discharge ?? null);
  const [bbt, setBbt] = useState<string>(existing?.bbt ?? '');
  const [notes, setNotes] = useState<string>(existing?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function toggleSym(v: string) {
    setSymptoms((prev) => prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]);
  }

  async function guard(fn: () => Promise<void>) {
    setSaving(true);
    setError('');
    try {
      await fn();
      await onSaved();
    } catch (err: unknown) {
      setError('Could not save: ' + (err instanceof Error ? err.message : 'unknown error. Check your connection and try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    await guard(async () => {
      await saveLog({ log_date: date, flow, mood, pain, discharge, symptoms, bbt, notes });
    });
  }
  async function clear() {
    await guard(async () => {
      await deleteLog(date);
    });
  }
  async function removePer() {
    if (!per) return;
    await guard(async () => {
      await deletePeriod(per.id);
    });
  }

  return (
    <div className="modal d-block sheet-overlay" onClick={onClose}>
      <div className="modal-dialog modal-dialog-scrollable modal-fullscreen-sm-down" onClick={(e) => e.stopPropagation()}>
        <div className="modal-content">
          <div className="modal-header border-0">
            <h2 className="modal-title h4">{title}</h2>
            <button type="button" className="btn-close" onClick={onClose} aria-label="Close" />
          </div>
          <div className="modal-body">
            <span className="field-label">Flow</span>
            <div className="chips">
              {FLOW.map(([v, l]) => (
                <button key={v} type="button" className={`chip ${flow === v ? 'on' : ''}`} onClick={() => setFlow(v)}>{l}</button>
              ))}
            </div>
            <span className="field-label">Mood</span>
            <div className="chips">
              {MOOD.map(([v, l]) => (
                <button key={v} type="button" className={`chip ${mood === v ? 'on' : ''}`} onClick={() => setMood(mood === v ? null : v)}>{l}</button>
              ))}
            </div>
            <span className="field-label">Pain</span>
            <div className="chips">
              {PAIN.map(([v, l]) => (
                <button key={v} type="button" className={`chip ${pain === v ? 'on' : ''}`} onClick={() => setPain(pain === v ? null : v)}>{l}</button>
              ))}
            </div>
            <span className="field-label">Symptoms</span>
            <div className="chips">
              {SYMP.map(([v, l]) => (
                <button key={v} type="button" className={`chip ${symptoms.includes(v) ? 'on' : ''}`} onClick={() => toggleSym(v)}>{l}</button>
              ))}
            </div>
            <span className="field-label">Discharge</span>
            <div className="chips">
              {DISC.map(([v, l]) => (
                <button key={v} type="button" className={`chip ${discharge === v ? 'on' : ''}`} onClick={() => setDischarge(discharge === v ? null : v)}>{l}</button>
              ))}
            </div>
            <label className="field-label" htmlFor="bbt">Temperature (°C)</label>
            <input id="bbt" type="number" step="0.01" min={34} max={40} className="form-control mb-3" value={bbt} onChange={(e) => setBbt(e.target.value)} />
            <label className="field-label" htmlFor="notes">Notes</label>
            <textarea id="notes" className="form-control" rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="modal-footer border-0 d-grid gap-2" style={{ gridTemplateColumns: '1fr' }}>
            {error ? <p className="text-danger small mb-0" role="alert">{error}</p> : null}
            <button className="btn btn-berry" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save day'}</button>
            {existing?.log_date && <button className="btn btn-ghost" onClick={clear} disabled={saving}>Clear this day</button>}
            {per && <button className="btn btn-ghost" onClick={removePer} disabled={saving}>Remove this period</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
