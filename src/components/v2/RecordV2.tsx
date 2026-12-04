'use client';

/**
 * My record, patient v2 (handoff screen 1). Every number sits against its
 * optimal range; the Biological Age Score is the hero with its history; a
 * held value waits for the practitioner instead of reading as an error.
 */

import React, { useMemo, useState } from 'react';
import { getValidIdToken } from '@/app/lib/auth';
import {
  Btn, C, Glyph, Label, MARKERS, Page, RangeBar, Row, day, drName, fmt, history, inBand, panels,
  useLifestyleV2, useNotes, usePractitioner, useProfile, useRecord, type Lifestyle, type Reading,
} from './kit';

const CAPTURE: Record<string, string> = { device: 'from your meter', typed: 'typed from your meter', lab: 'from a lab', mixed: 'mixed sources' };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening';
}

/** The score's history: lime dots for scored readings, a teal diamond for a newer one still waiting. */
function Sparkline({ points, waiting }: { points: { date: string; bas: number }[]; waiting: string | null }) {
  const W = 420, H = 70, pad = 10;
  const all = points.map((p) => p.bas);
  const lo = Math.min(...all) - 2, hi = Math.max(...all) + 2;
  const n = points.length + (waiting ? 1 : 0);
  const x = (i: number) => pad + (n <= 1 ? (W - 2 * pad) / 2 : (i / (n - 1)) * (W - 2 * pad));
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo || 1)) * (H - 2 * pad);
  const last = points[points.length - 1];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: W }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} aria-hidden>
        <polyline fill="none" stroke={C.lime} strokeWidth={2} strokeLinejoin="round" points={points.map((p, i) => `${x(i)},${y(p.bas)}`).join(' ')} />
        {waiting && last && <line x1={x(points.length - 1)} y1={y(last.bas)} x2={x(points.length)} y2={y(last.bas)} stroke={C.teal} strokeWidth={2} strokeDasharray="3 4" />}
        {points.map((p, i) => <circle key={p.date} cx={x(i)} cy={y(p.bas)} r={5} fill={C.lime} />)}
        {waiting && last && <rect x={x(points.length) - 5} y={y(last.bas) - 5} width={10} height={10} fill={C.teal} transform={`rotate(45 ${x(points.length)} ${y(last.bas)})`} />}
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: C.faint, gap: 8 }}>
        {points.map((p) => <span key={p.date}>{day(p.date)} · {fmt(p.bas, 1)}</span>)}
        {waiting && <span style={{ color: C.teal }}>{day(waiting)} · waiting</span>}
      </div>
    </div>
  );
}

function fourWeeks(life: Lifestyle | null, before: string | null) {
  if (!life || !before) return null;
  const end = new Date(`${before}T12:00:00`);
  const start = new Date(end); start.setDate(start.getDate() - 28);
  const inRange = (d: string) => { const t = new Date(`${d}T12:00:00`); return t >= start && t < end; };
  const weekOf = (d: string) => Math.min(3, Math.floor((new Date(`${d}T12:00:00`).getTime() - start.getTime()) / (7 * 86400000)));
  const nut = (life.nutrition.daily ?? []).filter((d) => inRange(d.date) && d.dinner);
  const act = (life.activity.daily ?? []).filter((d) => inRange(d.date));
  const steps = act.filter((d) => d.steps != null);
  const sleep = act.filter((d) => d.sleep_hours != null);
  const weeks = (rows: { date: string }[]) => new Set(rows.map((r) => weekOf(r.date))).size;
  const late = nut.filter((d) => (d.dinner ?? '') > '20:30').length;
  return {
    dinners: nut.length ? { main: `${late} of ${nut.length}`, sub: `dinners logged after 20:30 · ${weeks(nut)} of 4 weeks logged` } : null,
    steps: steps.length ? { main: `${Math.round(steps.reduce((a, d) => a + (d.steps ?? 0), 0) / steps.length).toLocaleString('en-GB')}`, sub: `steps a day, on days with data · ${weeks(steps)} of 4 weeks synced` } : null,
    sleep: sleep.length ? { main: `${(sleep.reduce((a, d) => a + (d.sleep_hours ?? 0), 0) / sleep.length).toFixed(1)} h`, sub: `a night, on nights with data · ${weeks(sleep)} of 4 weeks synced` } : null,
  };
}

function AddTyped({ onAdded }: { onAdded: () => void }) {
  const [kind, setKind] = useState<'Weight' | 'Waist'>('Weight');
  const [val, setVal] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const range = kind === 'Weight' ? [30, 250] : [40, 200];
  const n = parseFloat(val.replace(',', '.'));
  const bad = val !== '' && (Number.isNaN(n) || n < range[0] || n > range[1]);
  const add = async () => {
    if (bad || !val) return;
    setState('saving');
    try {
      const token = await getValidIdToken();
      const iso = new Date().toISOString();
      const res = await fetch('/api/personalize/submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ capture_method: 'typed', items: [{ date: iso, measurementSeries: `${iso.slice(0, 10).replace(/-/g, '')}_typed_${kind.toLowerCase()}`, name: kind, unit: kind === 'Weight' ? 'kg' : 'cm', value: n, source: 'INCOMING', recordType: 'CLINICAL', subjectState: 'FASTING', canontimeofglucose: iso }] }),
      });
      if (!res.ok) throw new Error();
      setVal(''); setState('done'); onAdded();
    } catch { setState('error'); }
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 12 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', border: `1px solid ${C.ctl}`, borderRadius: 999, padding: 3 }}>
          {(['Weight', 'Waist'] as const).map((k) => (
            <button key={k} onClick={() => { setKind(k); setState('idle'); }} aria-pressed={kind === k}
              style={{ border: 'none', borderRadius: 999, padding: '6px 14px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', background: kind === k ? C.limeTint : 'transparent', color: kind === k ? C.lime : C.mut }}>{k}</button>
          ))}
        </div>
        <input value={val} onChange={(e) => { setVal(e.target.value); setState('idle'); }} inputMode="decimal" placeholder={kind === 'Weight' ? '75.0' : '85'} aria-label={kind}
          style={{ width: 90, height: 44, boxSizing: 'border-box', borderRadius: 12, background: C.input, color: C.ink, fontSize: 17, fontWeight: 600, textAlign: 'right', padding: '0 12px', border: `1px solid ${bad ? C.orange : C.ctl}`, fontFamily: 'inherit' }} />
        <span style={{ fontSize: 13, color: C.mut }}>{kind === 'Weight' ? 'kg' : 'cm'}</span>
        <Btn small onClick={add} disabled={!val || bad || state === 'saving'}>{state === 'saving' ? 'Adding…' : 'Add'}</Btn>
      </div>
      {bad && <span style={{ fontSize: 13, color: C.orange }}>{kind} should be between {range[0]} and {range[1]} {kind === 'Weight' ? 'kg' : 'cm'}.</span>}
      {state === 'done' && <span style={{ fontSize: 13, color: C.teal, display: 'flex', gap: 8, alignItems: 'center' }}><Glyph kind="meo" size={7} />Added to your record</span>}
      {state === 'error' && <span style={{ fontSize: 13, color: C.orange }}>Couldn’t add it just now. Try again.</span>}
    </div>
  );
}

export function RecordV2() {
  const rec = useRecord();
  const life = useLifestyleV2(56);
  const notes = useNotes();
  const pr = usePractitioner();
  const profile = useProfile();
  const dr = drName(pr.data?.practitioner?.name);

  const ps = panels(rec.data);
  const latest: Reading | null = ps[0] ?? null;
  const first = (profile.data?.name || '').trim().split(/\s+/)[0];

  const scored = useMemo(() => ps.filter((r) => r.has_score && r.bas != null).map((r) => ({ date: r.date as string, bas: r.bas as number })).reverse(), [ps]);
  const shown = scored[scored.length - 1];
  const newestUnscored = latest && !latest.has_score ? latest : null;
  const heldNames = Object.keys(newestUnscored?.held_back ?? {});
  const age = latest?.values.Age;

  const weeks = fourWeeks(life.data, latest?.date ?? null);
  const sleepOff = !(life.data?.activity.daily ?? []).some((d) => d.sleep_hours != null);
  const lastNote = (notes.data ?? []).find((n) => n.kind === 'note');
  const typed = (rec.data?.readings ?? []).filter((r) => r.kind === 'body').slice(0, 5);

  if (rec.loading && !rec.data) return <Page title="My record"><p style={{ color: C.mut }}>Reading your record…</p></Page>;

  return (
    <Page
      title={`${greeting()}${first ? `, ${first}` : ''}`}
      sub={latest ? <>Your latest reading · {day(latest.date, true)} · {latest.fasted ? 'fasted' : 'not fasted'}{latest.captured_by ? ` · ${CAPTURE[latest.captured_by] ?? latest.captured_by}` : ''}</> : 'No readings yet. Your first guided test lands here.'}
      right={<Btn primary href="/test">Take a reading</Btn>}
    >
      {/* Biological Age Score */}
      <section data-tour="bas" className="v2-2col">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Label>Biological age score</Label>
          {shown ? (
            <>
              <span style={{ fontSize: 64, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1 }}>{fmt(shown.bas, 1)}</span>
              {scored.length > 1 && (() => {
                const d = shown.bas - scored[0].bas;
                return <span style={{ fontSize: 15, fontWeight: 600, color: d <= 0 ? C.lime : C.orange }}>{d <= 0 ? '▼' : '▲'} {fmt(Math.abs(d), 1)} since {day(scored[0].date)}</span>;
              })()}
              <span style={{ fontSize: 13, color: C.mut }}>from your {day(shown.date)} reading{age ? ` · target ${Math.round(age)}, your real age` : ''}</span>
              <div style={{ paddingTop: 10 }}><Sparkline points={scored} waiting={newestUnscored && newestUnscored.date !== shown.date ? newestUnscored.date : null} /></div>
            </>
          ) : (
            <span style={{ fontSize: 17, color: C.body, lineHeight: 1.5 }}>Your score appears after a full fasted reading: the four markers plus your body measurements.</span>
          )}
          {newestUnscored && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', paddingTop: 6 }}>
              <span style={{ paddingTop: 6 }}><Glyph kind="meo" size={7} /></span>
              <span style={{ fontSize: 14, lineHeight: 1.5, color: C.body, textWrap: 'pretty' }}>
                {heldNames.length
                  ? `Your score is worked out from all four markers. Your ${day(newestUnscored.date)} score is waiting for ${dr} to check your ${heldNames.join(' and ')}, and it appears here once that’s done.`
                  : `Your ${day(newestUnscored.date)} reading has no score yet. ${newestUnscored.no_score_reason ?? 'A score needs all four markers and your body measurements on the same reading.'}`}
              </span>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 26 }}>
          <span style={{ fontSize: 16, lineHeight: 1.5, color: C.body }}>Worked out from your four markers below. Lower is better. It updates each time a full reading is checked.</span>
          <a className="v2-link" href="/trends">See it in Trends →</a>
        </div>
      </section>

      {/* Latest reading against optimal */}
      {latest && (
        <section data-tour="latest">
          <Label>Your latest reading</Label>
          <h2 style={{ margin: '6px 0 12px', fontSize: 24, fontWeight: 600 }}>Against your optimal ranges</h2>
          {MARKERS.map((m) => {
            const v = latest.values[m.key];
            const held = latest.held_back?.[m.key];
            const lohi = latest.beyond_range?.[m.key];
            const hist = history(rec.data, m.key).filter((h) => !h.held && h.date !== latest.date);
            const prev = hist[hist.length - 1];
            let status = 'Nothing recorded on this reading';
            let color = C.faint;
            if (lohi && v == null) {
              status = `Your meter showed ${lohi === 'lo' ? 'Lo: below' : 'Hi: above'} what it can measure, so there’s no number for this one`;
              color = C.body;
            } else if (v != null && !held) {
              const ok = inBand(m, v);
              color = ok ? C.lime : C.orange;
              status = `${ok ? 'In' : v > m.band[1] ? 'Above' : 'Below'} your optimal range${prev ? ` · ${v >= prev.v ? 'up' : 'down'} ${fmt(Math.abs(v - prev.v))} since ${day(prev.date)}` : ''}`;
            }
            return (
              <Row key={m.key} style={{ padding: '18px 0' }}>
                <div className="v2-reading">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 16, fontWeight: 600 }}>{m.name}</span>
                    <span style={{ fontSize: 12, color: C.faint }}>optimal {m.target} mmol/L</span>
                  </div>
                  <span style={{ fontSize: 24, fontWeight: 600, color: held ? C.mut : color, textAlign: 'right' }}>{lohi && v == null ? (lohi === 'lo' ? 'Lo' : 'Hi') : held || v == null ? '—' : fmt(v)}</span>
                  <div className="v2-bar"><RangeBar m={m} value={held || v == null ? null : v} earlier={hist.slice(-4).map((h) => h.v)} /></div>
                  {held ? (
                    <div className="v2-status" style={{ display: 'flex', gap: 9, alignItems: 'flex-start' }}>
                      <span style={{ paddingTop: 6 }}><Glyph kind="meo" size={7} /></span>
                      <span style={{ fontSize: 13, lineHeight: 1.45, color: C.body }}>
                        Waiting for {dr} to check this reading. Your meter read {fmt(v)}, outside what a home meter usually reads, so it’s left out until then.{prev ? ` Last checked: ${fmt(prev.v)} on ${day(prev.date)}.` : ''}
                      </span>
                    </div>
                  ) : <span className="v2-status" style={{ fontSize: 14, color }}>{status}</span>}
                </div>
              </Row>
            );
          })}
        </section>
      )}

      {/* Next for you */}
      <section data-tour="next">
        <Label color={C.lime}>Next for you</Label>
        <Row style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <Glyph kind="todo" />
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontSize: 17, fontWeight: 600 }}>Take your next fasted lipid reading</div>
            <div style={{ fontSize: 14, color: C.mut }}>{latest ? `Your last one was ${day(latest.date)}. Before breakfast, after 8 to 12 hours without food.` : 'Before breakfast, after 8 to 12 hours without food.'}</div>
          </div>
          <Btn primary small href="/test">Start guided test</Btn>
        </Row>
        {sleepOff && (
          <Row style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <Glyph kind="todo" />
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 17, fontWeight: 600 }}>Connect sleep from your phone</div>
              <div style={{ fontSize: 14, color: C.mut }}>Without sleep data there is nothing to show either of you. It connects in the MeO phone app.</div>
            </div>
            <Btn small href="/connectors">Connect sleep</Btn>
          </Row>
        )}
      </section>

      {/* The 4 weeks before it */}
      {latest && (
        <section>
          <Label>The 4 weeks before it</Label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 24, marginTop: 14 }}>
            {([['Dinners after 20:30', weeks?.dinners], ['Steps', weeks?.steps], ['Sleep', weeks?.sleep]] as const).map(([t, v]) => (
              <div key={t} style={{ borderTop: `1px solid ${C.rule}`, paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 14, color: C.mut }}>{t}</span>
                <span style={{ fontSize: 24, fontWeight: 600, color: v ? C.ink : C.faint }}>{v ? v.main : 'nothing recorded'}</span>
                <span style={{ fontSize: 13, color: C.faint }}>{v ? v.sub : '0 of 4 weeks'}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap', marginTop: 14 }}>
            <span style={{ fontSize: 14, color: C.mut }}>Shown beside each other, not as a cause.</span>
            <a className="v2-link" href="/trends">Line them up in Trends →</a>
          </div>
        </section>
      )}

      {/* Typed by you · Latest from your practitioner */}
      <section data-tour="typed" className="v2-2col">
        <div>
          <Label>Typed by you</Label>
          <div style={{ marginTop: 12 }}>
            {typed.length === 0 && <Row><span style={{ color: C.faint, fontSize: 14 }}>Nothing typed yet.</span></Row>}
            {typed.map((r) => (
              <Row key={r.series} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ fontSize: 15 }}>{[r.values.Weight != null && `Weight ${fmt(r.values.Weight, 1)} kg`, r.values.Waist != null && `Waist ${fmt(r.values.Waist, 1)} cm`].filter(Boolean).join(' · ') || 'Body measurements'}</span>
                <span style={{ fontSize: 13, color: C.faint }}>{day(r.date)}</span>
              </Row>
            ))}
          </div>
          <AddTyped onAdded={rec.reload} />
        </div>
        <div>
          <Label>Latest from {dr}</Label>
          {lastNote ? (
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Glyph kind="dr" /><span style={{ fontSize: 13, color: C.faint }}>{day(lastNote.created_at)}</span></div>
              <blockquote style={{ margin: 0, fontSize: 18, lineHeight: 1.5, color: C.quote }}>“{lastNote.body}”</blockquote>
              <a className="v2-link" href="/from-practitioner">Everything from {dr} →</a>
            </div>
          ) : <p style={{ color: C.faint, fontSize: 14, marginTop: 12 }}>Nothing from {dr} yet.</p>}
        </div>
      </section>
    </Page>
  );
}

export default RecordV2;
