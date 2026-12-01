'use client';

/**
 * My plan, patient v2 (handoff screen 6). One row per line the practitioner
 * wrote, with a day grid of MeO's own per-day verdicts
 * (app/services/plan_progress.py "marks"): done, recorded but not quite,
 * nothing recorded. Opening a row shows their words, how it's going, and
 * what MeO does with it.
 */

import React, { useState } from 'react';
import { C, DayGrid, Glyph, Page, Row, STATUS_TEXT, day, drName, useLifestyleV2, useNotes, usePractitioner } from './kit';

const SOURCE: Record<string, string> = {
  meals: 'checked from your food log', steps: 'checked from your phone’s steps', sleep: 'checked from your phone’s sleep',
  readings: 'checked from your meter readings', none: 'not checked automatically',
};

export function PlanV2() {
  const notes = useNotes();
  const pr = usePractitioner();
  const life = useLifestyleV2(28);
  const dr = drName(pr.data?.practitioner?.name);
  const plan = (notes.data ?? []).filter((n) => n.kind === 'plan');
  const [open, setOpen] = useState<number | null>(null);
  const sleepOn = (life.data?.activity.daily ?? []).some((d) => d.sleep_hours != null);

  return (
    <Page title="My plan" sub={plan.length ? `What ${dr} asked you to do, in their words, with how each line is going.` : `When ${dr} adds lines to your plan after a session, they appear here with how each one is going.`}>
      <section data-tour="plan-lines">
        {notes.loading && !notes.data && <p style={{ color: C.mut }}>Reading your plan…</p>}
        {plan.map((p) => {
          const isOpen = open === p.id;
          const pg = p.progress;
          const sleepOff = p.source === 'sleep' && !sleepOn;
          return (
            <div key={p.id} style={{ borderTop: `1px solid ${C.rule}` }}>
              <button onClick={() => setOpen(isOpen ? null : p.id)} aria-expanded={isOpen}
                style={{ width: '100%', display: 'grid', gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1.4fr) minmax(120px,auto) 24px', gap: 18, alignItems: 'center', padding: '18px 0', background: 'transparent', border: 'none', color: C.ink, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                  <span style={{ fontSize: 17, fontWeight: 600 }}>{p.body}{p.target ? ` · ${p.target}` : ''}</span>
                  <span style={{ fontSize: 13, color: C.faint }}>{SOURCE[p.source || 'none'] ?? 'not checked automatically'} · since {day(p.created_at)}</span>
                </span>
                {sleepOff
                  ? <span style={{ border: '1px dashed #4a6a62', borderRadius: 10, padding: '10px 14px', fontSize: 13, color: C.body }}>Sleep isn’t connected, so {dr} can’t see this yet</span>
                  : <DayGrid progress={pg} />}
                <span style={{ fontSize: 14, color: C.ink, textAlign: 'right' }}>{pg ? STATUS_TEXT[pg.status] ?? pg.summary : ''}</span>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={C.mut} strokeWidth="2" style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .25s cubic-bezier(.3,1.4,.5,1)' }}><path d="M6 9l6 6 6-6" /></svg>
              </button>
              {isOpen && (
                <div className="v2-enter" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 32, padding: '4px 0 22px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.14em', color: C.mut }}>IN {dr.toUpperCase()}’S WORDS · {day(p.created_at).toUpperCase()}</span>
                    <span style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}><span style={{ paddingTop: 7 }}><Glyph kind="dr" /></span><span style={{ fontSize: 17, lineHeight: 1.5, color: C.quote }}>“{p.body}{p.target ? `, ${p.target}` : ''}”</span></span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.14em', color: C.mut }}>HOW IT’S GOING</span>
                    <span style={{ fontSize: 15, lineHeight: 1.5, color: C.body }}>{pg?.summary || 'Nothing checked yet.'}</span>
                    {p.source === 'sleep' && !sleepOn && <a className="v2-link" href="/connectors">Connect sleep →</a>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.14em', color: C.teal }}>WHAT MEO DOES</span>
                    <span style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 15, lineHeight: 1.5, color: C.body }}>
                      <span style={{ paddingTop: 7 }}><Glyph kind="meo" /></span>
                      {p.source && p.source !== 'none'
                        ? `Checks this line against your ${p.source === 'meals' ? 'food log' : p.source === 'readings' ? 'meter readings' : p.source} every day and keeps ${dr} posted. It never changes the line.`
                        : `Explains this line when you ask. It can’t check it automatically, so ${dr} will ask you about it.`}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {plan.length > 0 && (
          <div style={{ borderTop: `1px solid ${C.rule}`, paddingTop: 16, display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ display: 'flex', gap: 14, fontSize: 13, color: C.mut, flexWrap: 'wrap' }}>
              <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span style={{ width: 11, height: 11, borderRadius: 3, background: C.lime }} />done</span>
              <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span style={{ width: 11, height: 11, borderRadius: 3, background: C.orange }} />recorded, not quite</span>
              <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span style={{ width: 11, height: 11, borderRadius: 3, border: '1px solid #4f6f67', boxSizing: 'border-box' }} />nothing recorded</span>
            </span>
            <span style={{ fontSize: 14, color: C.mut }}>Empty means nothing was recorded, not that it didn’t happen.</span>
            <a className="v2-link" href="/from-practitioner">From {dr} →</a>
          </div>
        )}
        {!notes.loading && plan.length === 0 && <Row><span style={{ color: C.faint }}>No plan lines yet.</span></Row>}
      </section>
    </Page>
  );
}

export default PlanV2;
