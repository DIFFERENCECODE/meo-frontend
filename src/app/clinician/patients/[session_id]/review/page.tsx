'use client';

/**
 * Needs review (storyboard p04).
 *
 * The judged markers are the screen: one row per biomarker, flagged in code
 * against optimal ranges (the Truth Engine's biomarker reference), not the lab's
 * reference range and not a model. Open a row and it shows that marker's trend
 * over time, placed by when each reading was taken, so the practitioner sees
 * when a value moved, not just where it landed. The right column says exactly
 * what reaches the practitioner and when.
 */

import React, { useState } from 'react';
import { apiFetch } from '@/app/lib/auth';
import { Btn, Card, Dot, Eyebrow, Label, Pill, Screen, Segmented, State, T, YouThenMeo, useAuthed } from '../../../ui';
import { Columns, PatientAsk, PatientHeader, fmtDay, plans, useBetween, usePatientId } from '../shared';
import { MarkerTrend, useRecord, type Series } from '../../../BriefVisuals';

interface Flag {
  biomarker_name: string;
  display_name: string;
  value: number;
  unit: string;
  optimal_low: number | null;
  optimal_high: number | null;
  status: 'high' | 'low' | 'optimal';
  delta: number | null;
  trend: string | null;
  source?: 'lab_panel' | 'guided_test';
  as_of?: string | null;
}
interface Flags { flags: Flag[]; all_results: Flag[]; test_dates: string[]; guided_as_of?: string | null }

const STATUS = { high: T.orange, low: T.orange, optimal: T.lime } as const;

const metaK: React.CSSProperties = { fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: T.dim };
const metaV: React.CSSProperties = { fontSize: 13.5, fontWeight: 600, marginTop: 2, fontVariantNumeric: 'tabular-nums' };

function range(f: Flag) {
  if (f.optimal_low != null && f.optimal_high != null) return `${f.optimal_low} to ${f.optimal_high}`;
  if (f.optimal_high != null) return `under ${f.optimal_high}`;
  if (f.optimal_low != null) return `over ${f.optimal_low}`;
  return '—';
}

function change(f: Flag) {
  if (f.delta == null) return f.trend || 'first value';
  const sign = f.delta > 0 ? '+' : '';
  return `${f.trend ? `${f.trend} · ` : ''}${sign}${Number(f.delta.toFixed(2))}`;
}

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');

/** A plain SVG line, scaled to its own range: the shape, not a chart. */
function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const w = 340, h = 70, lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 6 - ((v - lo) / span) * (h - 12)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export default function ReviewPage() {
  const id = usePatientId();
  const flags = useAuthed<Flags>(id ? `/api/patients/${encodeURIComponent(id)}/labs/flags` : null);
  const record = useRecord(id);
  const between = useBetween(id);
  const rows = flags.data?.all_results ?? [];
  const out = rows.filter((r) => r.status !== 'optimal').length;
  const allSeries: Series[] = [...(record.data?.meterbolic ?? []), ...(record.data?.other_labs ?? [])];
  const seriesFor = (f: Flag): Series | null =>
    allSeries.find((s) => {
      const keys = [norm(s.name), norm(s.display_name)];
      return keys.includes(norm(f.biomarker_name)) || keys.includes(norm(f.display_name));
    }) ?? null;
  const [openMarker, setOpenMarker] = useState<string | null>(null);
  const [view, setView] = useState<'flagged' | 'all'>('flagged');
  const decisions = useAuthed<Record<string, { choice: string; did: string[] }>>(id ? `/api/practitioner/decisions/${encodeURIComponent(id)}` : null);
  const [deciding, setDeciding] = useState<string | null>(null);
  const flagged = rows.filter((r) => r.status !== 'optimal');
  const pending = flagged.filter((f) => !decisions.data?.[f.display_name]).length;
  const shown = view === 'flagged' ? flagged : rows;
  const decide = async (f: Flag, choice: string) => {
    setDeciding(f.display_name);
    try {
      await apiFetch(`/api/practitioner/decisions/${encodeURIComponent(id)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ marker: f.display_name, choice }),
      });
      decisions.reload();
    } finally {
      setDeciding(null);
    }
  };

  const scored = (between.data?.readings ?? []).filter((r) => r.bas != null && r.date).slice().reverse();
  const lastReading = between.data?.readings?.[0]?.date;
  const lines = plans(between.data);
  // A plan line with activity is named individually; the quiet ones (nothing
  // recorded) are collapsed into one count rather than repeated verbatim.
  const spoken = lines.filter((l) => l.progress?.status !== 'no_data');
  const silent = lines.filter((l) => l.progress?.status === 'no_data');

  return (
    <Screen
      header={
        <PatientHeader
          id={id}
          title="Needs review"
          sub={(name) => `${name} · flagged against optimal ranges, not lab-normal ranges`}
          right={
            <>
              {lastReading && <Pill>Last reading {fmtDay(lastReading)}</Pill>}
              <Btn primary href={`/clinician/patients/${id}`}>Open profile</Btn>
            </>
          }
        />
      }
      ask={<PatientAsk id={id} example="which readings moved after the plan started?" />}
    >
      <Columns
        left={
          <>
            <State loading={flags.loading && !flags.data} error={flags.error}>
              <Card style={{ padding: '14px 20px' }}>
                {rows.length === 0 ? (
                  <div style={{ fontSize: 13.5, color: T.muted }}>No biomarker values on file yet.</div>
                ) : (
                  <>
                    <Eyebrow color={T.orange}>Review · every number against its optimal range</Eyebrow>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', margin: '10px 0 14px' }}>
                      <div style={{ flex: 1, minWidth: 220, fontSize: 24, fontWeight: 800, letterSpacing: '-0.01em' }}>
                        {pending ? `${pending} marker${pending === 1 ? ' needs' : 's need'} your call` : flagged.length ? 'Every flag has your call' : 'Nothing outside optimal'}
                      </div>
                      <Segmented label="Markers shown" value={view} onChange={setView} options={[
                        { id: 'flagged', label: `Outside optimal · ${flagged.length}` },
                        { id: 'all', label: `All bloods · ${rows.length}` },
                      ]} />
                    </div>
                    <div style={{ fontSize: 13, color: T.muted, lineHeight: 1.5, marginBottom: 12 }}>
                      Judged against optimal ranges, not the lab&apos;s reference range. Computed in code, model-free · {out} of {rows.length} outside range. Open a marker for its trend.
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {shown.length === 0 && <div style={{ fontSize: 14, color: T.muted, padding: '8px 0' }}>Nothing outside optimal on the latest values.</div>}
                      {shown.map((f) => {
                        const isOpen = openMarker === f.biomarker_name;
                        const s = seriesFor(f);
                        return (
                          <div key={f.biomarker_name} style={{ border: `1px solid ${T.rowBorder}`, borderRadius: 12, overflow: 'hidden' }}>
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() => setOpenMarker(isOpen ? null : f.biomarker_name)}
                              className="mc-press mc-row"
                              style={{
                                display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left',
                                cursor: 'pointer', fontFamily: 'inherit', color: T.text, background: 'transparent',
                                border: 0, padding: '12px 14px',
                              }}
                            >
                              <span aria-hidden style={{ color: T.dim, display: 'inline-flex', transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform 180ms ease-out' }}>
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M9 6l6 6-6 6" /></svg>
                              </span>
                              <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700 }}>{f.display_name}</span>
                              <span style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.02em', color: STATUS[f.status], fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                                {Number(f.value.toFixed(2))}
                                <span style={{ fontSize: 11, color: T.dim, fontWeight: 500, marginLeft: 3 }}>{f.unit}</span>
                              </span>
                              <Pill size={11} color={STATUS[f.status]}>{f.status}</Pill>
                              <span className="mc-hide-md" style={{ width: 78, textAlign: 'right', fontSize: 11.5, color: f.source === 'lab_panel' ? T.blue : T.dim }}>
                                {f.source === 'lab_panel' ? 'lab' : 'meter'}{f.as_of ? ` · ${fmtDay(f.as_of)}` : ''}
                              </span>
                            </button>
                            {f.status !== 'optimal' && (() => {
                              const d = decisions.data?.[f.display_name];
                              return (
                                <div style={{ padding: '0 14px 12px 41px' }}>
                                  {d ? <YouThenMeo choice={d.choice} follow={d.did.slice(1)} /> : (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                      <Dot size={8} />
                                      <span style={{ fontSize: 12, color: T.dim, marginRight: 4 }}>Your call</span>
                                      {['Discuss at session', 'Ask for retest', 'Acknowledge'].map((c, i) => (
                                        <button key={c} type="button" className="mc-press" disabled={deciding === f.display_name} onClick={() => decide(f, c)}
                                          style={{ borderRadius: 999, padding: '7px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: i === 0 ? T.lime : 'transparent', color: i === 0 ? T.ink : T.text, border: `1px solid ${i === 0 ? T.lime : T.lineHi}` }}>
                                          {c}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                            {isOpen && (
                              <div style={{ padding: '2px 16px 16px', borderTop: `1px solid ${T.rowBorder}` }}>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 24px', margin: '12px 0 4px' }}>
                                  <div><div style={metaK}>Optimal</div><div style={metaV}>{range(f)}</div></div>
                                  <div><div style={metaK}>Latest</div><div style={{ ...metaV, color: STATUS[f.status] }}>{Number(f.value.toFixed(2))} {f.unit}</div></div>
                                  <div><div style={metaK}>Change</div><div style={metaV}>{change(f)}</div></div>
                                </div>
                                {record.loading && !record.data ? (
                                  <div style={{ fontSize: 12.5, color: T.dim, marginTop: 8 }}>Loading the trend…</div>
                                ) : s && s.points.length > 1 ? (
                                  <MarkerTrend s={s} />
                                ) : s && s.points.length === 1 ? (
                                  <div style={{ fontSize: 12.5, color: T.dim, marginTop: 8 }}>One reading on file ({fmtDay(s.points[0].date)}), no trend to draw yet.</div>
                                ) : (
                                  <div style={{ fontSize: 12.5, color: T.dim, marginTop: 8 }}>No stored readings to chart for this marker.</div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div style={{ fontSize: 11.5, color: T.dim, marginTop: 12 }}>
                      Computed in code against optimal ranges: model-free, and not the lab&apos;s reference range.
                    </div>
                  </>
                )}
              </Card>
            </State>

            <Card>
              <Label style={{ marginBottom: 6 }}>What MeO saw between sessions</Label>
              <div style={{ fontSize: 13.5, color: T.muted, lineHeight: 1.6 }}>
                {lines.length === 0
                  ? 'No plan lines to check yet. '
                  : (
                    <>
                      {spoken.map((l) => `${l.body}: ${l.progress?.summary ?? 'not checked'}.`).join(' ')}
                      {spoken.length > 0 && silent.length > 0 ? ' ' : ''}
                      {silent.length > 0 &&
                        (spoken.length === 0
                          ? `Nothing recorded against ${silent.length === 1 ? 'the plan line' : `any of the ${silent.length} plan lines`} in the last 14 days. `
                          : `Nothing recorded against the other ${silent.length} plan line${silent.length === 1 ? '' : 's'} in the last 14 days. `)}
                    </>
                  )}
                {(between.data?.commitments?.length ?? 0) > 0 &&
                  `They made ${between.data!.commitments.length} commitment${between.data!.commitments.length === 1 ? '' : 's'} of their own with the coach. `}
                MeO gave no medical advice.
              </div>
            </Card>
          </>
        }
        right={
          <>
            <Card>
              <Label color={T.lime} style={{ marginBottom: 4 }}>Biological Age Score · {scored.length} readings</Label>
              {scored.length >= 2 ? (
                <>
                  <Spark values={scored.map((r) => r.bas as number)} color={T.orange} />
                  <div style={{ fontSize: 12.5, color: T.muted }}>
                    {Number((scored[0].bas as number).toFixed(1))} on {fmtDay(scored[0].date)} to{' '}
                    {Number((scored[scored.length - 1].bas as number).toFixed(1))} on {fmtDay(scored[scored.length - 1].date)}.
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 13, color: T.muted, marginTop: 4 }}>Two scored readings are needed to draw a line.</div>
              )}
            </Card>
            <Card>
              <Label style={{ marginBottom: 6 }}>What reaches you, and when</Label>
              <div style={{ fontSize: 13, color: T.muted, lineHeight: 1.6 }}>
                A safety risk in conversation emails you straight away. A plan line well short over
                two weeks moves them up your panel and waits for your next look. Nothing else interrupts you.
              </div>
            </Card>
          </>
        }
      />
    </Screen>
  );
}
