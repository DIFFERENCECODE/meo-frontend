'use client';

/**
 * Patient app v2 kit (design_handoff_meo_patient_v2). Tokens, the three
 * who-glyphs (dot = you or your devices, ring = your practitioner, diamond =
 * MeO did this), the range bar, the plan day grid and the data hooks every
 * v2 screen shares. Copy rules from the handoff hold everywhere: a gap reads
 * "nothing recorded", never zero or "missed"; side by side is never a cause.
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getValidIdToken } from '@/app/lib/auth';

export const C = {
  lime: '#a6d65a', onLime: '#15291c', limeTint: '#2b4c3b', orange: '#f28c3b', teal: '#5ecfb5', device: '#63bccb', clinic: '#e3b64a',
  ink: '#eef4f0', mut: '#b3c4bd', body: '#c3d2cc', faint: '#8ea59d', quote: '#d7e2dd',
  rule: '#335049', ctl: '#46675f', track: '#3d5e57', input: '#1d3632', dock: '#25463f', page: '#1f3b36', bandFill: '#2e5a42', win: '#29514f',
};

/** Optimal ranges from app/services/biomarkers.py; review ranges from app/services/plausibility.py. */
export const MARKERS = [
  { key: 'Triglyceride', name: 'Triglycerides', short: 'TRIGLYC.', band: [0, 1.0] as [number, number], target: 'under 1.0', axis: [0, 3], plaus: [0.2, 10] },
  { key: 'HDL', name: 'HDL cholesterol', short: 'HDL', band: [1.6, 3.5] as [number, number], target: 'over 1.6', axis: [0, 3], plaus: [0.4, 3.5] },
  { key: 'LDL', name: 'LDL cholesterol', short: 'LDL', band: [1.5, 3.0] as [number, number], target: '1.5 to 3.0', axis: [0, 5], plaus: [0.3, 10] },
  { key: 'Cholesterol', name: 'Total cholesterol', short: 'TC', band: [3.5, 5.0] as [number, number], target: '3.5 to 5.0', axis: [0, 8], plaus: [1.5, 15] },
  { key: 'Glucose', name: 'Fasting glucose', short: 'GLUCOSE', band: [3.9, 5.0] as [number, number], target: '3.9 to 5.0', axis: [3, 8], plaus: [2.5, 25] },
];
export type Marker = (typeof MARKERS)[number];

export interface Reading {
  series: string; date: string | null; fasted: boolean; values: Record<string, number>;
  bas: number | null; has_score: boolean; is_panel: boolean; kind?: string;
  captured_by?: string | null; held_back?: Record<string, string>; beyond_range?: Record<string, 'lo' | 'hi'>; no_score_reason?: string | null;
}
export interface RecordData { readings: Reading[]; panel_count: number; latest: Reading | null }
export interface NutritionDay { date: string; dinner: string | null; meals: number }
export interface ActivityDay { date: string; steps: number | null; sleep_hours: number | null }
export interface Lifestyle {
  nutrition: { status: string; daily?: NutritionDay[] };
  activity: { status: string; daily?: ActivityDay[]; step_target?: number | null };
}
export interface Progress { status: string; summary: string; marks?: Record<string, 'met' | 'short'>; marks_from?: string; qualifying_days?: number; expected?: number | null }
export interface Note { id: number; kind: string; body: string; target: string | null; source: string | null; practitioner_name: string | null; created_at: string; progress?: Progress | null }

// ─── data ───────────────────────────────────────────────────────────────────

export function useJSON<T>(url: string | null): { data: T | null; loading: boolean; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!url);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    (async () => {
      setLoading(true);
      try {
        const token = await getValidIdToken();
        if (!token) return;
        const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
        if (r.ok && live) setData(await r.json());
      } catch { /* each screen says what it couldn't read */ } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [url, n]);
  return { data, loading, reload: useCallback(() => setN((x) => x + 1), []) };
}

export const useRecord = () => useJSON<RecordData>('/api/readings');
export const useLifestyleV2 = (days = 182) => useJSON<Lifestyle>(`/api/me/lifestyle?days=${days}`);
export const useNotes = () => useJSON<Note[]>('/api/me/practitioner-notes');
export const usePractitioner = () => useJSON<{ practitioner: { id: string; name: string | null } | null }>('/api/me/practitioner');
export const useProfile = () => useJSON<{ name?: string | null; email?: string }>('/api/profile');

/** "Dr Arup Sen" → "Dr Sen"; no practitioner → "your practitioner". */
export function drName(name?: string | null): string {
  if (!name) return 'your practitioner';
  const parts = name.trim().split(/\s+/);
  return /^(dr|prof)\.?$/i.test(parts[0]) && parts.length > 2 ? `${parts[0]} ${parts[parts.length - 1]}` : name;
}

// ─── formatting ─────────────────────────────────────────────────────────────

export function day(iso?: string | null, withWeekday = false): string {
  if (!iso) return '';
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString('en-GB', withWeekday ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });
}
export const fmt = (v: number, dp = 2) => String(Number(v.toFixed(dp)));
export const inBand = (m: Marker, v: number) => v >= m.band[0] && v <= m.band[1];
export const panels = (r?: RecordData | null) => (r?.readings ?? []).filter((x) => x.is_panel && x.date);

/** Earlier values of one marker, oldest first, skipping held-back ones. */
export function history(rec: RecordData | null | undefined, key: string) {
  return panels(rec).filter((r) => r.values[key] != null).map((r) => ({ date: r.date as string, v: r.values[key], held: !!r.held_back?.[key] })).reverse();
}

// ─── primitives ─────────────────────────────────────────────────────────────

export function Glyph({ kind, size }: { kind: 'you' | 'dr' | 'meo' | 'todo'; size?: number }) {
  if (kind === 'meo') { const s = size ?? 8; return <span aria-hidden style={{ flex: 'none', width: s, height: s, transform: 'rotate(45deg)', background: C.teal, display: 'inline-block', borderRadius: 1 }} />; }
  if (kind === 'dr') { const s = size ?? 10; return <span aria-hidden style={{ flex: 'none', width: s, height: s, borderRadius: '50%', boxSizing: 'border-box', border: `2px solid ${C.lime}`, display: 'inline-block' }} />; }
  const s = size ?? (kind === 'todo' ? 9 : 10);
  return <span aria-hidden style={{ flex: 'none', width: s, height: s, borderRadius: '50%', background: kind === 'todo' ? C.lime : '#dfe8e3', display: 'inline-block' }} />;
}

export function Label({ children, color = C.mut, style }: { children: React.ReactNode; color?: string; style?: React.CSSProperties }) {
  return <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color, ...style }}>{children}</div>;
}

export function Btn({ children, onClick, href, primary, small, disabled, style }: {
  children: React.ReactNode; onClick?: () => void; href?: string; primary?: boolean; small?: boolean; disabled?: boolean; style?: React.CSSProperties;
}) {
  const s: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap', minHeight: small ? 40 : 44, padding: small ? '0 16px' : '0 20px',
    borderRadius: 999, fontSize: small ? 14 : 15, fontWeight: 600, cursor: disabled ? 'default' : 'pointer', textDecoration: 'none', fontFamily: 'inherit',
    background: primary ? (disabled ? C.rule : C.lime) : 'transparent', color: primary ? (disabled ? C.faint : C.onLime) : C.lime,
    border: primary ? 'none' : `1px solid ${C.lime}`, opacity: disabled && !primary ? 0.5 : 1, ...style,
  };
  if (href) return <a href={href} className="v2-press" style={s}>{children}</a>;
  return <button type="button" className="v2-press" onClick={onClick} disabled={disabled} style={s}>{children}</button>;
}

/** A row in the list pattern: hairline above, no card. */
export function Row({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ borderTop: `1px solid ${C.rule}`, padding: '14px 0', ...style }}>{children}</div>;
}

export function V2Styles() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&display=swap');
      .v2-root { flex: 1; min-width: 0; overflow-y: auto; background: linear-gradient(165deg,#1d3732,#22433d 55%,#1e3934); color: ${C.ink};
        font-family: "Instrument Sans", system-ui, sans-serif; font-variant-numeric: tabular-nums; }
      .v2-root h1, .v2-root h2, .v2-root h3 { font-family: inherit; color: ${C.ink}; }
      .v2-wrap { max-width: 1160px; margin: 0 auto; box-sizing: border-box; padding: 40px 40px 32px; display: flex; flex-direction: column; gap: 44px; }
      .v2-root h1 { font-size: 36px; font-weight: 600; letter-spacing: -0.015em; margin: 0; line-height: 1.15; }
      .v2-press { transition: transform .18s cubic-bezier(.3,1.4,.5,1); }
      .v2-press:active { transform: scale(0.96); }
      .v2-root a { color: ${C.lime}; }
      .v2-link { color: ${C.lime}; font-size: 15px; font-weight: 600; text-decoration: none; background: none; border: none; padding: 0; cursor: pointer; font-family: inherit; }
      .v2-enter { animation: v2-in 420ms cubic-bezier(0.22, 1, 0.36, 1) both; }
      @keyframes v2-in { from { opacity: .4; transform: translateY(14px); } to { opacity: 1; transform: none; } }
      .v2-2col { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 48px; align-items: start; }
      .v2-reading { display: grid; grid-template-columns: 220px 120px minmax(0,1fr) minmax(0,300px); gap: 24px; align-items: center; }
      .v2-chartrow { display: grid; grid-template-columns: 280px minmax(0,1fr); column-gap: 32px; row-gap: 14px; }
      .v2-root input:focus, .v2-root textarea:focus { border-color: ${C.lime} !important; outline: none; }
      @media (max-width: 1024px) { .v2-reading { grid-template-columns: minmax(0,1fr) auto; } .v2-reading > .v2-bar, .v2-reading > .v2-status { grid-column: 1 / -1; } }
      @media (max-width: 900px) { .v2-2col, .v2-chartrow { grid-template-columns: minmax(0,1fr); } }
      @media (max-width: 760px) { .v2-wrap { padding: 22px 16px 24px; gap: 32px; } .v2-root h1 { font-size: 30px; } }
      @media (prefers-reduced-motion: reduce) { .v2-press, .v2-press:active { transition: none; transform: none; } .v2-enter { animation: none; } }
    `}</style>
  );
}

export function Page({ title, sub, right, children }: { title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="v2-root">
      <V2Styles />
      <div className="v2-wrap v2-enter">
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 720 }}>
            <h1>{title}</h1>
            {sub && <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, color: C.body, textWrap: 'pretty' }}>{sub}</p>}
          </div>
          {right}
        </header>
        {children}
      </div>
    </div>
  );
}

/** Width of an element, kept current: charts draw to real pixels. */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Track, optimal band, earlier readings as small dots, the latest as a large one. */
export function RangeBar({ m, value, earlier }: { m: Marker; value: number | null; earlier: number[] }) {
  const [lo, hi] = m.axis;
  const pct = (v: number) => `${((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 100}%`;
  const bl = pct(m.band[0]);
  const bw = `calc(${pct(Math.min(hi, m.band[1]))} - ${bl})`;
  return (
    <div style={{ position: 'relative', height: 18 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 8, height: 2, background: C.track }} />
      <div style={{ position: 'absolute', top: 4, height: 8, left: bl, width: bw, background: C.bandFill, border: `1px dashed ${C.lime}`, boxSizing: 'border-box' }} />
      {earlier.map((v, i) => <div key={i} style={{ position: 'absolute', top: 6, width: 6, height: 6, marginLeft: -3, borderRadius: 3, background: '#9fb2ab', left: pct(v) }} />)}
      {value != null && <div style={{ position: 'absolute', top: 1, width: 16, height: 16, marginLeft: -8, borderRadius: 8, boxSizing: 'border-box', border: `2px solid ${C.page}`, background: inBand(m, value) ? C.lime : C.orange, left: pct(value) }} />}
    </div>
  );
}

/** One square per day since the line was set: met, recorded but not quite, nothing recorded. */
export function DayGrid({ progress, compact }: { progress?: Progress | null; compact?: boolean }) {
  const marks = progress?.marks ?? {};
  const from = progress?.marks_from;
  if (!from) return <span style={{ fontSize: 13, color: C.faint }}>Not checked day by day</span>;
  const days: string[] = [];
  const end = new Date();
  for (let d = new Date(`${from}T12:00:00`); d <= end; d.setDate(d.getDate() + 1)) days.push(d.toISOString().slice(0, 10));
  return (
    <div role="img" aria-label={`${Object.values(marks).filter((x) => x === 'met').length} days met, ${Object.keys(marks).length} days recorded, of ${days.length}`}
      style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(days.length, compact ? 14 : 28)}, minmax(6px, 1fr))`, gap: 3, maxWidth: compact ? 280 : 560 }}>
      {days.slice(-(compact ? 14 : 28)).map((d) => {
        const m = marks[d];
        return <span key={d} title={`${day(d, true)} · ${m === 'met' ? 'done' : m === 'short' ? 'recorded, not quite' : 'nothing recorded'}`}
          style={{ aspectRatio: '1', borderRadius: 3, boxSizing: 'border-box', background: m === 'met' ? C.lime : m === 'short' ? C.orange : 'transparent', border: m ? 'none' : '1px solid #4f6f67' }} />;
      })}
    </div>
  );
}

export const STATUS_TEXT: Record<string, string> = {
  on_track: 'On track', partial: 'Partly', off_track: 'Well short', no_data: 'Nothing recorded yet', tracked: 'Counted',
  too_early: 'Too early to tell', not_measurable: 'Not checked automatically', not_shared: 'Not shared yet', unavailable: 'Couldn’t check',
};
