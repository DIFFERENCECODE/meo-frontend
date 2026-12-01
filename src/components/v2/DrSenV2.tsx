'use client';

/**
 * From your practitioner, patient v2 (handoff screen 7). Who they are, what is
 * with them now (values held for their check), and everything they wrote, in
 * their words. Booking and messaging stay off this screen until they have a
 * server behind them: a button that sends nowhere would be a broken promise.
 */

import React from 'react';
import { C, Glyph, Label, Page, Row, day, drName, panels, useNotes, usePractitioner, useRecord } from './kit';

export function DrSenV2() {
  const pr = usePractitioner();
  const notes = useNotes();
  const rec = useRecord();
  const full = pr.data?.practitioner?.name || null;
  const dr = drName(full);
  const initials = (full || 'P').replace(/^(dr|prof)\.?\s+/i, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const held = panels(rec.data).flatMap((r) => Object.entries(r.held_back ?? {}).map(([k, why]) => ({ k, why, date: r.date as string, v: r.values[k] })));
  const list = notes.data ?? [];

  if (!pr.loading && !pr.data?.practitioner) {
    return <Page title="Your practitioner" sub="You aren’t linked to a practitioner yet. When you are, their notes and plan show here in their own words." ><span /></Page>;
  }

  return (
    <Page title={`From ${dr}`} sub={`Everything ${dr} has written for you, in their words. MeO passes things on; it never writes or changes them.`}>
      <section style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <span style={{ width: 60, height: 60, borderRadius: 30, background: '#3a3a24', color: C.clinic, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 700, flex: 'none' }}>{initials}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 20, fontWeight: 600 }}>{full}</span>
          <span style={{ fontSize: 14, color: C.mut }}>Your practitioner on MeO</span>
        </div>
      </section>

      <section data-tour="dr-held">
        <Label>With {dr} now</Label>
        <div style={{ marginTop: 12 }}>
          {held.length === 0 && <Row><span style={{ fontSize: 14, color: C.faint }}>Nothing is waiting on {dr} right now.</span></Row>}
          {held.map((h) => (
            <Row key={`${h.k}${h.date}`} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span style={{ paddingTop: 7 }}><Glyph kind="meo" /></span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Your {h.k === 'Triglyceride' ? 'triglycerides' : h.k} reading from {day(h.date)}{h.v != null ? ` (${h.v})` : ''}</div>
                <div style={{ fontSize: 14, color: C.mut, lineHeight: 1.45 }}>Waiting for {dr} to check this reading. It’s outside what a home meter usually reads, so it stays off your charts and score until then.</div>
              </div>
              <span style={{ fontSize: 13, color: C.faint, whiteSpace: 'nowrap' }}>since {day(h.date)}</span>
            </Row>
          ))}
        </div>
      </section>

      <section data-tour="dr-notes">
        <Label>Notes from {dr}</Label>
        <div style={{ marginTop: 12 }}>
          {notes.loading && !notes.data && <Row><span style={{ color: C.mut }}>Reading notes…</span></Row>}
          {!notes.loading && list.length === 0 && <Row><span style={{ fontSize: 14, color: C.faint }}>Nothing from {dr} yet. After a session, their note and any plan lines land here.</span></Row>}
          {list.map((n) => (
            <Row key={n.id} style={{ display: 'grid', gridTemplateColumns: '90px minmax(0,1fr)', gap: 18, padding: '18px 0' }}>
              <span style={{ fontSize: 14, color: C.mut }}>{day(n.created_at)}</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.14em', color: n.kind === 'plan' ? C.lime : C.mut }}>{n.kind === 'plan' ? 'PLAN LINE' : 'SESSION NOTE'}</span>
                {n.kind === 'plan'
                  ? <span style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 16 }}><Glyph kind="dr" />Added to your plan: {n.body}{n.target ? ` · ${n.target}` : ''}</span>
                  : <blockquote style={{ margin: 0, fontSize: 18, lineHeight: 1.5, color: C.quote }}>“{n.body}”</blockquote>}
              </div>
            </Row>
          ))}
        </div>
      </section>

      <section data-tour="dr-message">
        <Label>Message {dr}</Label>
        <Row style={{ marginTop: 12 }}>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: C.body, maxWidth: 680 }}>
            Messaging {dr} from MeO is coming. Until then, contact them the way you usually do. If you feel unwell, don’t wait: call 111, or 999 in an emergency.
          </p>
        </Row>
      </section>
    </Page>
  );
}

export default DrSenV2;
