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
import { Avatar, Diamond, Eyebrow, PageHeader, Screen, Segmented, T } from './ui';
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

const Row = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '44px minmax(0,1fr) auto', gap: 14, alignItems: 'center', padding: '16px 0', borderTop: `1px solid ${T.line}` }}>{children}</div>
);

export default function PanelPage() {
  const { rows, loading, loadedAt } = usePanel();
  const { activity, settings } = usePractitioner();
  const [seg, setSeg] = useState<Seg>('w');

  const waiting = waitingRows(rows);
  const chasing = chasingRows(rows);
  const onCourse = rows.filter((r) => r.urgency_level === 'low' && !r.chasing && (r.plan?.judged ?? 0) > 0 && (r.plan?.off_track ?? 0) === 0);
  const held = rows.flatMap((r) => (r.needs_review ?? []).map((v) => ({ who: r.name, what: v })));
  const did = [
    ...held.map((h) => ({ what: `Held back ${h.what} for ${(h.who || 'a patient').split(' ')[0]}`, detail: 'Kept out of the brief and the flags until you confirm it', when: 'latest reading' })),
    ...activity.did.map((a) => ({ what: a.what, detail: 'Under your reminder rules · in-app', when: ago(a.at) })),
  ];
  const contactWeeks = settings?.rules.contact.n ?? 6;
  const decisions = waiting.length;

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
                : `${decisions} patient${decisions === 1 ? '' : 's'} sent by your rules.`}
            </div>
            <div style={{ color: T.muted, marginTop: 4 }}>Everything else, MeO is handling. Each item below is here because one of your rules sent it.</div>
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 18 }}>
              {rows.length === 0 && !loading && (
                <div style={{ padding: '16px 0', borderTop: `1px solid ${T.line}`, color: T.muted, maxWidth: 640 }}>
                  No patients are linked to you yet. Your panel shows the patients linked to your account, and no one else&apos;s.
                </div>
              )}
              {waiting.map((r) => (
                <Row key={r.session_id}>
                  <Avatar name={r.name} tone={r.urgency_level === 'high' || r.moving_away ? 'warn' : 'lime'} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{r.name || 'Unknown'}</div>
                    <div style={{ color: T.muted, fontSize: 14, marginTop: 2 }}>{reason(r)}</div>
                    {!!r.rules_fired?.length && <div style={{ fontSize: 12, color: T.dim, marginTop: 4 }}>Rules: {r.rules_fired.join(' · ')}</div>}
                  </div>
                  <Link href={`/clinician/patients/${r.session_id}/review`} className="mc-press"
                    style={{ borderRadius: 999, background: T.lime, color: T.ink, fontWeight: 800, fontSize: 13, padding: '10px 16px', whiteSpace: 'nowrap', textDecoration: 'none' }}>
                    Review
                  </Link>
                </Row>
              ))}
            </div>
          </section>
        )}

        {seg === 'c' && (
          <section style={{ paddingTop: 6 }}>
            <Eyebrow color={T.agent} mark="diamond">MeO is chasing · {chasing.length}</Eyebrow>
            <div style={{ color: T.muted, fontSize: 14, marginTop: 6 }}>Quiet, and still under your rule. MeO nudges on schedule. Each reaches you at {contactWeeks} weeks without contact.</div>
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 10 }}>
              {chasing.length === 0 && <div style={{ padding: '14px 0', borderTop: `1px solid ${T.line}`, color: T.muted }}>Nobody. Everyone quiet has already reached you, or nobody is quiet.</div>}
              {chasing.map((r) => {
                const n = activity.nudges[r.session_id];
                const c = r.chasing!;
                return (
                  <div key={r.session_id} style={{ display: 'grid', gridTemplateColumns: '36px minmax(0,1fr) auto', gap: 12, alignItems: 'center', padding: '11px 0', borderBottom: `1px solid ${T.line}` }}>
                    <Avatar name={r.name} size={34} tone="quiet" />
                    <div style={{ minWidth: 0 }}>
                      <Link href={`/clinician/patients/${r.session_id}`} style={{ fontWeight: 700, color: T.text, textDecoration: 'none' }}>{r.name}</Link>
                      <div style={{ fontSize: 13, color: T.muted }}>
                        {c.not_started ? 'Nothing logged since the plan' : `Quiet ${c.quiet_days} days`}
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
