'use client';

/**
 * Review (handoff v2, tab 2): an instrument, not a story.
 *
 * Every marker is checked against its optimal range and against the
 * practitioner's own escalation rules, in plain code (./v2 judge). What a rule
 * sends gets decision buttons; what it only notes says so and waits; a value
 * held back as implausible is never judged, only held for the practitioner's
 * call. Two views: Meterbolic's own meter markers, and lab or practice markers
 * uploaded by the care team.
 */

import React, { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/app/lib/auth';
import { Dot, Diamond, Screen, T, firstName, useAuthed, usePatient } from '../../../ui';
import { usePractitioner } from '../../../practitioner-context';
import { useRecord, type Series } from '../../../BriefVisuals';
import { PatientHeader, fmtDay, usePatientId } from '../shared';
import { ORDER, RULE_CHIP, RangeBar, TrendChart, judge, judgeScore, num, type Judged } from '../v2';

type View = 'meter' | 'lab';
interface Decision { choice: string; did: string[]; via?: string }

const CAPTURE: Record<string, string> = { device: 'meter', typed: 'typed from the meter', lab: 'lab', guided_test: 'guided test' };
const eyebrow: React.CSSProperties = { fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', color: T.dim };

function delta(j: Judged) {
  if (!j.latest || !j.prev || j.latest.held_back) return '';
  const d = j.latest.value - j.prev.value;
  return `${d > 0 ? '+' : d < 0 ? '−' : ''}${num(Math.abs(d))}`;
}

function changeText(j: Judged) {
  if (!j.latest || !j.prev) return 'first value';
  if (j.latest.held_back) return `held back · last believed ${num(j.prev.value)} on ${fmtDay(j.prev.date)}`;
  const d = j.latest.value - j.prev.value;
  const s = j.series;
  const wasOut = (s.optimal_high != null && j.prev.value > s.optimal_high) || (s.optimal_low != null && j.prev.value < s.optimal_low);
  const isOut = j.rs === 'sent' || j.rs === 'noted';
  let dir = '';
  if (s.optimal_low != null || s.optimal_high != null) {
    const dist = (v: number) => Math.max(0, (s.optimal_low ?? -Infinity) - v, v - (s.optimal_high ?? Infinity));
    const a = dist(j.prev.value), b = dist(j.latest.value);
    dir = b > a ? ' · moving away from optimal' : b < a ? ' · moving toward optimal' : isOut || wasOut ? ' · no closer to optimal' : ' · inside optimal';
  }
  return `${d > 0 ? '+' : d < 0 ? '−' : ''}${num(Math.abs(d))} since ${fmtDay(j.prev.date)}${dir}`;
}

function Chev({ open }: { open: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden
      style={{ marginTop: 4, flex: 'none', stroke: T.lime, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .35s cubic-bezier(.3,1.5,.5,1)' }}>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function Expanded({ j, id }: { j: Judged; id: string }) {
  return (
    <div className="mc-enter" style={{ gridColumn: '1 / -1', border: `1px solid ${T.line}`, borderRadius: 14, background: 'var(--pp-field)', padding: '18px 22px 16px' }}>
      <div style={{ display: 'flex', gap: 36, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div><div style={eyebrow}>OPTIMAL</div><div style={{ fontWeight: 700, marginTop: 2 }}>{j.band}</div></div>
        <div><div style={eyebrow}>LATEST</div><div style={{ fontWeight: 800, marginTop: 2, color: j.col }}>{j.latest ? `${num(j.latest.value)} ${j.unit}` : '—'}</div></div>
        <div><div style={eyebrow}>CHANGE</div><div style={{ fontWeight: 700, marginTop: 2 }}>{changeText(j)}</div></div>
        <span style={{ flex: 1 }} />
        <Link href={`/clinician/patients/${id}/between#bloods`} style={{ color: T.lime, fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>See it beside their lifestyle →</Link>
      </div>
      <TrendChart j={j} />
    </div>
  );
}

export default function ReviewPage() {
  const id = usePatientId();
  const patient = usePatient(id);
  const record = useRecord(id);
  const { settings } = usePractitioner();
  const rules = settings?.rules;
  const decisions = useAuthed<Record<string, Decision>>(id ? `/api/practitioner/decisions/${encodeURIComponent(id)}` : null);
  const [view, setView] = useState<View>('meter');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const name = firstName(patient.data?.patient_name);
  const whose = name === 'them' ? 'their' : `${name}’s`;

  const meter: Judged[] = (record.data?.meterbolic ?? []).filter((s) => s.points.length).map((s) => judge(s, rules));
  const score = judgeScore(record.data?.scores ?? [], rules);
  if (score) meter.push(score);
  meter.sort((a, b) => ORDER[a.rs] - ORDER[b.rs]);
  const labs = (record.data?.other_labs ?? []).filter((s) => s.points.length);
  const pending = meter.filter((j) => j.opts.length && !decisions.data?.[j.key]).length;

  const latestPt = (record.data?.meterbolic ?? []).flatMap((s) => s.points).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const fired = (rs: string) => meter.filter((j) => j.rs === rs).length;

  const decide = async (j: Judged, label: string) => {
    const choice = label.startsWith('Confirm') ? 'Confirm' : label;
    setBusy(j.key);
    try {
      await apiFetch(`/api/practitioner/decisions/${encodeURIComponent(id)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ marker: j.key, choice }),
      });
      decisions.reload();
    } finally {
      setBusy(null);
    }
  };

  const groups: [string, Series[]][] = Object.entries(
    labs.reduce<Record<string, Series[]>>((acc, s) => { (acc[s.category || 'Other'] ||= []).push(s); return acc; }, {}),
  );
  const lastLab = labs.flatMap((s) => s.points.map((p) => p.date)).sort().pop();
  const monthsAgo = lastLab ? Math.round((Date.now() - new Date(lastLab).getTime()) / (30.4 * 86400000)) : null;
  const kraft = record.data?.kraft;

  return (
    <Screen header={<PatientHeader id={id} title="Review" sub={(nm) => `${nm} · every number against its optimal range`} />}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 20, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 280 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.14em', color: T.orange }}>REVIEW · EVERY NUMBER AGAINST ITS OPTIMAL RANGE</div>
          <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.01em', marginTop: 8 }}>
            {record.loading && !record.data ? 'Reading the record…' : pending ? `${pending} marker${pending === 1 ? ' needs' : 's need'} your call` : 'Nothing waiting for your call'}
          </div>
          <div style={{ color: T.muted, fontSize: 14, marginTop: 2 }}>Checked against your escalation rules in plain code, with no model involved. Optimal ranges are from Truth Engine, not lab-normal.</div>
        </div>
        <div role="tablist" aria-label="Markers shown" data-tour="review-views" style={{ display: 'flex', gap: 4, padding: 4, border: `1px solid ${T.lineHi}`, borderRadius: 999 }}>
          {([['meter', `Meterbolic markers · ${meter.length}`], ['lab', `Lab & practice markers · ${labs.length}`]] as [View, string][]).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={view === k} className="mc-press" onClick={() => { setView(k); setOpen(null); }}
              style={{ border: 0, borderRadius: 999, padding: '8px 16px', fontSize: 13, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'inherit', background: view === k ? T.lime : 'transparent', color: view === k ? T.ink : T.muted }}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {view === 'meter' && (
        <>
          <div style={{ display: 'flex', gap: 18, fontSize: 13, color: T.muted, flexWrap: 'wrap', marginTop: 18 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><span style={{ width: 22, height: 10, borderRadius: 3, background: T.limeSoft, border: `1px solid ${T.lime}` }} />Optimal range</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: T.dim }} />Earlier</span>
            {latestPt && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><span style={{ width: 12, height: 12, borderRadius: '50%', background: T.orange }} />Latest · {CAPTURE[latestPt.captured_by || ''] || 'meter'}, {fmtDay(latestPt.date)}</span>}
            <span style={{ color: T.text, fontWeight: 600 }}>Tap a marker to see its trend</span>
          </div>
          {(() => {
            const last = (record.data?.beyond_range ?? []).filter((b) => b.date === record.data?.beyond_range?.[0]?.date);
            if (!last.length) return null;
            const NAME: Record<string, string> = { Triglyceride: 'Triglycerides', Cholesterol: 'Total cholesterol' };
            return (
              <div style={{ marginTop: 12, padding: '12px 16px', borderRadius: 12, border: `1px solid ${T.line}`, background: T.holdSoft, fontSize: 14, color: T.text }}>
                <b>{fmtDay(last[0].date)}:</b> the meter showed {last.map((b) => `${NAME[b.marker] || b.marker} ${b.flag === 'lo' ? 'Lo' : 'Hi'}`).join(', ')}, {last.some((b) => b.flag === 'lo') ? 'below' : 'above'} what it can measure. There’s no number, so {last.length === 1 ? 'it isn’t' : 'they aren’t'} judged here. Your call whether to ask for a retest.
              </div>
            );
          })()}
          <div data-tour="review-table" style={{ background: T.card, border: `1px solid ${T.lineHi}`, borderRadius: 18, marginTop: 12, overflowX: 'auto' }}>
            <div style={{ minWidth: 1040 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '170px 110px minmax(200px,1fr) 240px 270px', gap: 20, padding: '14px 22px', borderBottom: `1px solid ${T.lineHi}`, ...eyebrow }}>
                <span>MARKER</span><span>LATEST</span><span>AGAINST OPTIMAL</span><span data-tour="review-rule">YOUR RULE</span><span data-tour="review-call">YOUR CALL</span>
              </div>
              {meter.length === 0 && <div style={{ padding: '18px 22px', color: T.muted }}>{record.loading ? 'Reading the record…' : 'No meter readings on file yet.'}</div>}
              {meter.map((j) => {
                const isOpen = open === j.key;
                const d = decisions.data?.[j.key];
                const [chip, cc, cb] = RULE_CHIP[j.rs];
                return (
                  <div key={j.key} style={{ display: 'grid', gridTemplateColumns: '170px 110px minmax(200px,1fr) 240px 270px', gap: '16px 20px', padding: '18px 22px', borderBottom: `1px solid ${T.line}`, alignItems: 'center', background: isOpen ? T.cardHi : 'transparent' }}>
                    <button onClick={() => setOpen(isOpen ? null : j.key)} aria-expanded={isOpen}
                      style={{ border: 0, background: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', color: T.text, display: 'flex', gap: 9, alignItems: 'flex-start', fontFamily: 'inherit', fontSize: 15 }}>
                      <Chev open={isOpen} />
                      <span>
                        <span style={{ display: 'block', fontWeight: 700 }}>{j.name}</span>
                        <span style={{ display: 'block', fontSize: 12, color: T.dim }}>{j.prev ? `was ${num(j.prev.value)} on ${fmtDay(j.prev.date)}` : 'first value'}</span>
                      </span>
                    </button>
                    <div>
                      <span style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', color: j.col }}>{j.latest ? num(j.latest.value) : '—'}</span>{' '}
                      <span style={{ fontSize: 12, color: T.dim }}>{j.unit}</span>
                      <div style={{ fontSize: 12, fontWeight: 700, color: T.muted }}>{delta(j) || '—'}</div>
                    </div>
                    <div>
                      <RangeBar j={j} />
                      <div style={{ fontSize: 12, color: T.dim, marginTop: 4 }}>{j.band}</div>
                    </div>
                    <div>
                      <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 800, letterSpacing: '.06em', borderRadius: 6, padding: '3px 8px', color: cc, background: cb }}>{chip}</span>
                      <div style={{ fontSize: 13, color: T.muted, marginTop: 5 }}>{j.ruleText}</div>
                    </div>
                    <div>
                      {j.opts.length > 0 && !d && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {j.opts.map((o, i) => (
                            <button key={o} className="mc-press" disabled={busy === j.key} onClick={() => decide(j, o)}
                              style={{ border: `1px solid ${i === 0 ? T.lime : T.lineHi}`, background: i === 0 ? T.lime : 'transparent', color: i === 0 ? T.ink : T.text, borderRadius: 999, padding: '7px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                              {o}
                            </button>
                          ))}
                        </div>
                      )}
                      {d && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                          <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}><Dot size={8} /><span><b>You:</b> {d.choice}{d.via ? <span style={{ color: T.dim }}> · {d.via.toLowerCase()}</span> : null}</span></div>
                          {d.did.slice(1).map((t) => <div key={t} style={{ display: 'flex', gap: 7, alignItems: 'flex-start', color: T.agent }}><span style={{ paddingTop: 5 }}><Diamond size={7} /></span>{t}</div>)}
                        </div>
                      )}
                      {!j.opts.length && <div style={{ fontSize: 13, color: T.dim }}>{j.rs === 'noted' ? 'Nothing to decide. Reaches you if it repeats.' : 'Nothing to decide.'}</div>}
                    </div>
                    {isOpen && <Expanded j={j} id={id} />}
                  </div>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,380px),1fr))', gap: 18, marginTop: 18 }}>
            <div data-tour="review-rules" style={{ background: T.card, border: `1px solid ${T.line}`, borderRadius: 16, padding: '20px 22px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: T.dim }}>YOUR ESCALATION RULES · THIS CYCLE</div>
                <Link href="/clinician/settings" style={{ color: T.lime, fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>Edit →</Link>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', marginTop: 10, fontSize: 14 }}>
                {([
                  [`Outside optimal on ${rules?.out?.n ?? 2} readings in a row → you`, meter.filter((j) => j.rs === 'sent' && j.key !== 'Biological Age Score').length, T.orange, 'fired'],
                  ['Outside what a meter can read → held for you', fired('held'), T.amber, 'fired'],
                  [`Score rises more than ${rules?.rise?.n ?? 5} → you`, score?.rs === 'sent' ? 1 : 0, T.orange, 'fired'],
                  ['Outside optimal once → noted, not sent', fired('noted'), T.muted, 'noted'],
                ] as [string, number, string, string][]).map(([l, n, c, w]) => (
                  <div key={l} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: `1px solid ${T.line}` }}>
                    <span>{l}</span><b style={{ color: n ? c : T.dim, whiteSpace: 'nowrap' }}>{n ? `${n} ${w}` : '0'}</b>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0' }}><span>Safety risk in conversation → email at once</span><b style={{ color: T.dim }}>always on</b></div>
              </div>
            </div>
            {!!kraft?.points?.length && (
              <div style={{ background: T.card, border: `1px solid ${T.line}`, borderRadius: 16, padding: '20px 22px' }}>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: T.dim }}>KRAFT CURVE · CLINIC TEST{kraft.date ? `, ${fmtDay(kraft.date).toUpperCase()}` : ''}</div>
                <div style={{ fontSize: 13, color: T.muted, marginTop: 6 }}>No rule judges this one. The pattern is yours to read.</div>
                <div style={{ display: 'grid', gridTemplateColumns: `120px repeat(${kraft.points.length},1fr)`, gap: '6px 10px', marginTop: 14, fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
                  <span style={{ color: T.dim, fontSize: 12 }}>minutes</span>
                  {kraft.points.map((p, i) => <span key={i} style={{ color: T.dim, fontSize: 12 }}>{p.minute ?? '—'}</span>)}
                  <span style={{ color: T.muted }}>Glucose, mmol/L</span>
                  {kraft.points.map((p, i) => <b key={i}>{p.Glucose != null ? num(p.Glucose) : '—'}</b>)}
                  <span style={{ color: T.muted }}>Insulin, µIU/mL</span>
                  {kraft.points.map((p, i) => <b key={i}>{p.Insulin != null ? num(p.Insulin) : '—'}</b>)}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {view === 'lab' && (
        <>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginTop: 18, padding: '14px 18px', border: `1px solid ${T.line}`, borderRadius: 14, background: T.card }}>
            <span style={{ flex: 1, minWidth: 260, fontSize: 14, color: T.muted }}>From lab panels uploaded by you or another practitioner on {whose} care team, judged against the same optimal ranges. Meterbolic’s own meter markers are in the first view. Tap a marker for its trend.</span>
            {lastLab && <span style={{ fontSize: 13, fontWeight: 700, color: (monthsAgo ?? 0) >= 3 ? T.amber : T.muted }}>Last lab panel {fmtDay(lastLab)}{monthsAgo ? `, ${monthsAgo} month${monthsAgo === 1 ? '' : 's'} ago` : ''}</span>}
          </div>
          <div style={{ background: T.card, border: `1px solid ${T.lineHi}`, borderRadius: 18, marginTop: 12, overflowX: 'auto' }}>
            <div style={{ minWidth: 980 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '190px 120px minmax(180px,1fr) 130px 230px 140px', gap: 18, padding: '14px 22px', borderBottom: `1px solid ${T.lineHi}`, ...eyebrow }}>
                <span>MARKER</span><span>LATEST</span><span>AGAINST OPTIMAL</span><span>OPTIMAL</span><span>SOURCE</span><span>YOUR RULE</span>
              </div>
              {groups.length === 0 && <div style={{ padding: '18px 22px', color: T.muted }}>No lab panels uploaded for {name === 'them' ? 'this patient' : name} yet.</div>}
              {groups.map(([g, list]) => (
                <React.Fragment key={g}>
                  <div style={{ padding: '16px 22px 6px', fontSize: 12, fontWeight: 800, letterSpacing: '.1em', color: T.lime }}>{g.toUpperCase()} <span style={{ color: T.dim, fontWeight: 600, letterSpacing: 0 }}>· {list.length}</span></div>
                  {list.map((s) => {
                    const j = judge(s, rules);
                    const k = `lab:${s.name}`;
                    const isOpen = open === k;
                    const last = s.points[s.points.length - 1];
                    const rule = j.rs === 'sent' ? ['Sent to you', T.orange] : j.rs === 'noted' ? ['Noted · once', T.muted] : j.rs === 'held' ? ['Held for you', T.amber] : ['Clear', T.lime];
                    return (
                      <div key={k} style={{ display: 'grid', gridTemplateColumns: '190px 120px minmax(180px,1fr) 130px 230px 140px', gap: '12px 18px', padding: '11px 22px', borderBottom: `1px solid ${T.line}`, alignItems: 'center', fontSize: 14, background: isOpen ? T.cardHi : 'transparent' }}>
                        <button onClick={() => setOpen(isOpen ? null : k)} aria-expanded={isOpen}
                          style={{ border: 0, background: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', color: T.text, display: 'flex', gap: 9, alignItems: 'center', fontWeight: 600, fontSize: 14, fontFamily: 'inherit' }}>
                          <Chev open={isOpen} />{s.display_name}
                        </button>
                        <span><b style={{ fontSize: 17, color: j.col }}>{last ? num(last.value) : '—'}</b> <span style={{ fontSize: 12, color: T.dim }}>{s.unit}</span></span>
                        <RangeBar j={j} h={16} />
                        <span style={{ color: T.muted, fontSize: 13 }}>{j.band.replace(/^optimal /, '')}</span>
                        <span style={{ color: T.muted, fontSize: 13 }}>{last?.source || CAPTURE[last?.captured_by || ''] || 'lab panel'}{last ? ` · ${fmtDay(last.date)}` : ''}</span>
                        <span style={{ fontSize: 12, fontWeight: 800, color: rule[1] }}>{rule[0]}</span>
                        {isOpen && <Expanded j={j} id={id} />}
                      </div>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </div>
        </>
      )}
    </Screen>
  );
}
