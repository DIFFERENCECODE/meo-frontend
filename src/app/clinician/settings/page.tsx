'use client';

/**
 * Settings (handoff v2 screen 6): your account, how the portal leads for you,
 * and the rules MeO works by. Rules are stored per practitioner
 * (app/services/practitioner_settings.py); the safety email and the two
 * autonomy limits are locked on the server as well as here.
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { PERSONAS } from '../persona';
import { usePanel } from '../panel-context';
import { RULE_DEFS, usePractitioner, type RuleId } from '../practitioner-context';
import { Diamond, Dot, Eyebrow, PageHeader, Screen, T, usePersona } from '../ui';
import { PORTAL_TOUR_EVENT, TOURS, type TourRequest } from '../tour';

const askTour = (detail: TourRequest) => window.dispatchEvent(new CustomEvent(PORTAL_TOUR_EVENT, { detail }));

function Toggle({ on, locked, label, onChange }: { on: boolean; locked?: boolean; label: string; onChange?: () => void }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} aria-disabled={locked} onClick={locked ? undefined : onChange}
      style={{ width: 46, height: 28, borderRadius: 14, border: 0, padding: 0, position: 'relative', cursor: locked ? 'not-allowed' : 'pointer', background: on ? T.lime : T.lineHi, opacity: locked ? 0.7 : 1, transition: 'background .2s', flex: 'none' }}>
      <span style={{ position: 'absolute', top: 4, width: 20, height: 20, borderRadius: '50%', background: '#fff', left: on ? 22 : 4, transition: 'left .32s cubic-bezier(.34,1.45,.5,1)' }} />
    </button>
  );
}

const TONE = { lime: T.lime, hold: T.amber, agent: T.agent, warn: T.orange };

const AUTO = [
  { id: 'remind', t: 'Send reminders and nudges to patients', note: 'Off pauses every nudge to your patients' },
  { id: 'hold', t: 'Hold a booking slot while you decide', note: 'Stored; bookings live in this browser for now' },
  { id: 'explain', t: 'Explain plan lines to patients, in your words', note: 'Stored; the coach explains plan lines today' },
] as const;
const AUTO_LOCKED = [
  { t: 'Send a message in your name', st: 'Always asks you' },
  { t: 'Change a plan line or make a clinical call', st: 'Never' },
];

const card: React.CSSProperties = { background: T.card, border: `1px solid ${T.line}`, borderRadius: 20, padding: '22px 26px' };

export default function SettingsPage() {
  const { profile, settings, save } = usePractitioner();
  const { rows } = usePanel();
  const [persona, setPersona] = usePersona();
  const [focus, setFocus] = useState<string | null>(null);

  // Arriving from a sidebar rule: scroll to it and light it for 2.2s.
  useEffect(() => {
    const id = typeof window !== 'undefined' ? window.location.hash.replace('#', '') : '';
    if (!id || !settings) return;
    const el = document.getElementById(id);
    if (!el) return;
    const pane = el.closest('[data-mc-scroll]') as HTMLElement | null;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (pane) pane.scrollTo({ top: el.offsetTop - 120, behavior: reduce ? 'auto' : 'smooth' });
    setFocus(id);
    const t = setTimeout(() => setFocus(null), 2200);
    return () => clearTimeout(t);
  }, [settings]);

  const setRule = (id: RuleId, patch: { on?: boolean; n?: number }) => save({ rules: { [id]: patch } });

  return (
    <Screen header={<PageHeader title="Settings" sub="Your account, how the portal leads for you, and the rules MeO works by." />}>
      <div style={{ maxWidth: 1100 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 400px), 1fr))', gap: 18 }}>
          <section style={card}>
            <Eyebrow>Profile</Eyebrow>
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 8 }}>
              {[
                ['Name', profile.name || '…'],
                ['Email', profile.email || '…'],
                ['Role', profile.role === 'admin' ? 'Admin' : settings?.profession || 'Practitioner'],
                ['Panel', `${rows.length} patient${rows.length === 1 ? '' : 's'}`],
              ].map(([k, v], i, a) => (
                <div key={k} style={{ padding: '12px 0', borderBottom: i < a.length - 1 ? `1px solid ${T.line}` : undefined }}>
                  <div style={{ fontSize: 13, color: T.dim }}>{k}</div><div style={{ fontWeight: 700 }}>{v}</div>
                </div>
              ))}
            </div>
          </section>
          <section style={card}>
            <Eyebrow>Your view</Eyebrow>
            <div style={{ fontSize: 14, color: T.muted, marginTop: 6 }}>Sets what leads on every screen. It never changes a value or a flag.</div>
            <div role="radiogroup" aria-label="Your view" style={{ display: 'flex', flexDirection: 'column', marginTop: 8 }}>
              {PERSONAS.map((p) => {
                const on = p.id === persona;
                return (
                  <button key={p.id} role="radio" aria-checked={on} onClick={() => setPersona(p.id)} className="mc-press"
                    style={{ display: 'flex', gap: 14, alignItems: 'center', border: 0, borderTop: `1px solid ${T.line}`, background: 'transparent', color: T.text, padding: '14px 0', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                    <span style={{ width: 22, height: 22, flex: 'none', borderRadius: '50%', border: `2px solid ${on ? T.lime : T.lineHi}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: on ? T.lime : 'transparent' }} />
                    </span>
                    <span><span style={{ display: 'block', fontWeight: 700 }}>{p.label}</span><span style={{ display: 'block', fontSize: 13, color: T.muted }}>{p.blurb}</span></span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <section data-tour="settings-tours" style={{ ...card, marginTop: 18 }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 260 }}>
              <Eyebrow>Product tours</Eyebrow>
              <div style={{ fontSize: 15, marginTop: 6, color: T.muted }}>Each screen explains itself the first time you open it. Take any of them again here.</div>
            </div>
            <button className="mc-press" onClick={() => askTour({ all: true })}
              style={{ border: 0, background: T.lime, color: T.ink, borderRadius: 999, padding: '10px 18px', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
              Start from the beginning
            </button>
          </div>
          <div style={{ marginTop: 12 }}>
            {TOURS.map((t) => {
              const done = (settings?.tours_seen ?? []).includes(t.id) || (t.id === 'panel' && !!settings?.toured_at);
              return (
                <div key={t.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 14, alignItems: 'center', padding: '12px 0', borderTop: `1px solid ${T.line}` }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{t.label} <span style={{ fontWeight: 500, fontSize: 13, color: done ? T.dim : T.lime }}>· {done ? 'seen' : 'not seen yet'}</span></div>
                    <div style={{ fontSize: 13, color: T.muted, marginTop: 2 }}>{t.blurb}{t.patient !== undefined ? ' Opens on the first patient on your panel.' : ''}</div>
                  </div>
                  <button className="mc-press" onClick={() => askTour({ screen: t.id })}
                    style={{ border: `1px solid ${T.lineHi}`, background: 'transparent', color: T.text, borderRadius: 999, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                    Take this tour
                  </button>
                </div>
              );
            })}
          </div>
          <button className="mc-press" onClick={() => save({ tours_reset: true })}
            style={{ marginTop: 8, border: 0, background: 'none', color: T.lime, fontWeight: 700, fontSize: 13, cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>
            Show every tour again on its next visit
          </button>
        </section>

        <section data-tour="settings-rules" style={{ ...card, marginTop: 18, border: `1px solid ${T.lineHi}` }}>
          <Eyebrow color={T.lime} mark="dot">Your rules · what reaches you</Eyebrow>
          <div style={{ marginTop: 10 }}>
            {!settings && <div style={{ padding: '14px 0', color: T.muted }}>Loading your rules…</div>}
            {settings && RULE_DEFS.map((d) => {
              const r = settings.rules[d.id];
              const locked = d.id === 'safety';
              const step = d.step ?? 1;
              return (
                <div key={d.id} id={`rule-${d.id}`} className={focus === `rule-${d.id}` ? 'mc-rule-focus' : undefined}
                  style={{ display: 'grid', gridTemplateColumns: '52px minmax(0,1fr) 180px', gap: 16, alignItems: 'center', padding: focus === `rule-${d.id}` ? '14px 12px' : '14px 0', borderTop: `1px solid ${T.line}`, borderRadius: 12, transition: 'padding .3s' }}>
                  <Toggle on={r.on} locked={locked} label={d.pre} onChange={() => setRule(d.id, { on: !r.on })} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 15, color: r.on ? T.text : T.dim }}>
                      <span>{d.pre}</span>
                      {d.post && r.n != null && (
                        <>
                          <span style={{ display: 'inline-flex', alignItems: 'center', border: `1px solid ${T.lineHi}`, borderRadius: 999, overflow: 'hidden' }}>
                            <button aria-label="Less" disabled={r.n <= (d.min ?? 1)} onClick={() => setRule(d.id, { n: r.n! - step })}
                              style={{ border: 0, background: 'transparent', color: T.text, width: 30, height: 28, cursor: 'pointer', fontSize: 16, fontWeight: 700 }}>−</button>
                            <b style={{ minWidth: 26, textAlign: 'center', color: T.lime }}>{r.n}</b>
                            <button aria-label="More" disabled={r.n >= (d.max ?? 99)} onClick={() => setRule(d.id, { n: r.n! + step })}
                              style={{ border: 0, background: 'transparent', color: T.text, width: 30, height: 28, cursor: 'pointer', fontSize: 16, fontWeight: 700 }}>+</button>
                          </span>
                          <span>{d.post}</span>
                        </>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: T.dim, marginTop: 4 }}>
                      {r.by}{!d.applied && ' · stored; MeO’s default still decides this flag for now'}
                    </div>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, textAlign: 'right', color: TONE[d.tone] }}>{d.who}</div>
                </div>
              );
            })}
          </div>
        </section>

        <section style={{ ...card, marginTop: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 260 }}>
              <Eyebrow>Or say it</Eyebrow>
              <div style={{ fontSize: 15, marginTop: 6 }}>Tell MeO a rule in plain words. It drafts the change. Nothing changes until you apply it.</div>
            </div>
            <Link href="/clinician/talk" className="mc-press" style={{ border: `1px solid ${T.lime}`, color: T.lime, borderRadius: 999, padding: '10px 18px', fontSize: 14, fontWeight: 800, textDecoration: 'none', whiteSpace: 'nowrap' }}>Talk to MeO</Link>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            {['Send me any biomarker the first time it’s outside optimal', 'Pause nudges over Christmas', 'Bring silent patients to me at four weeks'].map((c) => (
              <Link key={c} href="/clinician/talk" className="mc-press" style={{ border: `1px solid ${T.lineHi}`, color: T.text, borderRadius: 999, padding: '8px 14px', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>“{c}”</Link>
            ))}
          </div>
        </section>

        <section data-tour="settings-auto" style={{ ...card, marginTop: 18, background: T.agentSoft }}>
          <Eyebrow color={T.agent} mark="diamond">What MeO may do without asking</Eyebrow>
          <div style={{ marginTop: 10 }}>
            {settings && AUTO.map((a) => {
              const on = settings.autonomy[a.id];
              return (
                <div key={a.id} style={{ display: 'grid', gridTemplateColumns: '52px minmax(0,1fr) 180px', gap: 16, alignItems: 'center', padding: '14px 0', borderTop: `1px solid ${T.line}` }}>
                  <Toggle on={on} label={a.t} onChange={() => save({ autonomy: { [a.id]: !on } })} />
                  <span><span style={{ display: 'block', fontSize: 15 }}>{a.t}</span><span style={{ display: 'block', fontSize: 12, color: T.dim }}>{a.note}</span></span>
                  <span style={{ fontSize: 13, fontWeight: 700, textAlign: 'right', color: on ? T.agent : T.dim }}>{on ? 'Allowed' : 'Off'}</span>
                </div>
              );
            })}
            {AUTO_LOCKED.map((a) => (
              <div key={a.t} style={{ display: 'grid', gridTemplateColumns: '52px minmax(0,1fr) 180px', gap: 16, alignItems: 'center', padding: '14px 0', borderTop: `1px solid ${T.line}` }}>
                <Toggle on={false} locked label={a.t} />
                <span style={{ fontSize: 15 }}>{a.t}</span>
                <span style={{ fontSize: 13, fontWeight: 700, textAlign: 'right', color: T.orange }}>{a.st}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: T.muted, marginTop: 12 }}>
            <Diamond size={7} /> MeO never sends in your name without your tap. <Dot size={8} /> Everything it drafts waits for you.
          </div>
        </section>
      </div>
    </Screen>
  );
}
