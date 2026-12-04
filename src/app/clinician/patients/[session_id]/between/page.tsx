'use client';

/**
 * Between consultations (handoff v2, tab 3): what a practitioner would
 * otherwise open with "So, how's it been?".
 *
 *   1. Your plan since last time   one square per day per plan line, from the
 *                                  Truth Engine's per-day marks (plan_progress)
 *   2. Bloods beside lifestyle     the same weeks on every row, each row on its
 *                                  own scale, plus the four weeks before each
 *                                  reading as averages
 *   3. One CGM day                 shown only when CGM data exists
 *   4. Everything that happened    newest first, each row attributed to the
 *                                  patient, MeO (diamond) or you
 *
 * Copy rule throughout: show things together, never claim one caused another.
 * Empty means nothing was recorded, never that it didn't happen.
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Diamond, Screen, T, firstName, useAuthed, usePatient } from '../../../ui';
import { usePractitioner } from '../../../practitioner-context';
import { useRecord, type Series } from '../../../BriefVisuals';
import { PatientHeader, VERDICT, fmtDay, plans, useBetween, usePatientId, type Note } from '../shared';
import { atNoon, dayRange, daysBetween, iso, judge, monday, num } from '../v2';

interface DayN { date: string; dinner: string | null }
interface DayA { date: string; steps: number | null; sleep_hours: number | null }
interface Life {
  nutrition: { status: string; daily?: DayN[] };
  activity: { status: string; daily?: DayA[] };
}

const card: React.CSSProperties = { background: T.card, border: `1px solid ${T.line}`, borderRadius: 18, padding: '22px 24px' };
const h3: React.CSSProperties = { margin: 0, fontSize: 18, fontWeight: 800 };
const eyebrow: React.CSSProperties = { fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: T.dim };
const LIFE_SAY: Record<string, string> = { not_shared: 'Not shared by the patient', unavailable: 'Not connected', no_data: 'Nothing recorded' };

// ─── 1. Plan day grid ────────────────────────────────────────────────────────

function PlanGrid({ lines }: { lines: Note[] }) {
  const today = iso(new Date());
  const starts = lines.map((l) => l.created_at.slice(0, 10)).sort();
  const first = starts[0];
  const from = first && daysBetween(first, today) < 70 ? first : iso(new Date(Date.now() - 69 * 86400000));
  const days = dayRange(from, today);
  const N = days.length;
  const col = (d: string) => Math.min(N, Math.max(1, daysBetween(from, d) + 1));

  // Bands: when lines were set, and stretches of a week or more with nothing recorded on any line.
  const byDay = new Map<string, number>();
  for (const s of starts) byDay.set(s, (byDay.get(s) ?? 0) + 1);
  const setBands = Array.from(byDay.entries()).map(([d, n], i) => ({
    c: col(d), label: i === 0 && d === first ? `● Plan agreed, ${fmtDay(d)}` : `+${n} line${n === 1 ? '' : 's'}, ${fmtDay(d)}`, first: i === 0 && d === first,
  }));
  const any = new Set(lines.flatMap((l) => Object.keys(l.progress?.marks ?? {})));
  const quiet: { c: number; span: number; n: number }[] = [];
  let run: string[] = [];
  const flush = () => { if (run.length >= 7) quiet.push({ c: col(run[0]), span: run.length, n: run.length }); run = []; };
  for (const d of days) { if (any.has(d) || d === today) flush(); else run.push(d); }
  flush();

  const ticks = [0, 0.25, 0.5, 0.75].map((f) => days[Math.round(f * (N - 1))]).filter(Boolean);
  const anyMarks = any.size > 0;

  return (
    <section style={card} data-tour="between-plan">
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <h3 style={h3}>Your plan since last time</h3>
          <div style={{ fontSize: 14, color: T.muted, marginTop: 2 }}>One square per day. Empty means nothing was recorded, not that it didn’t happen.</div>
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, color: T.muted }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: T.lime }} />Met</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: T.orange }} />Recorded, missed</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, border: `1px solid ${T.lineHi}` }} />Nothing recorded</span>
        </div>
      </div>
      {lines.length === 0 ? (
        <div style={{ marginTop: 16, fontSize: 14, color: T.muted }}>No plan lines yet. Lines you set in After the session are checked here day by day.</div>
      ) : (
        <div style={{ overflowX: 'auto', marginTop: 18 }}>
          <div style={{ minWidth: 880 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '220px minmax(0,1fr) 170px', gap: 14, alignItems: 'end', paddingBottom: 6 }}>
              <span />
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${N},minmax(0,1fr))`, gap: 2, rowGap: 4 }}>
                {setBands.map((b) => (
                  <span key={b.label} style={{ gridRow: 1, gridColumn: `${b.c} / span ${Math.min(14, N - b.c + 1)}`, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '3px 7px', borderRadius: 6, background: b.first ? T.limeSoft : T.cardHi, color: b.first ? T.lime : T.text, justifySelf: 'start', maxWidth: '100%' }}>{b.label}</span>
                ))}
                {quiet.map((q) => (
                  <span key={q.c} style={{ gridRow: 2, gridColumn: `${q.c} / span ${q.span}`, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '3px 7px', borderRadius: 6, background: T.holdSoft, color: T.amber }}>{q.n} days with nothing recorded</span>
                ))}
              </div>
              <span />
            </div>
            {lines.map((l) => {
              const p = l.progress;
              const start = l.created_at.slice(0, 10);
              const marks = p?.marks ?? {};
              const marksFrom = p?.marks_from ?? start;
              const v = VERDICT[p?.status ?? ''] ?? VERDICT.unavailable;
              const counted = p && p.expected != null && !['no_data', 'too_early', 'not_shared', 'unavailable', 'not_measurable'].includes(p.status);
              const sum = counted ? `${p!.qualifying_days ?? 0} of ${p!.expected}` : p?.status === 'unavailable' && /sleep|step/.test(l.source || '') ? 'Not connected' : v.label;
              return (
                <div key={l.id} style={{ display: 'grid', gridTemplateColumns: '220px minmax(0,1fr) 170px', gap: 14, alignItems: 'center', padding: '8px 0', borderTop: `1px solid ${T.line}` }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{l.body}</div>
                    <div style={{ fontSize: 12, color: T.dim }}>{[l.target, ({ meals: 'food log', steps: 'step data', sleep: 'sleep data', readings: 'meter', none: 'not checked' } as Record<string, string>)[l.source || 'none']].filter(Boolean).join(' · ')}</div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${N},minmax(0,1fr))`, gap: 2 }} role="img" aria-label={`${l.body}: ${p?.summary ?? sum}`}>
                    {days.map((d) => {
                      const before = d < start;
                      const m = marks[d];
                      const unknown = !before && !m && d < marksFrom; // older than the Truth Engine's window
                      return <span key={d} title={`${fmtDay(d)}${m ? ` · ${m === 'met' ? 'met' : 'recorded, missed'}` : before ? '' : ' · nothing recorded'}`}
                        style={{ height: 18, borderRadius: 3, background: m === 'met' ? T.lime : m === 'short' ? T.orange : 'transparent', border: `1px solid ${before || unknown ? 'transparent' : m ? 'transparent' : T.lineHi}`, opacity: unknown ? 0.35 : 1 }} />;
                    })}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, textAlign: 'right', color: counted ? v.color : T.muted }} title={p?.summary}>{sum}</div>
                </div>
              );
            })}
            <div style={{ display: 'grid', gridTemplateColumns: '220px minmax(0,1fr) 170px', gap: 14, paddingTop: 6, borderTop: `1px solid ${T.line}` }}>
              <span />
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${N},minmax(0,1fr))`, gap: 2 }}>
                {ticks.map((t) => <span key={t} style={{ gridRow: 1, gridColumn: `${col(t)} / span 8`, fontSize: 11, color: T.dim, whiteSpace: 'nowrap' }}>{fmtDay(t)}</span>)}
                <span style={{ gridRow: 1, gridColumn: `${Math.max(1, N - 4)} / span 5`, fontSize: 11, color: T.dim, textAlign: 'right' }}>Today</span>
              </div>
              <span style={{ fontSize: 11, color: T.dim, textAlign: 'right' }}>last 14 days</span>
            </div>
          </div>
        </div>
      )}
      {lines.length > 0 && !anyMarks && <div style={{ fontSize: 13, color: T.muted, marginTop: 10 }}>Nothing has been recorded against any line yet.</div>}
    </section>
  );
}

// ─── 2. Bloods beside lifestyle ──────────────────────────────────────────────

const W = 22;
interface Lane {
  id: string; kind: 'BLOOD' | 'LIFESTYLE'; name: string; unit: string; src: string; scale: string;
  values: (number | null)[]; blood?: Series; max: number; min: number; empty?: string; fmt: (v: number) => string;
}

function laneFromSeries(s: Series | undefined, weeks: string[], name: string): Lane | null {
  if (!s || !s.points.length) return null;
  const values = weeks.map((w, i) => {
    const end = weeks[i + 1];
    const inWeek = s.points.filter((p) => !p.held_back && p.date.slice(0, 10) >= w && (!end || p.date.slice(0, 10) < end));
    return inWeek.length ? inWeek[inWeek.length - 1].value : null;
  });
  const all = [...s.points.filter((p) => !p.held_back).map((p) => p.value), s.optimal_low ?? NaN, s.optimal_high ?? NaN].filter((v) => !Number.isNaN(v));
  const lo = Math.max(0, Math.floor(Math.min(...all) * 0.8)), hi = Math.ceil(Math.max(...all) * 1.15 * 10) / 10;
  return { id: s.name, kind: 'BLOOD', name, unit: `${s.unit} · meter`, src: '', scale: `${num(lo)} to ${num(hi)} · ${s.optimal_high != null && s.optimal_low != null ? `optimal ${num(s.optimal_low)} to ${num(s.optimal_high)}` : s.optimal_high != null ? `optimal under ${num(s.optimal_high)}` : s.optimal_low != null ? `optimal over ${num(s.optimal_low)}` : 'no optimal range'}`, values, blood: s, min: lo, max: hi, fmt: num };
}

function BloodsBesideLifestyle({ id, lines }: { id: string; lines: Note[] }) {
  const record = useRecord(id);
  const life = useAuthed<Life>(id ? `/api/clinician/${encodeURIComponent(id)}/lifestyle?days=154` : null);
  const thisMon = monday(iso(new Date()));
  const weeks = useMemo(() => Array.from({ length: W }, (_, i) => { const d = atNoon(thisMon); d.setDate(d.getDate() - (W - 1 - i) * 7); return iso(d); }), [thisMon]);
  const weekOf = (d: string) => weeks.findIndex((w, i) => d >= w && (i === W - 1 || d < weeks[i + 1]));

  const series = record.data?.meterbolic ?? [];
  const tg = series.find((s) => /trigly/i.test(s.name + s.display_name));
  const glu = series.find((s) => /glucose/i.test(s.name + s.display_name));
  const nut = life.data?.nutrition, act = life.data?.activity;

  const lanes: Lane[] = [];
  const t = laneFromSeries(tg, weeks, 'Triglycerides'); if (t) lanes.push(t);
  const g = laneFromSeries(glu, weeks, 'Fasting glucose'); if (g) lanes.push(g);

  const perWeek = <D extends { date: string },>(rows: D[] | undefined, f: (r: D) => number | null, agg: 'sum' | 'avg') =>
    weeks.map((_, i) => {
      const vals = (rows ?? []).filter((r) => weekOf(r.date) === i).map(f).filter((v): v is number => v != null);
      if (!vals.length) return null;
      return agg === 'sum' ? vals.reduce((a, b) => a + b, 0) : vals.reduce((a, b) => a + b, 0) / vals.length;
    });

  const lateCut = '21:00';
  const nutOk = nut?.status === 'ok';
  lanes.push({
    id: 'late', kind: 'LIFESTYLE', name: `Dinners after ${lateCut}`, unit: 'nights a week · food log', src: '', scale: '0 to 7 nights',
    values: nutOk ? perWeek(nut?.daily, (r) => (r.dinner ? (r.dinner >= lateCut ? 1 : 0) : null), 'sum') : Array(W).fill(null),
    min: 0, max: 7, empty: nutOk ? undefined : LIFE_SAY[nut?.status || 'unavailable'], fmt: (v) => `${v} of 7 nights`,
  });
  const actOk = act?.status === 'ok';
  const steps = actOk ? perWeek(act?.daily, (r) => r.steps, 'avg') : Array(W).fill(null);
  const stepMax = Math.max(10000, ...steps.filter((v): v is number => v != null));
  lanes.push({
    id: 'steps', kind: 'LIFESTYLE', name: 'Steps', unit: 'a day, average · phone', src: '', scale: `0 to ${stepMax.toLocaleString('en-GB')}`,
    values: steps, min: 0, max: stepMax, empty: actOk ? (steps.some((v) => v != null) ? undefined : 'No step data in these weeks') : LIFE_SAY[act?.status || 'unavailable'],
    fmt: (v) => Math.round(v / 100) * 100 >= 1000 ? (Math.round(v / 100) * 100).toLocaleString('en-GB') : String(Math.round(v)),
  });
  const sleep = actOk ? perWeek(act?.daily, (r) => r.sleep_hours, 'avg') : Array(W).fill(null);
  lanes.push({
    id: 'sleep', kind: 'LIFESTYLE', name: 'Sleep', unit: 'hours a night · phone', src: '', scale: '0 to 10 hours',
    values: sleep, min: 0, max: 10, empty: sleep.some((v) => v != null) ? undefined : actOk ? 'Not connected, so there’s nothing to line up yet' : LIFE_SAY[act?.status || 'unavailable'],
    fmt: (v) => `${v.toFixed(1)} h`,
  });

  const lastWithData = (() => { for (let i = W - 1; i >= 0; i--) if (lanes.some((l) => l.values[i] != null)) return i; return W - 1; })();
  const [hover, setHover] = useState<number | null>(null);
  const hw = hover ?? lastWithData;

  const planStart = lines.map((l) => l.created_at.slice(0, 10)).sort()[0];
  const planCol = planStart ? weekOf(planStart) : -1;

  // The four weeks before each blood reading, as averages.
  const readingDates = Array.from(new Set([...(tg?.points ?? []), ...(glu?.points ?? [])].filter((p) => !p.held_back).map((p) => p.date.slice(0, 10)))).sort().slice(-4);
  const rows = readingDates.map((d) => {
    const from = iso(new Date(atNoon(d).getTime() - 28 * 86400000));
    const inWin = <R extends { date: string },>(xs?: R[]) => (xs ?? []).filter((x) => x.date >= from && x.date < d);
    const dins = inWin(nut?.daily).filter((r) => r.dinner);
    const late = dins.filter((r) => (r.dinner as string) >= lateCut).length;
    const st = inWin(act?.daily).map((r) => r.steps).filter((v): v is number => v != null);
    const weeksWith = new Set([...dins.map((r) => monday(r.date)), ...inWin(act?.daily).filter((r) => r.steps != null || r.sleep_hours != null).map((r) => monday(r.date))]).size;
    const at = (s?: Series) => s?.points.find((p) => p.date.slice(0, 10) === d && !p.held_back);
    const tgv = at(tg), gv = at(glu);
    return {
      d, tg: tgv ? num(tgv.value) : '—', tgOut: tgv && tg && judge({ ...tg, points: [tgv] }).rs !== 'clear',
      glu: gv ? num(gv.value) : '—', gluOut: gv && glu && judge({ ...glu, points: [gv] }).rs !== 'clear',
      late: dins.length ? `${(late / 4).toFixed(1)} a week` : 'nothing logged',
      steps: st.length ? Math.round(st.reduce((a, b) => a + b, 0) / st.length).toLocaleString('en-GB') : 'nothing logged',
      cov: `${Math.min(4, weeksWith)} of 4`, covLow: weeksWith < 2,
    };
  });

  const ticks = [0, 5, 10, 15, W - 1];
  return (
    <section id="bloods" data-tour="between-bloods" style={{ ...card, border: `1px solid ${T.lineHi}`, scrollMarginTop: 24 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 280 }}>
          <h3 style={h3}>Bloods beside lifestyle</h3>
          <div style={{ fontSize: 14, color: T.muted, marginTop: 2, maxWidth: 760, textWrap: 'pretty' }}>Every row uses the same weeks, left to right. Each row has its own scale, written under its name, so nothing is plotted against the wrong units. Hover a week to read every row at that point.</div>
        </div>
        <div style={{ fontSize: 13, fontWeight: 800, color: T.text, background: T.cardHi, border: `1px solid ${T.lineHi}`, borderRadius: 999, padding: '7px 14px', whiteSpace: 'nowrap' }}>Week of {fmtDay(weeks[hw])}</div>
      </div>
      {record.loading && !record.data ? <div style={{ marginTop: 16, color: T.muted }}>Reading the record…</div> : (
        <div style={{ overflowX: 'auto', marginTop: 18 }} onMouseLeave={() => setHover(null)}>
          <div style={{ minWidth: 940 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '240px minmax(0,1fr) 150px', gap: 16, paddingBottom: 8 }}>
              <span />
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${W},minmax(0,1fr))`, gap: 2 }}>
                {planCol >= 0 && <span style={{ gridRow: 1, gridColumn: `${planCol + 1} / span ${Math.min(6, W - planCol)}`, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '3px 7px', borderRadius: 6, background: T.limeSoft, color: T.lime }}>● Plan agreed {fmtDay(planStart)}</span>}
              </div>
              <span style={{ ...eyebrow, letterSpacing: '.12em', alignSelf: 'end' }}>THAT WEEK</span>
            </div>
            {lanes.map((ln) => {
              const isBlood = ln.kind === 'BLOOD';
              const span = ln.max - ln.min || 1;
              const yPct = (v: number) => (1 - (v - ln.min) / span) * 100;
              const h = isBlood ? 94 : 76;
              const v = ln.values[hw];
              const pts = ln.values.map((val, i) => (val == null ? null : { x: i + 0.5, y: yPct(val), v: val, i })).filter(Boolean) as { x: number; y: number; v: number; i: number }[];
              const s = ln.blood;
              const lastBlood = isBlood && s ? [...s.points].reverse().find((p) => !p.held_back && p.date.slice(0, 10) < (weeks[hw + 1] ?? '9999')) : null;
              return (
                <div key={ln.id} style={{ display: 'grid', gridTemplateColumns: '240px minmax(0,1fr) 150px', gap: 16, alignItems: 'center', borderTop: `1px solid ${T.line}`, padding: '7px 0' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.1em', padding: '2px 6px', borderRadius: 4, color: isBlood ? T.ink : T.muted, background: isBlood ? T.lime : T.cardHi }}>{ln.kind}</span>
                      <b style={{ fontSize: 14 }}>{ln.name}</b>
                    </div>
                    <div style={{ fontSize: 12, color: T.dim, marginTop: 3 }}>{ln.unit}</div>
                    <div style={{ fontSize: 12, color: T.muted }}>scale {ln.scale}</div>
                  </div>
                  <div style={{ position: 'relative', height: h }}>
                    <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: `repeat(${W},minmax(0,1fr))` }}>
                      {weeks.map((w, i) => <div key={w} onMouseEnter={() => setHover(i)} style={{ borderRadius: 4, background: i === hw ? T.cardHi : 'transparent' }} />)}
                    </div>
                    {ln.empty ? (
                      <div style={{ position: 'absolute', inset: '6px 0', border: `1px dashed ${T.lineHi}`, borderRadius: 8, display: 'flex', alignItems: 'center', padding: '0 12px', fontSize: 12, color: T.dim, pointerEvents: 'none' }}>{ln.empty}</div>
                    ) : isBlood && s ? (
                      <>
                        {(s.optimal_high != null || s.optimal_low != null) && (
                          <div style={{ position: 'absolute', left: 0, right: 0, pointerEvents: 'none', top: `${s.optimal_high != null ? Math.max(0, yPct(s.optimal_high)) : 0}%`, bottom: `${s.optimal_low != null ? Math.max(0, 100 - yPct(s.optimal_low)) : 0}%`, background: T.limeSoft, borderTop: `1px dashed ${T.lime}`, borderBottom: `1px dashed ${T.lime}` }} />
                        )}
                        <svg viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }} aria-hidden>
                          <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ')} fill="none" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ stroke: T.muted }} />
                        </svg>
                        {pts.map((p) => {
                          const c = judge({ ...s, points: [{ date: weeks[p.i], value: p.v }] }).rs === 'clear' ? T.lime : T.orange;
                          return (
                            <React.Fragment key={p.i}>
                              <span style={{ position: 'absolute', pointerEvents: 'none', width: 12, height: 12, margin: '-6px 0 0 -6px', borderRadius: '50%', border: '2px solid var(--pp-bg)', left: `${(p.x / W) * 100}%`, top: `${p.y}%`, background: c }} />
                              <span style={{ position: 'absolute', pointerEvents: 'none', fontSize: 11, fontWeight: 800, transform: 'translate(10px,-50%)', left: `${(p.x / W) * 100}%`, top: `${p.y}%`, color: c }}>{num(p.v)}</span>
                            </React.Fragment>
                          );
                        })}
                      </>
                    ) : (
                      <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: `repeat(${W},minmax(0,1fr))`, gap: 3, alignItems: 'end', pointerEvents: 'none' }}>
                        {ln.values.map((val, i) => (
                          <div key={i} style={val == null
                            ? { height: 0, borderTop: `2px dotted ${T.lineHi}` }
                            : { height: `${Math.max(4, ((val - ln.min) / span) * 100)}%`, borderRadius: '3px 3px 0 0', background: i === hw ? T.text : T.muted, opacity: i === hw ? 1 : 0.75 }} />
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    {ln.empty ? (
                      <><div style={{ fontWeight: 800, fontSize: 15 }}>—</div><div style={{ fontSize: 12, color: T.dim }}>{ln.empty.toLowerCase()}</div></>
                    ) : isBlood ? (
                      <><div style={{ fontWeight: 800, fontSize: 15, color: v != null ? T.text : T.muted }}>{v != null ? `${num(v)} ${s?.unit ?? ''}` : 'no reading'}</div>
                        <div style={{ fontSize: 12, color: T.dim }}>{v != null ? `week of ${fmtDay(weeks[hw])}` : lastBlood ? `last: ${num(lastBlood.value)} on ${fmtDay(lastBlood.date)}` : 'none before this week'}</div></>
                    ) : (
                      <><div style={{ fontWeight: 800, fontSize: 15, color: v != null ? T.text : T.muted }}>{v != null ? ln.fmt(v) : 'not logged'}</div><div style={{ fontSize: 12, color: T.dim }}>week of {fmtDay(weeks[hw])}</div></>
                    )}
                  </div>
                </div>
              );
            })}
            <div style={{ display: 'grid', gridTemplateColumns: '240px minmax(0,1fr) 150px', gap: 16, paddingTop: 6, borderTop: `1px solid ${T.line}` }}>
              <span />
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${W},minmax(0,1fr))`, gap: 2 }}>
                {ticks.map((i) => <span key={i} style={{ gridRow: 1, gridColumn: `${i + 1} / span 3`, fontSize: 11, color: T.dim, whiteSpace: 'nowrap' }}>{fmtDay(weeks[i])}</span>)}
              </div>
              <span />
            </div>
          </div>
        </div>
      )}
      {rows.length > 0 && (
        <div style={{ marginTop: 26 }}>
          <div style={eyebrow}>THE FOUR WEEKS BEFORE EACH READING</div>
          <div style={{ overflowX: 'auto' }}>
            <div style={{ minWidth: 820 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '110px repeat(4,minmax(0,1fr)) 130px', gap: 14, fontSize: 11, fontWeight: 800, letterSpacing: '.08em', color: T.dim, padding: '12px 0 8px', borderBottom: `1px solid ${T.lineHi}` }}>
                <span>READING</span><span>TRIGLYCERIDES</span><span>FASTING GLUCOSE</span><span>DINNERS AFTER {lateCut}</span><span>STEPS A DAY</span><span>WEEKS WITH DATA</span>
              </div>
              {rows.map((r) => (
                <div key={r.d} style={{ display: 'grid', gridTemplateColumns: '110px repeat(4,minmax(0,1fr)) 130px', gap: 14, fontSize: 15, padding: '11px 0', borderBottom: `1px solid ${T.line}`, fontVariantNumeric: 'tabular-nums' }}>
                  <b>{fmtDay(r.d)}</b>
                  <b style={{ color: r.tg === '—' ? T.dim : r.tgOut ? T.orange : T.lime }}>{r.tg}</b>
                  <b style={{ color: r.glu === '—' ? T.dim : r.gluOut ? T.orange : T.lime }}>{r.glu}</b>
                  <span style={{ color: r.late === 'nothing logged' ? T.dim : T.text }}>{r.late}</span>
                  <span style={{ color: r.steps === 'nothing logged' ? T.dim : T.text }}>{r.steps}</span>
                  <span style={{ fontWeight: 700, color: r.covLow ? T.amber : T.lime }}>{r.cov}</span>
                </div>
              ))}
            </div>
          </div>
          <div style={{ fontSize: 13, color: T.muted, marginTop: 10, maxWidth: 760, textWrap: 'pretty' }}>
            Averages over the four weeks before each test. {rows.length < 6 ? `${rows.length} reading${rows.length === 1 ? ' is' : 's are'} too few to show that one moves the other, so MeO lines them up and doesn’t compute a relationship.` : 'MeO lines them up and doesn’t compute a relationship.'} Reading the pattern is up to you.
          </div>
        </div>
      )}
    </section>
  );
}

// ─── 3. CGM ──────────────────────────────────────────────────────────────────

function CgmDay({ name }: { name: string }) {
  return (
    <section style={card}>
      <h3 style={h3}>One CGM day, meal by meal</h3>
      <div style={{ fontSize: 14, color: T.muted, marginTop: 2 }}>Glucose on one time axis with what {name === 'them' ? 'they' : name} logged, a day at a time. Shown together; MeO doesn’t say what caused what.</div>
      <div style={{ marginTop: 16, border: `1px dashed ${T.lineHi}`, borderRadius: 12, padding: '18px 20px', fontSize: 14, color: T.muted }}>
        No CGM data on file. When a sensor is connected through the MeO phone app, each day shows here: the glucose trace, every logged meal on it, and the peak and time over 7.8 after each.
      </div>
    </section>
  );
}

// ─── 4. Timeline ─────────────────────────────────────────────────────────────

type Who = 'pt' | 'meo' | 'you';
interface Ev { d: string; who: Who; t: string; s: string; tag?: string; link?: boolean }

function Timeline({ id, name, events, sessionDate }: { id: string; name: string; events: Ev[]; sessionDate?: string }) {
  const [filter, setFilter] = useState<'all' | Who>('all');
  const [showBefore, setShowBefore] = useState(false);
  const sorted = [...events].sort((a, b) => (a.d < b.d ? 1 : -1));
  const after = sessionDate ? sorted.filter((e) => e.d >= sessionDate) : sorted;
  const before = sessionDate ? sorted.filter((e) => e.d < sessionDate) : [];
  const pick = (xs: Ev[]) => (filter === 'all' ? xs : xs.filter((e) => e.who === filter));
  const count = (w: 'all' | Who) => (w === 'all' ? after.length : after.filter((e) => e.who === w).length);
  const WHO: Record<Who, [string, string]> = { pt: [name === 'them' ? 'Patient' : name, T.text], meo: ['MeO', T.agent], you: ['You', T.lime] };
  const Row = ({ e, faded }: { e: Ev; faded?: boolean }) => (
    <div style={{ display: 'grid', gridTemplateColumns: '80px 34px minmax(0,1fr)', padding: '11px 0', alignItems: 'start', opacity: faded ? 0.8 : 1 }}>
      <span style={{ fontSize: 13, color: T.dim, paddingTop: 2 }}>{fmtDay(e.d)}</span>
      <span style={{ display: 'flex', justifyContent: 'center', paddingTop: 6 }}>
        {e.who === 'meo'
          ? <span style={{ width: 10, height: 10, background: T.agent, transform: 'rotate(45deg)', boxShadow: '0 0 0 4px var(--pp-bg)' }} />
          : <span style={{ width: 12, height: 12, borderRadius: '50%', background: WHO[e.who][1], boxShadow: '0 0 0 4px var(--pp-bg)' }} />}
      </span>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.06em', color: WHO[e.who][1] }}>{WHO[e.who][0]}</span>
          <span style={{ fontWeight: 700 }}>{e.t}</span>
          {e.tag && <span style={{ fontSize: 11, fontWeight: 700, color: T.muted, border: `1px solid ${T.lineHi}`, borderRadius: 999, padding: '1px 8px' }}>{e.tag}</span>}
        </div>
        {e.s && <div style={{ fontSize: 14, color: T.muted, marginTop: 2 }}>{e.s}</div>}
        {e.link && <Link href={`/clinician/patients/${id}/review`} style={{ display: 'inline-block', color: T.lime, fontWeight: 700, fontSize: 13, marginTop: 4, textDecoration: 'none' }}>Decide in Review →</Link>}
      </div>
    </div>
  );
  return (
    <section style={{ maxWidth: 860 }} data-tour="between-timeline">
      <h3 style={h3}>Everything that happened, newest first</h3>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        {(['all', 'pt', 'meo', 'you'] as const).map((k) => (
          <button key={k} className="mc-press" aria-pressed={filter === k} onClick={() => setFilter(k)}
            style={{ border: `1px solid ${filter === k ? T.lime : T.lineHi}`, background: filter === k ? T.lime : 'transparent', color: filter === k ? T.ink : T.text, borderRadius: 999, padding: '7px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
            {k === 'all' ? 'All' : WHO[k][0]} · {count(k)}
          </button>
        ))}
      </div>
      <div style={{ position: 'relative', marginTop: 16 }}>
        <div style={{ position: 'absolute', left: 96, top: 6, bottom: 6, width: 2, background: T.line }} />
        {pick(after).length === 0 && <div style={{ padding: '12px 0 12px 114px', color: T.muted }}>Nothing stored{sessionDate ? ' since the plan was agreed' : ''}. A quiet record means MeO can’t see the gap, not that nothing happened.</div>}
        {pick(after).map((e, i) => <Row key={`${e.d}${e.t}${i}`} e={e} />)}
        {before.length > 0 && (
          <button onClick={() => setShowBefore((v) => !v)} aria-expanded={showBefore}
            style={{ margin: '8px 0 0 114px', border: 0, background: 'none', color: T.muted, fontWeight: 700, fontSize: 13, cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>
            {showBefore ? 'Hide what came before the plan' : `Show ${before.length} event${before.length === 1 ? '' : 's'} before the plan was agreed`}
          </button>
        )}
        {showBefore && pick(before).map((e, i) => <Row key={`b${e.d}${e.t}${i}`} e={e} faded />)}
      </div>
    </section>
  );
}

// ─── The tab ─────────────────────────────────────────────────────────────────

const KIND: Record<string, string> = { panel: 'Lipid reading on the meter', insulin: 'Clinic insulin panel', body: 'Body measurements' };

export default function BetweenPage() {
  const id = usePatientId();
  const patient = usePatient(id);
  const name = firstName(patient.data?.patient_name);
  const between = useBetween(id);
  const record = useRecord(id);
  const { settings, activity } = usePractitioner();
  const decisions = useAuthed<Record<string, { choice: string; at?: string }>>(id ? `/api/practitioner/decisions/${encodeURIComponent(id)}` : null);
  const lines = plans(between.data);
  const planStart = lines.map((l) => l.created_at.slice(0, 10)).sort()[0];

  const events = useMemo(() => {
    const out: Ev[] = [];
    const b = between.data;
    for (const r of b?.readings ?? []) {
      if (!r.date) continue;
      const lohi = Object.entries(r.beyond_range ?? {}).map(([k, f]) => `${k === 'Triglyceride' ? 'triglycerides' : k === 'Cholesterol' ? 'total cholesterol' : k} ${f === 'lo' ? 'Lo' : 'Hi'} on the meter, no number`);
      out.push({ d: r.date.slice(0, 10), who: 'pt', t: KIND[r.kind || ''] || 'Entry', tag: 'reading', s: `${r.marker_count} marker${r.marker_count === 1 ? '' : 's'}${r.captured_by ? ` · ${r.captured_by === 'typed' ? 'typed from the meter' : r.captured_by}` : ''}${r.bas != null ? ` · score ${num(r.bas)}` : ''}${lohi.length ? ` · ${lohi.join(', ')}` : ''}` });
    }
    // Meals, one row per week rather than one per evening.
    const meals = new Map<string, { n: number; ok: number; line: string }>();
    for (const m of b?.meal_log ?? []) {
      const w = monday(m.at.slice(0, 10));
      const cur = meals.get(w) ?? { n: 0, ok: 0, line: m.line };
      cur.n += 1; if (m.meets_line) cur.ok += 1;
      meals.set(w, cur);
    }
    for (const [w, m] of meals) out.push({ d: w, who: 'pt', t: `Logged ${m.n} meal${m.n === 1 ? '' : 's'} in the week of ${fmtDay(w)}`, tag: 'food log', s: `in time for “${m.line}” ${m.ok} of ${m.n}` });
    for (const c of b?.commitments ?? []) {
      const when = c.committed_at || c.created_at;
      if (when && c.commitment) out.push({ d: when.slice(0, 10), who: 'pt', t: `Told MeO: “${c.commitment}”`, tag: 'chat', s: c.timeframe || '' });
    }
    const byDay = new Map<string, Note[]>();
    for (const l of lines) byDay.set(l.created_at.slice(0, 10), [...(byDay.get(l.created_at.slice(0, 10)) ?? []), l]);
    for (const [d, ls] of byDay) out.push({ d, who: 'you', t: `Added ${ls.length} plan line${ls.length === 1 ? '' : 's'}`, s: ls.map((l) => l.body.toLowerCase()).join(' · ') });
    for (const n of (b?.notes ?? []).filter((x) => x.kind !== 'plan')) out.push({ d: n.created_at.slice(0, 10), who: 'you', t: `Wrote ${name === 'them' ? 'them' : name} a note`, s: `“${n.body.length > 110 ? `${n.body.slice(0, 110)}…` : n.body}”` });
    for (const [m, dcs] of Object.entries(decisions.data ?? {})) if (m !== 'panel' && dcs.at) out.push({ d: dcs.at.slice(0, 10), who: 'you', t: `Your call on ${m}: ${dcs.choice.toLowerCase()}`, s: '' });
    for (const s of record.data?.meterbolic ?? []) {
      for (const p of s.points) if (p.held_back) out.push({ d: p.date.slice(0, 10), who: 'meo', t: `Held back ${s.display_name} ${num(p.value)} as implausible`, s: 'Outside what a home meter can plausibly read. Kept off the charts and the score until you decide.', link: !decisions.data?.[s.display_name] });
      const j = judge(s, settings?.rules);
      if (j.rs === 'sent' && j.latest) out.push({ d: j.latest.date.slice(0, 10), who: 'meo', t: `Sent ${s.display_name.toLowerCase()} to your Review`, s: `${j.ruleText} (${num(j.latest.value)} ${s.unit})`, link: !decisions.data?.[s.display_name] });
    }
    const nudge = activity.nudges[id];
    if (nudge?.last) out.push({ d: nudge.last.slice(0, 10), who: 'meo', t: `Nudged ${name === 'them' ? 'them' : name}${nudge.count > 1 ? ` (${nudge.count} times in all)` : ''}`, s: 'In-app, under your reminder rules' });
    return out;
  }, [between.data, record.data, decisions.data, settings, activity, id, name, lines]);

  return (
    <Screen header={<PatientHeader id={id} title="Between consultations" sub={(nm) => `${nm} · what you’d otherwise open with “So, how’s it been?”`} />}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: T.lime }}>BETWEEN CONSULTATIONS{planStart ? ` · ${fmtDay(planStart).toUpperCase()} TO TODAY` : ''}</div>
          <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.01em', marginTop: 8 }}>What you’d otherwise open with “So, how’s it been?”</div>
        </div>
        {between.loading && !between.data ? <div style={{ color: T.muted }}>Reading the record…</div> : <PlanGrid lines={lines} />}
        <BloodsBesideLifestyle id={id} lines={lines} />
        <CgmDay name={name} />
        <Timeline id={id} name={name} events={events} sessionDate={planStart} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: T.muted }}><Diamond size={7} />Every row here is stored or counted. Nothing on this screen is generated.</div>
      </div>
    </Screen>
  );
}
