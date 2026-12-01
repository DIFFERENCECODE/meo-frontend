'use client';

/**
 * Trends, patient v2 (handoff screen 3). One chart per marker on its own
 * scale, lifestyle on the same weeks, and the four weeks before a chosen
 * reading shaded on every chart. Weeks with nothing recorded draw as a dotted
 * baseline. Side by side is never presented as cause.
 */

import React, { useMemo, useState } from 'react';
import {
  Btn, C, DayGrid, Glyph, Label, MARKERS, Page, RangeBar, Row, STATUS_TEXT, day, drName, fmt, history, inBand, panels,
  useLifestyleV2, useNotes, usePractitioner, useRecord, useWidth, type Marker, type RecordData,
} from './kit';

const WEEK = 7 * 86400000;
const t = (iso: string) => new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso).getTime();

interface Axis { start: number; end: number; x: (ms: number) => number; weeks: number[]; w: number }

function useAxis(rec: RecordData | null, w: number): Axis {
  return useMemo(() => {
    const ps = panels(rec);
    const now = Date.now();
    const first = ps.length ? t(ps[ps.length - 1].date as string) : now - 12 * WEEK;
    const start = Math.max(first - 2 * WEEK, now - 52 * WEEK);
    const end = now + WEEK / 2;
    const L = 40, R = 14;
    const x = (ms: number) => L + ((ms - start) / (end - start)) * Math.max(1, w - L - R);
    const weeks: number[] = [];
    for (let s = start; s < end; s += WEEK) weeks.push(s);
    return { start, end, x, weeks, w };
  }, [rec, w]);
}

function Window({ ax, sel, h, y0 = 4 }: { ax: Axis; sel: string | null; h: number; y0?: number }) {
  if (!sel) return null;
  const e = t(sel), s = e - 4 * WEEK;
  return <rect x={ax.x(s)} y={y0} width={Math.max(0, ax.x(e) - ax.x(s))} height={h} fill={C.win} />;
}

function MarkerChart({ m, rec, ax, sel, onPick, planFrom }: { m: Marker; rec: RecordData; ax: Axis; sel: string | null; onPick: (d: string) => void; planFrom: string | null }) {
  const H = 132, top = 8, bot = 116;
  const [lo, hi] = m.axis;
  const hist = history(rec, m.key);
  const y = (v: number) => bot - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (bot - top);
  const ok = hist.filter((p) => !p.held);
  const ticks = Array.from(new Set([lo, m.band[0], Math.min(hi, m.band[1]), hi])).filter((v) => v >= lo && v <= hi);
  return (
    <div style={{ position: 'relative', height: H }}>
      <svg width={ax.w} height={H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }} aria-hidden>
        <Window ax={ax} sel={sel} h={bot - top} y0={top} />
        <rect x={ax.x(ax.start)} y={y(Math.min(hi, m.band[1]))} width={ax.x(ax.end) - ax.x(ax.start)} height={y(m.band[0]) - y(Math.min(hi, m.band[1]))} fill={C.bandFill} opacity={0.85} />
        {[m.band[0], Math.min(hi, m.band[1])].filter((v) => v > lo && v < hi).map((v) => <line key={v} x1={ax.x(ax.start)} x2={ax.x(ax.end)} y1={y(v)} y2={y(v)} stroke={C.lime} strokeDasharray="3 3" />)}
        <line x1={ax.x(ax.start)} x2={ax.x(ax.end)} y1={bot} y2={bot} stroke={C.rule} />
        {planFrom && <line x1={ax.x(t(planFrom))} x2={ax.x(t(planFrom))} y1={top} y2={bot} stroke={C.lime} strokeDasharray="2 4" />}
        {ok.length > 1 && <polyline fill="none" stroke="#dfe8e3" strokeWidth={1.75} strokeLinejoin="round" points={ok.map((p) => `${ax.x(t(p.date))},${y(p.v)}`).join(' ')} />}
        {ok.map((p) => <circle key={p.date} cx={ax.x(t(p.date))} cy={y(p.v)} r={4.5} fill={inBand(m, p.v) ? C.lime : C.orange} />)}
        {hist.filter((p) => p.held).map((p) => (
          <rect key={`h${p.date}`} x={ax.x(t(p.date)) - 5} y={y(Math.min(hi, Math.max(lo, p.v))) - 5} width={10} height={10} fill={C.page} stroke={C.teal} strokeWidth={1.5} transform={`rotate(45 ${ax.x(t(p.date))} ${y(Math.min(hi, Math.max(lo, p.v)))})`} />
        ))}
        {sel && hist.find((p) => p.date === sel) && (() => { const p = hist.find((q) => q.date === sel)!; return <circle cx={ax.x(t(p.date))} cy={y(p.v)} r={8.5} fill="none" stroke={C.ink} strokeWidth={1.5} />; })()}
      </svg>
      {ticks.map((v) => <div key={v} style={{ position: 'absolute', left: 0, width: 32, textAlign: 'right', fontSize: 11, color: C.faint, top: y(v) - 7 }}>{fmt(v, 1)}</div>)}
      {ok.map((p) => (
        <div key={`l${p.date}`} style={{ position: 'absolute', transform: 'translateX(-50%)', fontSize: 12, fontWeight: 600, left: ax.x(t(p.date)), top: Math.max(0, y(p.v) - 24), color: inBand(m, p.v) ? C.lime : C.orange, pointerEvents: 'none' }}>{fmt(p.v)}</div>
      ))}
      {hist.map((p) => (
        <button key={`b${p.date}`} aria-label={`${m.name} ${day(p.date)}: show the 4 weeks before`} onClick={() => onPick(p.date)}
          style={{ position: 'absolute', width: 32, height: 32, margin: '-16px 0 0 -16px', borderRadius: 16, border: 'none', background: 'transparent', cursor: 'pointer', left: ax.x(t(p.date)), top: y(Math.min(hi, Math.max(lo, p.v))) }} />
      ))}
      {hist.length === 1 && <div style={{ position: 'absolute', left: 44, top: 44, maxWidth: 260, fontSize: 13, lineHeight: 1.45, color: C.body }}>One reading so far. Your next one shows which way it’s moving.</div>}
      {hist.length === 0 && <div style={{ position: 'absolute', left: 44, top: 50, fontSize: 13, color: C.faint }}>Nothing recorded</div>}
    </div>
  );
}

/** Weekly values on the shared axis: bars, or a dotted baseline for an empty week. */
function WeekChart({ ax, sel, values, max, goal, fmtV }: { ax: Axis; sel: string | null; values: (number | null)[]; max: number; goal?: number | null; fmtV: (v: number) => string }) {
  const H = 100, top = 4, bot = 84;
  const bw = Math.max(4, (ax.x(ax.start + WEEK) - ax.x(ax.start)) * 0.62);
  const y = (v: number) => bot - (Math.min(max, v) / max) * (bot - top);
  return (
    <div style={{ position: 'relative', height: H + 4 }}>
      <svg width={ax.w} height={H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }} aria-hidden>
        <Window ax={ax} sel={sel} h={bot - top} y0={top} />
        <line x1={ax.x(ax.start)} x2={ax.x(ax.end)} y1={bot} y2={bot} stroke={C.rule} />
        {goal != null && <line x1={ax.x(ax.start)} x2={ax.x(ax.end)} y1={y(goal)} y2={y(goal)} stroke={C.lime} strokeWidth={1.5} strokeDasharray="5 4" />}
        {ax.weeks.map((s, i) => {
          const v = values[i];
          const cx = ax.x(s + WEEK / 2);
          return v == null
            ? <line key={s} x1={cx - bw / 2} x2={cx + bw / 2} y1={bot - 1} y2={bot - 1} stroke={C.faint} strokeWidth={2} strokeDasharray="2 3" />
            : <rect key={s} x={cx - bw / 2} y={y(v)} width={bw} height={Math.max(1, bot - y(v))} rx={2} fill="#c9d8d1" />;
        })}
      </svg>
      {[0, max].map((v) => <div key={v} style={{ position: 'absolute', left: 0, width: 32, textAlign: 'right', fontSize: 11, color: C.faint, top: y(v) - 7 }}>{fmtV(v)}</div>)}
    </div>
  );
}

export function TrendsV2() {
  const rec = useRecord();
  const life = useLifestyleV2(182);
  const notes = useNotes();
  const pr = usePractitioner();
  const dr = drName(pr.data?.practitioner?.name);
  const [ref, w] = useWidth<HTMLDivElement>();
  const ax = useAxis(rec.data, w);
  const ps = panels(rec.data);
  const [sel, setSel] = useState<string | null>(null);
  const plan = (notes.data ?? []).filter((n) => n.kind === 'plan');
  const planFrom = plan.length ? plan.map((n) => n.created_at.slice(0, 10)).sort()[0] : null;

  const nut = life.data?.nutrition.daily ?? [];
  const act = life.data?.activity.daily ?? [];
  const weekly = (rows: { date: string }[], f: (rs: never[]) => number | null) =>
    ax.weeks.map((s) => { const rs = rows.filter((r) => { const x = t(r.date); return x >= s && x < s + WEEK; }); return rs.length ? f(rs as never[]) : null; });
  const late = weekly(nut.filter((d) => d.dinner), (rs: { dinner: string }[]) => rs.filter((d) => d.dinner > '20:30').length);
  const steps = weekly(act.filter((d) => d.steps != null), (rs: { steps: number }[]) => rs.reduce((a, d) => a + d.steps, 0) / rs.length);
  const sleep = weekly(act.filter((d) => d.sleep_hours != null), (rs: { sleep_hours: number }[]) => rs.reduce((a, d) => a + d.sleep_hours, 0) / rs.length);
  const stepMax = Math.max(10000, ...steps.map((v) => v ?? 0));
  const ticks = ax.weeks.filter((_, i) => i % Math.max(1, Math.ceil(ax.weeks.length / 7)) === 0);

  const before = (d: string) => {
    const e = t(d), s = e - 4 * WEEK;
    const inW = (x: string) => t(x) >= s && t(x) < e;
    const n = nut.filter((x) => x.dinner && inW(x.date));
    const st = act.filter((x) => x.steps != null && inW(x.date));
    const sl = act.filter((x) => x.sleep_hours != null && inW(x.date));
    const wk = new Set([...n, ...st, ...sl].map((x) => Math.floor((t(x.date) - s) / WEEK))).size;
    return {
      late: n.length ? `${n.filter((x) => (x.dinner ?? '') > '20:30').length} of ${n.length}` : 'nothing recorded',
      steps: st.length ? Math.round(st.reduce((a, x) => a + (x.steps ?? 0), 0) / st.length).toLocaleString('en-GB') : 'nothing recorded',
      sleep: sl.length ? `${(sl.reduce((a, x) => a + (x.sleep_hours ?? 0), 0) / sl.length).toFixed(1)} h` : 'nothing recorded',
      weeks: `${wk} of 4 weeks`,
    };
  };

  const heldAll = ps.flatMap((r) => Object.keys(r.held_back ?? {}).map((k) => ({ k, date: r.date as string })));
  const sleepOff = !act.some((d) => d.sleep_hours != null);
  const latest = ps[0];

  return (
    <Page title="Trends" sub="Your readings and your days on the same weeks, each with its own scale. They’re shown side by side; MeO doesn’t say what caused what.">
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13, color: C.mut, marginTop: -24 }}>
        <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}><Glyph kind="todo" size={8} />Yours to do</span>
        <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}><Glyph kind="meo" size={7} />MeO did this</span>
        <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}><span style={{ width: 18, height: 9, background: C.bandFill, border: `1px dashed ${C.lime}` }} />Your optimal range</span>
        <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}><span style={{ width: 18, borderTop: `2px dotted ${C.faint}` }} />Nothing recorded</span>
        <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}><span style={{ width: 18, height: 9, background: C.win }} />4 weeks before the reading you pick</span>
      </div>

      <section>
        <Label color={C.lime}>Next for you</Label>
        <Row style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <Glyph kind="todo" />
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontSize: 17, fontWeight: 600 }}>Take your next fasted lipid reading</div>
            <div style={{ fontSize: 14, color: C.mut }}>{latest ? `Your last one was ${day(latest.date)}. ` : ''}Every reading adds a point to each chart below.</div>
          </div>
          <Btn primary small href="/test">Start guided test</Btn>
        </Row>
        {sleepOff && (
          <Row style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <Glyph kind="todo" />
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 17, fontWeight: 600 }}>Connect sleep from your phone</div>
              <div style={{ fontSize: 14, color: C.mut }}>Without sleep data there is nothing to show either of you.</div>
            </div>
            <Btn small href="/connectors">Connect sleep</Btn>
          </Row>
        )}
      </section>

      {/* Bloods */}
      <section data-tour="trend-bloods">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', paddingBottom: 6 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Label>Your bloods · fasted readings</Label>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>Where each one is, and how it’s moved</h2>
          </div>
          <span style={{ fontSize: 14, color: C.mut }}>Tap a reading to line up the 4 weeks before it</span>
        </div>
        <div className="v2-chartrow" style={{ paddingTop: 10 }}>
          <div />
          <div ref={ref} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
            {ps.slice().reverse().map((r) => (
              <button key={r.series} className="v2-press" onClick={() => setSel(sel === r.date ? null : r.date)}
                style={{ height: 34, padding: '0 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', border: `1px solid ${sel === r.date ? C.lime : C.ctl}`, background: sel === r.date ? C.limeTint : 'transparent', color: sel === r.date ? C.lime : C.ink }}>
                {day(r.date)}
              </button>
            ))}
            {planFrom && <span style={{ fontSize: 12, fontWeight: 600, color: C.lime, alignSelf: 'center' }}>· {dr}’s plan from {day(planFrom)} (dashed line)</span>}
          </div>
        </div>
        {rec.data && w > 0 && MARKERS.map((m) => {
          const hist = history(rec.data, m.key);
          const last = hist[hist.length - 1];
          const lastOk = [...hist].reverse().find((p) => !p.held);
          return (
            <div key={m.key} className="v2-chartrow" style={{ padding: '22px 0 14px', borderTop: `1px solid ${C.rule}` }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
                  <span style={{ fontSize: 17, fontWeight: 600 }}>{m.name}</span>
                  <span style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                    <span style={{ fontSize: 26, fontWeight: 600, color: !last ? C.faint : last.held ? C.mut : inBand(m, last.v) ? C.lime : C.orange }}>{!last ? '—' : last.held ? '—' : fmt(last.v)}</span>
                    <span style={{ fontSize: 12, color: C.mut }}>mmol/L</span>
                  </span>
                </div>
                <span style={{ fontSize: 14, color: !lastOk ? C.faint : inBand(m, lastOk.v) ? C.lime : C.orange }}>
                  {!lastOk ? 'Nothing recorded yet' : `${inBand(m, lastOk.v) ? 'In' : lastOk.v > m.band[1] ? 'Above' : 'Below'} your optimal range · ${day(lastOk.date)}`}
                </span>
                <RangeBar m={m} value={lastOk?.v ?? null} earlier={hist.filter((p) => !p.held && p !== lastOk).slice(-4).map((p) => p.v)} />
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: C.faint }}>
                  <span>optimal {m.target}</span><span>{hist.length} reading{hist.length === 1 ? '' : 's'}</span>
                </div>
                {last?.held && (
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', paddingTop: 4 }}>
                    <span style={{ paddingTop: 6 }}><Glyph kind="meo" size={7} /></span>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <span style={{ fontSize: 14, fontWeight: 600 }}>Waiting for {dr} to check this reading</span>
                      <span style={{ fontSize: 13, lineHeight: 1.45, color: C.mut }}>Your meter read {fmt(last.v)} on {day(last.date)}, outside what a home meter usually reads, so it’s left off the line until then.</span>
                    </div>
                  </div>
                )}
              </div>
              <MarkerChart m={m} rec={rec.data!} ax={ax} sel={sel} onPick={(d) => setSel(sel === d ? null : d)} planFrom={planFrom} />
            </div>
          );
        })}
        <div className="v2-chartrow" style={{ borderTop: `1px solid ${C.rule}` }}>
          <div />
          <div style={{ position: 'relative', height: 28 }}>
            {ticks.map((s) => <div key={s} style={{ position: 'absolute', top: 8, transform: 'translateX(-50%)', fontSize: 12, color: C.mut, whiteSpace: 'nowrap', left: ax.x(s) }}>{day(new Date(s).toISOString())}</div>)}
          </div>
        </div>
      </section>

      {/* Lifestyle */}
      <section data-tour="trend-days">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', paddingBottom: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Label>Your days · same weeks as above</Label>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>Meals, movement, sleep</h2>
          </div>
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.1em', color: C.device, border: '1px solid #3d7c84', borderRadius: 999, padding: '6px 12px' }}>FROM YOUR PHONE AND FOOD LOG</span>
        </div>
        {w > 0 && ([
          { group: 'MEAL TIMING', name: 'Dinners after 20:30', unit: 'dinners a week', src: 'food log', vals: late, max: 7, goal: null, fmtV: (v: number) => String(Math.round(v)), empty: 'No dinners logged yet. Log meals in the MeO phone app and they line up here.' },
          { group: 'MOVEMENT', name: 'Steps', unit: 'a day, weekly average', src: 'phone', vals: steps, max: stepMax, goal: life.data?.activity.step_target ?? null, fmtV: (v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v))), empty: 'No step data yet. Steps sync from your phone through the MeO app.' },
          { group: 'SLEEP', name: 'Sleep', unit: 'hours a night, weekly average', src: 'phone', vals: sleep, max: 10, goal: null, fmtV: (v: number) => `${Math.round(v)}h`, empty: 'Sleep isn’t connected, so there is nothing to show either of you yet.' },
        ]).map((l) => {
          const has = l.vals.some((v) => v != null);
          const lastV = [...l.vals].reverse().find((v) => v != null);
          return (
            <div key={l.name} className="v2-chartrow" style={{ padding: '18px 0 14px', borderTop: `1px solid ${C.rule}` }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.12em', color: C.faint }}>{l.group}</span>
                <span style={{ fontSize: 17, fontWeight: 600 }}>{l.name}</span>
                <span style={{ fontSize: 13, color: C.mut }}>{l.unit} · {l.src}</span>
                <span style={{ fontSize: 20, fontWeight: 600, paddingTop: 6, color: has ? C.ink : C.faint }}>{lastV != null ? (l.name === 'Sleep' ? `${lastV.toFixed(1)} h` : Math.round(lastV).toLocaleString('en-GB')) : 'nothing recorded'}</span>
                <span style={{ fontSize: 12, color: C.faint }}>{has ? 'latest week with data' : `0 of ${ax.weeks.length} weeks`}</span>
              </div>
              {has ? <WeekChart ax={ax} sel={sel} values={l.vals} max={l.max} goal={l.goal} fmtV={l.fmtV} /> : (
                <div style={{ boxSizing: 'border-box', minHeight: 84, border: '1px dashed #4a6a62', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, padding: '14px 18px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 14, lineHeight: 1.45, color: C.body, maxWidth: 440 }}>{l.empty}</span>
                  {l.name === 'Sleep' && <Btn small href="/connectors">Connect sleep</Btn>}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* The 4 weeks before each reading */}
      <section data-tour="trend-weeks" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Label>The 4 weeks before each reading</Label>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: C.body, maxWidth: 720 }}>Bloods move slowly, days move fast. Each row puts a reading next to how the four weeks before it went. Tap a row to shade those weeks above.</p>
        <div style={{ overflowX: 'auto' }}>
          <div style={{ minWidth: 900 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '0.9fr 0.9fr 0.9fr 0.9fr 0.9fr 1.3fr 1.1fr 1fr 1.1fr', gap: 10, padding: '10px 12px', fontSize: 11, fontWeight: 600, letterSpacing: '0.1em', color: C.faint, borderBottom: `1px solid ${C.rule}` }}>
              <span>READING</span>{MARKERS.map((m) => <span key={m.key}>{m.short}</span>)}<span>DINNERS AFTER 20:30</span><span>STEPS A DAY</span><span>SLEEP</span><span>RECORDED</span>
            </div>
            {ps.map((r) => {
              const b = before(r.date as string);
              const on = sel === r.date;
              return (
                <div key={r.series} onClick={() => setSel(on ? null : r.date)} role="button"
                  style={{ display: 'grid', gridTemplateColumns: '0.9fr 0.9fr 0.9fr 0.9fr 0.9fr 1.3fr 1.1fr 1fr 1.1fr', gap: 10, alignItems: 'center', minHeight: 52, padding: '0 12px', borderBottom: `1px solid ${C.rule}`, borderRadius: on ? 10 : 0, background: on ? C.win : 'transparent', cursor: 'pointer', fontSize: 15 }}>
                  <span style={{ fontWeight: 600 }}>{day(r.date)}</span>
                  {MARKERS.map((m) => {
                    const v = r.values[m.key];
                    const held = r.held_back?.[m.key];
                    return <span key={m.key} style={{ fontWeight: 600, color: v == null ? C.faint : held ? C.teal : inBand(m, v) ? C.lime : C.orange }}>{v == null ? '—' : held ? 'held' : fmt(v)}</span>;
                  })}
                  <span style={{ color: b.late === 'nothing recorded' ? C.faint : C.ink }}>{b.late}</span>
                  <span style={{ color: b.steps === 'nothing recorded' ? C.faint : C.ink }}>{b.steps}</span>
                  <span style={{ color: b.sleep === 'nothing recorded' ? C.faint : C.ink, whiteSpace: 'nowrap' }}>{b.sleep}</span>
                  <span style={{ color: C.mut, whiteSpace: 'nowrap' }}>{b.weeks}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Glucose sensor */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Label>Your glucose sensor</Label>
        <h2 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>One day, meal by meal</h2>
        <div style={{ border: '1px dashed #4a6a62', borderRadius: 12, padding: '18px 20px', fontSize: 14, lineHeight: 1.5, color: C.body, maxWidth: 720 }}>
          No glucose sensor is connected yet. When one is, each day shows your glucose with your meals marked on the same line, and how each dinner compared.
        </div>
      </section>

      {/* From the practitioner */}
      <section>
        <Label>From {dr}</Label>
        <h2 style={{ margin: '6px 0 12px', fontSize: 24, fontWeight: 600 }}>{plan.length ? `What ${dr} asked you to do` : `No plan from ${dr} yet`}</h2>
        {plan.map((p) => (
          <Row key={p.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 14, alignItems: 'center' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
              <span style={{ fontSize: 16, fontWeight: 600 }}>{p.body}{p.target ? <span style={{ color: C.mut, fontWeight: 500 }}> · {p.target}</span> : null}</span>
              <DayGrid progress={p.progress} compact />
            </div>
            <span style={{ fontSize: 14, color: C.mut, textAlign: 'right', maxWidth: 220 }}>{p.progress ? STATUS_TEXT[p.progress.status] ?? p.progress.summary : ''}</span>
          </Row>
        ))}
        {plan.length > 0 && <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', paddingTop: 10 }}><span style={{ fontSize: 13, color: C.faint }}>Empty means not recorded, not not done.</span><a className="v2-link" href="/plan">Your whole plan →</a></div>}
      </section>

      {/* What MeO did */}
      <section data-tour="meo-did" style={{ paddingBottom: 24 }}>
        <Label color={C.teal}>What MeO did for you</Label>
        <div style={{ marginTop: 12 }}>
          {heldAll.map((h) => (
            <Row key={`${h.k}${h.date}`} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span style={{ paddingTop: 7 }}><Glyph kind="meo" /></span>
              <div><div style={{ fontSize: 15, fontWeight: 600 }}>Held back your {h.k === 'Triglyceride' ? 'triglycerides' : h.k} from {day(h.date)}</div><div style={{ fontSize: 14, color: C.mut }}>It’s outside what a home meter usually reads, so it waits for {dr} and stays off your charts and score.</div></div>
            </Row>
          ))}
          {plan.length > 0 && (
            <Row style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span style={{ paddingTop: 7 }}><Glyph kind="meo" /></span>
              <div><div style={{ fontSize: 15, fontWeight: 600 }}>Checked {dr}’s plan against what you logged</div><div style={{ fontSize: 14, color: C.mut }}>Only what your phone and food log recorded. Nothing is guessed.</div></div>
            </Row>
          )}
          {!heldAll.length && !plan.length && <Row><span style={{ fontSize: 14, color: C.faint }}>Nothing yet.</span></Row>}
        </div>
      </section>
    </Page>
  );
}

export default TrendsV2;
