'use client';

/**
 * Timeline, patient v2 (handoff screen 4). Everything that happened, newest
 * first, each row attributed: you or your devices (dot), your practitioner
 * (ring), MeO (diamond). Steps roll up one row per week; a stretch with
 * nothing synced is its own row rather than silence.
 */

import React, { useMemo, useState } from 'react';
import { C, Glyph, Page, day, drName, useLifestyleV2, useNotes, usePractitioner, useRecord } from './kit';

type Type = 'reading' | 'phone' | 'typed' | 'clinic' | 'drsen' | 'meo';
interface Ev { date: string; type: Type; who: 'you' | 'dr' | 'meo'; whoName: string; title: string; sub: string; link?: [string, string]; days?: { d: string; v: string }[] }

const PILL: Record<Type, [string, string, string]> = {
  reading: ['READING', C.lime, '#57773d'], phone: ['FROM YOUR DEVICES', C.device, '#3d7c84'], typed: ['TYPED', C.ink, C.ctl],
  clinic: ['CLINIC', C.clinic, '#6b6030'], drsen: ['YOUR PRACTITIONER', C.lime, '#57773d'], meo: ['MEO', C.teal, '#3d7c70'],
};

export function TimelineV2() {
  const rec = useRecord();
  const notes = useNotes();
  const life = useLifestyleV2(182);
  const pr = usePractitioner();
  const dr = drName(pr.data?.practitioner?.name);
  const [filter, setFilter] = useState<'all' | Type>('all');
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const events = useMemo(() => {
    const out: Ev[] = [];
    for (const r of rec.data?.readings ?? []) {
      if (!r.date) continue;
      const n = Object.keys(r.values).filter((k) => ['Triglyceride', 'HDL', 'LDL', 'Glucose', 'Cholesterol'].includes(k)).length + Object.keys(r.beyond_range ?? {}).length;
      if (r.kind === 'insulin' || r.captured_by === 'lab') out.push({ date: r.date, type: 'clinic', who: 'you', whoName: 'Clinic', title: r.kind === 'insulin' ? 'KRAFT insulin test' : 'Lab results', sub: 'from a lab or clinic' });
      else if (r.kind === 'body') out.push({ date: r.date, type: 'typed', who: 'you', whoName: 'You', title: 'Body measurements', sub: [r.values.Weight != null && `weight ${r.values.Weight} kg`, r.values.Waist != null && `waist ${r.values.Waist} cm`].filter(Boolean).join(' · ') || 'typed by you' });
      else if (r.is_panel) {
        const lohi = Object.entries(r.beyond_range ?? {}).map(([k, f]) => `${k === 'Triglyceride' ? 'triglycerides' : k === 'Cholesterol' ? 'total cholesterol' : k} ${f === 'lo' ? 'Lo' : 'Hi'} on the meter`);
        out.push({ date: r.date, type: 'reading', who: 'you', whoName: 'You', title: 'Lipid reading', sub: `${n} marker${n === 1 ? '' : 's'} · ${r.fasted ? 'fasted' : 'not fasted'}${r.captured_by === 'typed' ? ' · typed from your meter' : ''}${lohi.length ? ` · ${lohi.join(', ')}` : ''}`, link: ['See it in Trends →', '/trends'] });
      }
      for (const k of Object.keys(r.held_back ?? {})) out.push({ date: r.date, type: 'meo', who: 'meo', whoName: 'MeO', title: `Held back your ${k === 'Triglyceride' ? 'triglycerides' : k} for ${dr} to check`, sub: 'Outside what a home meter usually reads, so it stays off your charts and score.' });
    }
    for (const n of notes.data ?? []) {
      out.push({ date: n.created_at.slice(0, 10), type: 'drsen', who: 'dr', whoName: dr, title: n.kind === 'plan' ? `Added to your plan: ${n.body}` : 'Wrote you a note', sub: n.kind === 'plan' ? (n.target || '') : `“${n.body.length > 120 ? `${n.body.slice(0, 120)}…` : n.body}”`, link: n.kind === 'plan' ? ['My plan →', '/plan'] : [`From ${dr} →`, '/from-practitioner'] });
    }
    // Steps, one row per week with data; gaps of a week or more become their own row.
    const act = (life.data?.activity.daily ?? []).filter((d) => d.steps != null).sort((a, b) => a.date.localeCompare(b.date));
    const byWeek = new Map<string, { d: string; v: string }[]>();
    for (const d of act) {
      const t = new Date(`${d.date}T12:00:00`);
      const mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7));
      const key = mon.toISOString().slice(0, 10);
      byWeek.set(key, [...(byWeek.get(key) ?? []), { d: d.date, v: `${(d.steps ?? 0).toLocaleString('en-GB')} steps` }]);
    }
    for (const [wk, days] of byWeek) out.push({ date: days[days.length - 1].d, type: 'phone', who: 'you', whoName: 'Your phone', title: `Steps, week of ${day(wk)}`, sub: `${days.length} of 7 days synced`, days });
    for (let i = 1; i < act.length; i++) {
      const gap = (new Date(`${act[i].date}T12:00:00`).getTime() - new Date(`${act[i - 1].date}T12:00:00`).getTime()) / 86400000;
      if (gap >= 7) out.push({ date: act[i].date, type: 'phone', who: 'you', whoName: 'Your phone', title: `Nothing synced for ${Math.round(gap - 1)} days`, sub: 'Nothing was recorded. That doesn’t mean nothing happened.' });
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }, [rec.data, notes.data, life.data, dr]);

  const counts = (t: 'all' | Type) => (t === 'all' ? events.length : events.filter((e) => e.type === t).length);
  const shown = filter === 'all' ? events : events.filter((e) => e.type === filter);
  const TYPES: ['all' | Type, string][] = [['all', 'Everything'], ['reading', 'Readings'], ['phone', 'From your devices'], ['typed', 'Typed'], ['clinic', 'Clinic'], ['drsen', dr], ['meo', 'MeO']];

  return (
    <Page title="Your timeline" sub="Everything that happened, newest first. Nothing here is inferred: each row was measured, typed by you, reported by a lab, or done by your practitioner or MeO."
      right={<a href="/connectors" className="v2-press" style={{ whiteSpace: 'nowrap', minHeight: 44, padding: '0 18px', borderRadius: 999, border: `1px solid ${C.ctl}`, color: C.ink, fontSize: 15, fontWeight: 600, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Where your data comes from</a>}>
      <div data-tour="timeline-filters" style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: -16 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {TYPES.map(([k, l]) => (
            <button key={k} className="v2-press" onClick={() => setFilter(k)} aria-pressed={filter === k}
              style={{ minHeight: 40, padding: '0 14px', borderRadius: 999, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', border: `1px solid ${filter === k ? C.lime : C.ctl}`, background: filter === k ? C.limeTint : 'transparent', color: filter === k ? C.lime : C.ink }}>
              {l} · {counts(k)}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 18, fontSize: 13, color: C.mut, flexWrap: 'wrap' }}>
          <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}><Glyph kind="you" size={9} />You or your devices</span>
          <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}><Glyph kind="dr" />{dr}</span>
          <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}><Glyph kind="meo" size={7} />MeO did this</span>
        </div>
      </div>
      <section data-tour="timeline-list">
        {shown.length === 0 && <div style={{ borderTop: `1px solid ${C.rule}`, padding: '16px 0', color: C.faint }}>{rec.loading ? 'Reading your record…' : 'Nothing here yet.'}</div>}
        {shown.map((e, i) => {
          const key = `${e.date}${e.title}${i}`;
          const [pl, pc, pb] = PILL[e.type];
          return (
            <div key={key} style={{ display: 'grid', gridTemplateColumns: '110px 12px minmax(0,1fr) 170px', gap: 14, alignItems: 'start', padding: '16px 0', borderTop: `1px solid ${C.rule}` }} className="v2-tl">
              <span style={{ fontSize: 14, color: C.mut, paddingTop: 2 }}>{day(e.date)}</span>
              <span style={{ paddingTop: 7 }}><Glyph kind={e.who} size={e.who === 'meo' ? 8 : 10} /></span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: e.who === 'meo' ? C.teal : e.who === 'dr' ? C.lime : C.mut }}>{e.whoName}</span>
                <span style={{ fontSize: 16, fontWeight: 600 }}>{e.title}</span>
                {e.sub && <span style={{ fontSize: 14, color: C.mut, lineHeight: 1.45 }}>{e.sub}</span>}
                {e.days && (
                  <button className="v2-link" style={{ fontSize: 14, alignSelf: 'flex-start', paddingTop: 4 }} onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}>{open[key] ? 'Hide days' : 'Show each day'}</button>
                )}
                {e.days && open[key] && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 4 }}>
                    {e.days.map((d) => <span key={d.d} style={{ fontSize: 13, color: C.body }}>{day(d.d, true)} · {d.v}</span>)}
                  </div>
                )}
                {e.link && <a className="v2-link" href={e.link[1]} style={{ fontSize: 14, paddingTop: 4 }}>{e.link[0]}</a>}
              </div>
              <span className="v2-pill" style={{ justifySelf: 'end', fontSize: 11, fontWeight: 600, letterSpacing: '0.1em', color: pc, border: `1px solid ${pb}`, borderRadius: 999, padding: '5px 10px', whiteSpace: 'nowrap' }}>{pl}</span>
            </div>
          );
        })}
      </section>
      <style>{`@media (max-width: 760px) { .v2-tl { grid-template-columns: 64px 12px minmax(0,1fr) !important; } .v2-pill { display: none; } }`}</style>
    </Page>
  );
}

export default TimelineV2;
