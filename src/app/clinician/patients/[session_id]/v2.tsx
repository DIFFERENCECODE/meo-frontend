'use client';

/**
 * Pieces of the v2 patient workspace (handoff 2026-11-26) shared by Review and
 * Between consultations: the practitioner's rules applied to a marker in plain
 * code, the range bar, the expanded trend, and week arithmetic.
 *
 * Every judgement here is a comparison against a stored optimal range or a
 * rule the practitioner set. No model is involved, and a value held back as
 * implausible is never judged, only held.
 */

import React from 'react';
import type { Pt, Series } from '../../BriefVisuals';
import type { Rule, RuleId } from '../../practitioner-context';
import { T } from '../../ui';
import { fmtDay } from './shared';

export type RuleState = 'sent' | 'held' | 'noted' | 'clear';
export interface Judged {
  key: string;            // decision key, the marker's display name
  name: string;
  unit: string;
  series: Series;
  latest: Pt | null;
  prev: Pt | null;
  rs: RuleState;
  ruleText: string;
  opts: string[];         // the practitioner's choices; empty = nothing to decide
  band: string;           // "optimal under 1.0"
  col: string;            // latest value colour
}

export const RULE_CHIP: Record<RuleState, [string, string, string]> = {
  sent: ['Sent to you', T.orange, T.warnSoft],
  held: ['Held for you', T.amber, T.holdSoft],
  noted: ['Noted', T.muted, T.cardHi],
  clear: ['Clear', T.lime, T.limeSoft],
};

export const num = (v: number) => String(Number(v.toFixed(Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2)));

export function outside(s: Series, v: number) {
  return (s.optimal_high != null && v > s.optimal_high) || (s.optimal_low != null && v < s.optimal_low);
}

export function bandText(s: Series) {
  if (s.optimal_low != null && s.optimal_high != null) return `optimal ${num(s.optimal_low)} to ${num(s.optimal_high)}`;
  if (s.optimal_high != null) return `optimal under ${num(s.optimal_high)}`;
  if (s.optimal_low != null) return `optimal over ${num(s.optimal_low)}`;
  return 'no optimal range';
}

/** One marker against the practitioner's rules, in code. */
export function judge(s: Series, rules?: Record<RuleId, Rule> | null): Judged {
  const pts = s.points;
  const latest = pts[pts.length - 1] ?? null;
  const believed = pts.filter((p) => !p.held_back);
  const prev = latest?.held_back ? believed[believed.length - 1] ?? null : believed[believed.length - 2] ?? null;
  const base = { key: s.display_name, name: s.display_name, unit: s.unit, series: s, latest, prev, band: bandText(s) };
  if (!latest) return { ...base, rs: 'clear', ruleText: 'No reading yet', opts: [], col: T.dim };

  if (latest.held_back && (rules?.held?.on ?? true)) {
    return { ...base, rs: 'held', ruleText: 'Outside what a home meter can plausibly read', opts: [`Confirm ${num(latest.value)}`, 'Discard, ask for retest'], col: T.amber };
  }
  const n = Math.max(1, rules?.out?.n ?? 2);
  const tail = believed.slice(-n);
  const out = outside(s, latest.value);
  if (out && (rules?.out?.on ?? true) && tail.length >= n && tail.every((p) => outside(s, p.value))) {
    return { ...base, rs: 'sent', ruleText: n === 1 ? 'Outside optimal' : `Outside optimal on ${n} readings in a row`, opts: ['Discuss at session', 'Ask for retest', 'Acknowledge'], col: T.orange };
  }
  if (out) return { ...base, rs: 'noted', ruleText: 'Outside optimal once', opts: [], col: T.orange };
  return { ...base, rs: 'clear', ruleText: 'Inside optimal', opts: [], col: T.lime };
}

/** The Biological Age Score has no optimal band here; the practitioner's
 *  rule judges its change between scored readings. */
export function judgeScore(scores: { date: string; value: number }[], rules?: Record<RuleId, Rule> | null): Judged | null {
  if (!scores.length) return null;
  const pts: Pt[] = scores.map((x) => ({ date: x.date, value: x.value }));
  const s: Series = { name: 'bas', display_name: 'Biological Age Score', unit: '', optimal_low: null, optimal_high: null, points: pts };
  const latest = pts[pts.length - 1];
  const prev = pts[pts.length - 2] ?? null;
  const base = { key: s.display_name, name: s.display_name, unit: '', series: s, latest, prev, band: 'judged on change' };
  const lim = rules?.rise?.n ?? 5;
  if (prev && (rules?.rise?.on ?? true) && latest.value - prev.value > lim) {
    return { ...base, rs: 'sent', ruleText: `Rise of more than ${lim} between readings`, opts: ['Discuss at session', 'Acknowledge'], col: T.orange };
  }
  return { ...base, rs: 'clear', ruleText: prev ? `Within ${lim} of the last score` : 'First score', opts: [], col: T.text };
}

export const ORDER: Record<RuleState, number> = { sent: 0, held: 1, noted: 2, clear: 3 };

/** A 2px track, the optimal band, earlier readings as small dots, the latest
 *  as a large one. Scaled to the band and the values together. */
export function RangeBar({ j, h = 26 }: { j: Judged; h?: number }) {
  const s = j.series;
  const vals = s.points.map((p) => p.value);
  const lo0 = Math.min(...vals, s.optimal_low ?? Infinity, s.optimal_high ?? Infinity);
  const hi0 = Math.max(...vals, s.optimal_low ?? -Infinity, s.optimal_high ?? -Infinity);
  const pad = (hi0 - lo0) * 0.12 || Math.abs(hi0) * 0.2 || 1;
  const lo = lo0 - pad, hi = hi0 + pad;
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const bl = s.optimal_low != null ? (s.optimal_low - lo) / (hi - lo) : 0;
  const br = s.optimal_high != null ? (s.optimal_high - lo) / (hi - lo) : 1;
  const hasBand = s.optimal_low != null || s.optimal_high != null;
  const big = h >= 24 ? 16 : 14;
  return (
    <div style={{ position: 'relative', height: h }} aria-hidden>
      <div style={{ position: 'absolute', left: 0, right: 0, top: h / 2 - 1, height: 2, background: T.lineHi, borderRadius: 2 }} />
      {hasBand && <div style={{ position: 'absolute', top: h / 2 - (h >= 24 ? 8 : 6), height: h >= 24 ? 16 : 12, borderRadius: 5, background: T.limeSoft, border: `1px solid ${T.lime}`, left: `${bl * 100}%`, width: `${(br - bl) * 100}%` }} />}
      {s.points.slice(0, -1).map((p, i) => (
        <span key={i} style={{ position: 'absolute', top: h / 2 - 4, width: 8, height: 8, marginLeft: -4, borderRadius: '50%', background: T.dim, left: x(p.value) }} />
      ))}
      {j.latest && <span style={{ position: 'absolute', top: h / 2 - big / 2, width: big, height: big, marginLeft: -big / 2, borderRadius: '50%', border: '3px solid var(--pp-bg, #1a332d)', background: j.col, left: x(j.latest.value) }} />}
    </div>
  );
}

/** The opened marker: every reading placed by date, the optimal band shaded,
 *  values written on the points. */
export function TrendChart({ j }: { j: Judged }) {
  const s = j.series;
  const pts = s.points;
  if (pts.length < 2) {
    return <div style={{ fontSize: 13, color: T.dim, margin: '18px 0 4px' }}>{pts.length ? `One reading on file (${fmtDay(pts[0].date)}), so no trend to draw yet.` : 'No stored readings to chart.'}</div>;
  }
  const vals = pts.map((p) => p.value);
  const lo0 = Math.min(...vals, s.optimal_low ?? Infinity, s.optimal_high ?? Infinity);
  const hi0 = Math.max(...vals, s.optimal_low ?? -Infinity, s.optimal_high ?? -Infinity);
  const pad = (hi0 - lo0) * 0.18 || 1;
  const lo = Math.max(0, lo0 - pad), hi = hi0 + pad;
  const y = (v: number) => (1 - (v - lo) / (hi - lo)) * 100;
  const t0 = new Date(pts[0].date).getTime(), t1 = new Date(pts[pts.length - 1].date).getTime();
  const x = (d: string) => (t1 === t0 ? 50 : ((new Date(d).getTime() - t0) / (t1 - t0)) * 100);
  const bandTop = s.optimal_high != null ? y(s.optimal_high) : 0;
  const bandBot = s.optimal_low != null ? y(s.optimal_low) : 100;
  const path = pts.filter((p) => !p.held_back).map((p, i) => `${i ? 'L' : 'M'}${x(p.date)} ${y(p.value)}`).join(' ');
  const hasBand = s.optimal_low != null || s.optimal_high != null;
  return (
    <>
      <div style={{ position: 'relative', height: 180, margin: '30px 24px 34px 48px' }}>
        {hasBand && <div style={{ position: 'absolute', left: 0, right: 0, top: `${bandTop}%`, height: `${bandBot - bandTop}%`, background: T.limeSoft, borderTop: `1px dashed ${T.lime}`, borderBottom: `1px dashed ${T.lime}` }} />}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, borderBottom: `1px solid ${T.lineHi}` }} />
        {[s.optimal_low, s.optimal_high].filter((v): v is number => v != null).map((v) => (
          <span key={v} style={{ position: 'absolute', left: -48, width: 38, textAlign: 'right', fontSize: 12, fontWeight: 700, color: T.lime, transform: 'translateY(-50%)', top: `${y(v)}%` }}>{num(v)}</span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }} aria-hidden>
          <path d={path} fill="none" strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ stroke: T.muted }} />
        </svg>
        {pts.map((p, i) => {
          const last = i === pts.length - 1;
          const bg = p.held_back ? T.amber : outside(s, p.value) ? T.orange : T.lime;
          const size = last ? 18 : 12;
          return (
            <React.Fragment key={p.date + i}>
              <span style={{ position: 'absolute', borderRadius: '50%', border: '3px solid var(--pp-bg)', left: `${x(p.date)}%`, top: `${y(p.value)}%`, width: size, height: size, margin: `${-size / 2}px 0 0 ${-size / 2}px`, background: bg }} />
              <span style={{ position: 'absolute', transform: 'translate(-50%,-170%)', fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap', left: `${x(p.date)}%`, top: `${y(p.value)}%`, color: bg }}>{num(p.value)}{p.held_back ? ' · held' : ''}</span>
              <span style={{ position: 'absolute', top: 'calc(100% + 10px)', transform: 'translateX(-50%)', fontSize: 12, color: T.dim, whiteSpace: 'nowrap', left: `${x(p.date)}%` }}>{fmtDay(p.date)}</span>
            </React.Fragment>
          );
        })}
      </div>
      <div style={{ fontSize: 12, color: T.dim }}>
        {pts.length} readings, {fmtDay(pts[0].date)} to {fmtDay(pts[pts.length - 1].date)}{hasBand ? ' · optimal range shaded' : ''}
      </div>
    </>
  );
}

// ─── Days and weeks ──────────────────────────────────────────────────────────

export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const atNoon = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00`);
export function daysBetween(a: string, b: string) {
  return Math.round((atNoon(b).getTime() - atNoon(a).getTime()) / 86400000);
}
export function dayRange(from: string, to: string): string[] {
  const out: string[] = [];
  const d = atNoon(from), end = atNoon(to);
  while (d <= end && out.length < 400) { out.push(iso(d)); d.setDate(d.getDate() + 1); }
  return out;
}
/** Monday of the week holding `s`. */
export function monday(s: string) {
  const d = atNoon(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
}
