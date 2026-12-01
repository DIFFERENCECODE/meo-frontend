'use client';

/**
 * Your panel, layout D (handoff v2): no cards, one view at a time.
 *
 *   Waiting for you  rows a rule sent you, each naming the rule that fired
 *   MeO is chasing   quiet patients under your contact rule, with days until they reach you
 *   MeO did this     what MeO did for your caseload, in the past tense
 *
 * Counts come from the shared caseload (panel-context) so the sidebar badge,
 * this headline and the patient pill cannot disagree.
 */

import React, { useState } from 'react';
import Link from 'next/link';
import { usePanel, waitingRows, chasingRows } from './panel-context';
import { usePractitioner } from './practitioner-context';
import { apiFetch } from '@/app/lib/auth';
import { Avatar, Diamond, Dot, Eyebrow, PageHeader, Screen, Segmented, T, firstName, useAuthed } from './ui';
import { saveClinicianBooking } from './store';
import type { PanelRow } from './PanelTriage';

type Seg = 'w' | 'c' | 'd';

function ago(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function reason(r: PanelRow) {
  const parts = [r.urgency_reason];
  if (r.headline) parts.push(r.headline);
  if (r.needs_review?.length) parts.push(`${r.needs_review.length} value${r.needs_review.length > 1 ? 's' : ''} held back as implausible`);
  if (r.plan?.judged) parts.push(`plan ${r.plan.on_track} of ${r.plan.judged} on track`);
  return Array.from(new Set(parts.filter(Boolean))).join(' · ');
}

const isContact = (f: string) => f.startsWith('no contact');
interface Call { choice: string; did: string[]; at?: string }

const Row = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '44px minmax(0,1fr) auto', gap: 14, alignItems: 'center', padding: '16px 0', borderTop: `1px solid ${T.line}` }}>{children}</div>
);

export default function PanelPage() {
  const { rows, loading, loadedAt, reload: reloadPanel } = usePanel();
  const { activity, settings } = usePractitioner();
  const [seg, setSeg] = useState<Seg>('w');
  const calls = useAuthed<Record<string, Call>>('/api/practitioner/panel-calls');
  const [busy, setBusy] = useState<string | null>(null);
  const call = async (r: PanelRow, choice: string) => {
    setBusy(r.session_id);
    try {
      const res = await apiFetch(`/api/practitioner/panel-calls/${encodeURIComponent(r.session_id)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice }),
      });
      if (res.ok && choice === 'Call') {
        const d = new Date(); d.setDate(d.getDate() + 1);
        saveClinicianBooking({ patientName: r.name || 'Patient', patientEmail: '', listingTitle: 'Call · 10 min', scheduledDate: d.toISOString().slice(0, 10), scheduledTime: '09:00', price: 0, duration: 10, notes: 'Added by you from your panel. No invite sent.' });
      }
      calls.reload();
      if (choice !== 'Call') reloadPanel();
    } finally {
      setBusy(null);
    }
  };

  const waiting = waitingRows(rows);
  const chasing = chasingRows(rows);
  const onCourse = rows.filter((r) => r.urgency_level === 'low' && !r.chasing && (r.plan?.judged ?? 0) > 0 && (r.plan?.off_track ?? 0) === 0);
  const held = rows.flatMap((r) => (r.needs_review ?? []).map((v) => ({ who: r.name, what: v })));
  const did = [
    ...held.map((h) => ({ what: `Held back ${h.what} for ${(h.who || 'a patient').split(' ')[0]}`, detail: 'Kept out of the brief and the flags until you confirm it', when: 'latest reading' })),
    ...activity.did.map((a) => ({ what: a.what, detail: 'Under your reminder rules · in-app', when: ago(a.at) })),
  ];
  const contactWeeks = settings?.rules.contact.n ?? 6;
  const paused = rows.filter((r) => r.paused);
  const reviewCount = (r: PanelRow) => (r.rules_fired ?? []).filter((f) => !isContact(f)).length;
  const decisions = waiting.reduce((n, r) => n + Math.max(1, reviewCount(r) + ((r.rules_fired ?? []).some(isContact) && !calls.data?.[r.session_id] ? 1 : 0)), 0);

  const sub = `${rows.length} patient${rows.length === 1 ? '' : 's'} · ${loading ? 'MeO is checking now' : loadedAt ? `MeO last checked ${ago(loadedAt.toISOString())}` : ''}`;

  return (
    <Screen header={<PageHeader title="Your panel" sub={sub} />}>
      <div data-tour="panel-seg">
        <Segmented<Seg> label="Panel view" value={seg} onChange={setSeg} options={[
          { id: 'w', label: `Waiting for you · ${waiting.length}`, mark: 'dot' },
          { id: 'c', label: `MeO is chasing · ${chasing.length}`, mark: 'diamond' },
          { id: 'd', label: `MeO did this · ${did.length}`, mark: 'diamond' },
        ]} />
      </div>

      <div key={seg} className="mc-enter" style={{ marginTop: 22 }}>
        {seg === 'w' && (
          <section data-tour="panel-waiting" style={{ paddingTop: 6 }}>
            <Eyebrow color={T.lime} mark="dot">Waiting for you</Eyebrow>
            <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.01em', marginTop: 10, textWrap: 'pretty' }}>
              {loading && !rows.length ? 'Reading your panel…'
                : decisions === 0 ? 'Nothing is waiting for you.'
                : `${decisions} decision${decisions === 1 ? '' : 's'} across ${waiting.length} patient${waiting.length === 1 ? '' : 's'}.`}
            </div>
            <div style={{ color: T.muted, marginTop: 4 }}>Everything else, MeO is handling. Each item below is here because one of your rules sent it.</div>
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 18 }}>
              {rows.length === 0 && !loading && (
                <div style={{ padding: '16px 0', borderTop: `1px solid ${T.line}`, color: T.muted, maxWidth: 640 }}>
                  No patients are linked to you yet. Your panel shows the patients linked to your account, and no one else&apos;s.
                </div>
              )}
              {waiting.map((r) => {
                const contact = (r.rules_fired ?? []).some(isContact);
                const n = reviewCount(r);
                const done = calls.data?.[r.session_id];
                const first = firstName(r.name);
                return (
                  <Row key={r.session_id}>
                    <Avatar name={r.name} tone={r.urgency_level === 'high' || r.moving_away ? 'warn' : 'lime'} />
                    <div style={{ minWidth: 0 }}>
                      <Link href={`/clinician/patients/${r.session_id}`} style={{ fontWeight: 700, fontSize: 16, color: T.text, textDecoration: 'none' }}>{r.name || 'Unknown'}</Link>
                      <div style={{ color: T.muted, fontSize: 14, marginTop: 2 }}>{reason(r)}{contact ? `. Past your ${settings?.rules.contact.n ?? 6}-week rule.` : ''}</div>
                      {!!r.rules_fired?.length && <div style={{ fontSize: 12, color: T.dim, marginTop: 4 }}>Rules: {r.rules_fired.join(' · ')}</div>}
                      {contact && !done && (
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                          {[['Call', `Call ${first === 'them' ? 'them' : first}`], ['Pause plan', 'Pause the plan'], ['Keep chasing', 'Keep chasing']].map(([c, l]) => (
                            <button key={c} className="mc-press" disabled={busy === r.session_id} onClick={() => call(r, c)}
                              style={{ border: `1px solid ${T.lineHi}`, background: 'transparent', color: T.text, borderRadius: 999, padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>
                          ))}
                        </div>
                      )}
                      {contact && done && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, marginTop: 8 }}>
                          <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}><Dot size={8} /><span><b>You:</b> {done.choice === 'Call' ? `call ${first === 'them' ? 'them' : first}` : done.choice.toLowerCase()}</span></div>
                          {done.did.map((t) => <div key={t} style={{ display: 'flex', gap: 7, alignItems: 'flex-start', color: T.agent }}><span style={{ paddingTop: 5 }}><Diamond size={7} /></span>{t}</div>)}
                        </div>
                      )}
                    </div>
                    {(n > 0 || !contact) && (
                      <Link href={`/clinician/patients/${r.session_id}/review`} className="mc-press"
                        style={{ borderRadius: 999, background: T.lime, color: T.ink, fontWeight: 800, fontSize: 13, padding: '10px 16px', whiteSpace: 'nowrap', textDecoration: 'none' }}>
                        Review{n > 0 ? ` ${n}` : ''}
                      </Link>
                    )}
                  </Row>
                );
              })}
            </div>
          </section>
        )}

        {seg === 'c' && (
          <section style={{ paddingTop: 6 }}>
            <Eyebrow color={T.agent} mark="diamond">MeO is chasing · {chasing.length}</Eyebrow>
            <div style={{ color: T.muted, fontSize: 14, marginTop: 6 }}>Quiet, and still under your rule. MeO nudges on schedule. Each reaches you at {contactWeeks} weeks without contact.</div>
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 10 }}>
              {paused.map((r) => (
                <div key={r.session_id} style={{ display: 'grid', gridTemplateColumns: '36px minmax(0,1fr) auto', gap: 12, alignItems: 'center', padding: '11px 0', borderBottom: `1px solid ${T.line}` }}>
                  <Avatar name={r.name} size={34} tone="quiet" />
                  <div style={{ minWidth: 0 }}>
                    <Link href={`/clinician/patients/${r.session_id}`} style={{ fontWeight: 700, color: T.text, textDecoration: 'none' }}>{r.name}</Link>
                    <div style={{ fontSize: 13, color: T.muted }}>Paused by you{r.paused ? ` on ${new Date(`${r.paused}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''} · MeO isn&apos;t nudging</div>
                  </div>
                  <button className="mc-press" disabled={busy === r.session_id} onClick={() => call(r, 'Resume')}
                    style={{ border: `1px solid ${T.lineHi}`, background: 'transparent', color: T.text, borderRadius: 999, padding: '6px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Resume</button>
                </div>
              ))}
              {chasing.length === 0 && paused.length === 0 && <div style={{ padding: '14px 0', borderTop: `1px solid ${T.line}`, color: T.muted }}>Nobody. Everyone quiet has already reached you, or nobody is quiet.</div>}
              {chasing.map((r) => {
                const n = activity.nudges[r.session_id];
                const c = r.chasing!;
                return (
                  <div key={r.session_id} style={{ display: 'grid', gridTemplateColumns: '36px minmax(0,1fr) auto', gap: 12, alignItems: 'center', padding: '11px 0', borderBottom: `1px solid ${T.line}` }}>
                    <Avatar name={r.name} size={34} tone="quiet" />
                    <div style={{ minWidth: 0 }}>
                      <Link href={`/clinician/patients/${r.session_id}`} style={{ fontWeight: 700, color: T.text, textDecoration: 'none' }}>{r.name}</Link>
                      <div style={{ fontSize: 13, color: T.muted }}>
                        {c.extended ? 'You said keep chasing · ' : ''}{c.not_started ? 'Nothing logged since the plan' : `Quiet ${c.quiet_days} days`}
                        {n ? ` · nudged ${n.count} time${n.count === 1 ? '' : 's'}, last ${ago(n.last)}` : ' · no nudge sent yet'}
                      </div>
                    </div>
                    <div style={{ fontSize: 13, color: T.dim, textAlign: 'right', whiteSpace: 'nowrap' }}>reaches you in {c.reaches_you_in} day{c.reaches_you_in === 1 ? '' : 's'}</div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {seg === 'd' && (
          <section style={{ paddingTop: 6 }}>
            <Eyebrow color={T.agent} mark="diamond">MeO did this · last 14 days</Eyebrow>
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 14 }}>
              {did.length === 0 && <div style={{ padding: '12px 0', borderBottom: `1px solid ${T.line}`, color: T.muted }}>Nothing yet. Nudges and held-back values appear here as MeO works.</div>}
              {did.map((h, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '14px minmax(0,1fr) auto', gap: 12, padding: '12px 0', borderBottom: `1px solid ${T.line}` }}>
                  <span style={{ paddingTop: 7 }}><Diamond size={7} /></span>
                  <div><div style={{ fontWeight: 600 }}>{h.what}</div><div style={{ fontSize: 13, color: T.dim, marginTop: 2 }}>{h.detail}</div></div>
                  <div style={{ fontSize: 12, color: T.dim, whiteSpace: 'nowrap' }}>{h.when}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 13, color: T.muted, marginTop: 14 }}>MeO checks, reminds and summarises. It never changes a plan line or makes a clinical call.</div>
          </section>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, margin: '34px 0 10px' }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>On course</h2>
        <span style={{ color: T.dim, fontSize: 14 }}>{onCourse.length} patient{onCourse.length === 1 ? '' : 's'}</span>
      </div>
      {onCourse.length === 0 ? (
        <div style={{ color: T.muted, fontSize: 14, maxWidth: 640 }}>Nobody yet. A patient whose plan lines are all on track, with nothing flagged, lands here.</div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {onCourse.map((r) => (
            <Link key={r.session_id} href={`/clinician/patients/${r.session_id}`} className="mc-press"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8, border: `1px solid ${T.line}`, borderRadius: 999, padding: '6px 14px 6px 6px', color: T.text, textDecoration: 'none', fontSize: 14, fontWeight: 600 }}>
              <Avatar name={r.name} size={26} /> {r.name}
            </Link>
          ))}
        </div>
      )}
    </Screen>
  );
}
