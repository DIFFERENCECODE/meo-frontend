'use client';

/**
 * The guided test's hands demo, ported from the patient v2 handoff
 * (handsScene / meterG in "MeO Patient.dc.html"). It draws the SEJOY lipid
 * meter and line-art hands procedurally in five 4.2 s clips: insert the
 * cartridge, prick, second drop, touch the cartridge, wait three minutes.
 * `scene(clip, u)` is pure: u is progress through the clip, 0 to 1.
 */

import React from 'react';

const E = React.createElement;
const ez = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const sg = (u: number, a: number, b: number) => ez((u - a) / (b - a));

const LIME = '#a6d65a';
const HL = '#eef4f0', HF = '#2a4a43', RED = '#d6303a';
const MBLUE = '#2c63b5', MWHITE = '#e9eef0', MSCR = '#0b1412';
const HST = { fill: HF, stroke: HL, strokeWidth: 2.6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
const HLN = { fill: 'none', stroke: HL, strokeLinecap: 'round' as const };

export const CLIP_MS = 4200;
export const CLIPS: [string, string][] = [
  ['Insert the cartridge', 'Slide a new test cartridge into the bottom of the meter until it clicks. The screen wakes up.'],
  ['Prick the side', 'Press the lancing pen against the side of a clean, dry fingertip and click.'],
  ['Use the second drop', 'Wipe away the first drop, then gently squeeze from the base of the finger until a round drop forms.'],
  ['Touch it to the cartridge', 'Touch the drop to the tip of the cartridge. The meter draws the blood in by itself, so there’s no need to smear it.'],
  ['Wait 3 minutes', 'Leave the meter flat. After about 180 seconds it shows TC, HDL, TG and LDL.'],
];
/** One still frame per clip, for reduced motion. */
export const KEYFRAME = [0.6, 0.5, 0.85, 0.62, 0.9];

type Node = React.ReactElement | null;

function pinch(ax: number, h: number) {
  return E('g', null,
    E('path', { ...HST, d: `M${ax} ${-h} C${ax - 12} ${-h - 28} ${ax + 12} ${-h - 52} ${ax + 56} ${-h - 56} L${ax + 420} ${-h - 76} L${ax + 420} ${-h} Z` }),
    E('path', { ...HLN, strokeWidth: 2, d: `M${ax + 8} ${-h - 32} C${ax + 16} ${-h - 46} ${ax + 30} ${-h - 51} ${ax + 46} ${-h - 52}` }),
    E('path', { ...HST, d: `M${ax + 10} ${h} C${ax - 2} ${h + 24} ${ax + 20} ${h + 46} ${ax + 60} ${h + 48} L${ax + 420} ${h + 62} L${ax + 420} ${h} Z` }));
}

function leftHand(dx: number) {
  return E('g', { transform: `translate(${dx} 0)` },
    E('path', { ...HST, d: 'M-20 250 C60 246 140 250 182 262 C216 272 212 312 176 314 C120 318 50 312 -20 314 Z' }),
    E('path', { ...HLN, strokeWidth: 1.6, opacity: 0.55, d: 'M100 262 C97 276 97 290 100 300' }),
    E('path', { ...HST, d: 'M-20 150 C80 144 200 146 262 154 C312 160 322 228 270 234 C200 240 80 238 -20 234 Z' }),
    E('path', { ...HLN, strokeWidth: 2, d: 'M226 156 C252 154 276 162 288 176' }),
    E('path', { ...HLN, strokeWidth: 1.6, opacity: 0.55, d: 'M140 160 C136 176 136 194 140 206 M152 164 C149 178 149 192 152 202' }));
}

function drop(cx: number, cy: number, r: number): Node {
  if (r < 0.4) return null;
  return E('g', null, E('circle', { cx, cy, r, fill: RED }), E('circle', { cx: cx - r * 0.35, cy: cy - r * 0.35, r: r * 0.28, fill: '#fff', opacity: 0.7 }));
}

function tool(x: number, y: number, a: number, kids: Node[]) {
  return E('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a})` }, ...kids);
}

const wipe = (): Node[] => [E('rect', { x: 0, y: -36, width: 76, height: 72, rx: 6, fill: '#dfe8e3', stroke: HL, strokeWidth: 2, transform: 'rotate(6)' }), pinch(50, 4)];
const lancet = (): Node[] => [
  E('rect', { x: 0, y: -8, width: 16, height: 16, rx: 4, fill: MWHITE, stroke: '#9fb2ab', strokeWidth: 1.6 }),
  E('rect', { x: 12, y: -15, width: 150, height: 30, rx: 12, fill: '#dfe5e6', stroke: HL, strokeWidth: 2 }),
  E('rect', { x: 118, y: -19, width: 16, height: 38, rx: 4, fill: '#c9d2d4', stroke: HL, strokeWidth: 1.6 }),
  pinch(78, 15),
];

interface MeterOpts { off?: number; hand?: boolean; mode?: 'off' | 'ready' | 'apply' | 'count' | 'result'; blink?: boolean; spot?: boolean; fill?: number; count?: number }

function meterG(X: number, S: number, o: MeterOpts) {
  const k: Node[] = [];
  const off = o.off || 0;
  k.push(E('rect', { x: -96 - off, y: -9, width: 126, height: 18, rx: 3, fill: '#141a19', stroke: '#6f807b', strokeWidth: 1.4 }));
  k.push(E('path', { fill: 'none', stroke: '#cfd8d5', strokeWidth: 1.6, strokeLinecap: 'round', d: `M${-52 - off} -4l5 4-5 4M${-42 - off} -4l5 4-5 4` }));
  k.push(E('circle', { cx: -84 - off, cy: 0, r: 4.5, fill: o.spot ? RED : '#3a4442' }));
  if ((o.fill || 0) > 0) k.push(E('rect', { x: -84 - off, y: -1.5, width: (o.fill || 0) * 56, height: 3, rx: 1.5, fill: RED }));
  if (o.hand) k.push(tool(-70 - off, 0, 180, [pinch(0, 7)]));
  k.push(E('rect', { x: -6, y: -100, width: 262, height: 200, rx: 88, fill: MBLUE, stroke: HL, strokeWidth: 2.4 }));
  k.push(E('rect', { x: 98, y: -92, width: 150, height: 184, rx: 76, fill: MWHITE }));
  k.push(E('rect', { x: -8, y: -16, width: 36, height: 32, rx: 6, fill: '#173c70' }));
  k.push(E('circle', { cx: 72, cy: 0, r: 15, fill: MWHITE, stroke: '#173c70', strokeWidth: 1.5 }));
  k.push(E('path', { fill: 'none', stroke: MBLUE, strokeWidth: 2, strokeLinecap: 'round', d: 'M72 -7v6M66 -4a8 8 0 1 0 12 0' }));
  k.push(E('rect', { x: 118, y: -66, width: 114, height: 132, rx: 10, fill: MSCR }));
  const T = (x: number, y: number, t: string, sz: number, anchor = 'start', c = '#f3f6f4') =>
    E('text', { x, y, textAnchor: anchor, fill: c, fontSize: sz, fontWeight: 600, fontFamily: 'Instrument Sans, sans-serif', style: { fontVariantNumeric: 'tabular-nums' } }, t);
  const m = o.mode;
  if (m === 'ready') { k.push(T(175, -6, 'INSERTED', 13, 'middle', LIME)); k.push(T(175, 16, 'add blood', 12, 'middle', '#9fb2ab')); }
  if (m === 'apply') {
    k.push(E('path', { fill: o.blink ? RED : 'none', stroke: RED, strokeWidth: 2, d: 'M175 -26c0 0-12 14-12 22a12 12 0 0 0 24 0c0-8-12-22-12-22z' }));
    k.push(T(175, 32, 'APPLY', 13, 'middle'));
  }
  if (m === 'count') { k.push(T(175, 10, String(o.count), 38, 'middle')); k.push(T(175, 34, 'seconds', 12, 'middle', '#9fb2ab')); }
  if (m === 'result') {
    // Labels only: the demo must not show numbers a patient could copy as theirs.
    ['TC', 'HDL', 'TG', 'LDL'].forEach((r, i) => {
      k.push(T(128, -38 + i * 28, r, 12, 'start', '#9fb2ab'));
      k.push(T(224, -36 + i * 28, '–.––', 20, 'end'));
    });
    k.push(T(224, 60, 'mmol/L', 9, 'end', '#9fb2ab'));
  }
  return E('g', { transform: `translate(${X.toFixed(1)} 190) scale(${S.toFixed(3)})` }, ...k);
}

function scene(c: number, u: number): Node[] {
  const k: Node[] = [];
  const P = [304, 194];
  if (c === 0) {
    const off = 210 * (1 - sg(u, 0.08, 0.5));
    const hx = -260 * sg(u, 0.68, 0.95);
    k.push(meterG(400, 0.8, { off, hand: u < 0.95, mode: u > 0.52 ? 'ready' : 'off' }));
    if (u > 0.5 && u < 0.66) {
      const fl = 1 - sg(u, 0.5, 0.66);
      k.push(E('path', { fill: 'none', stroke: LIME, strokeWidth: 2.4, strokeLinecap: 'round', opacity: fl, d: 'M392 160l-4-14M410 160l6-12M392 220l-4 14M410 220l6 12' }));
    }
    if (hx < 0) {
      k[0] = meterG(400, 0.8, { off: 0, hand: false, mode: 'ready' });
      k.push(E('g', { transform: `translate(${hx.toFixed(1)} 0)` }, tool(400 - 56, 190, 180, [pinch(0, 7)])));
    }
  }
  if (c === 1) {
    k.push(leftHand(0));
    k.push(drop(P[0] + 4, P[1], 5 * sg(u, 0.62, 0.85)));
    const x = 700 - 392 * sg(u, 0, 0.42) - 8 * sg(u, 0.44, 0.5) + 8 * sg(u, 0.54, 0.6) + 392 * sg(u, 0.62, 0.85);
    k.push(tool(x, 194, 0, lancet()));
    const fl = u > 0.48 && u < 0.62 ? 1 - sg(u, 0.5, 0.62) : 0;
    if (fl > 0) k.push(E('path', { fill: 'none', stroke: LIME, strokeWidth: 2.4, strokeLinecap: 'round', opacity: fl, d: 'M300 168l-6 -14M318 170l8 -12M300 222l-6 14M318 220l8 12' }));
  }
  if (c === 2) {
    k.push(leftHand(0));
    k.push(drop(P[0] + 4, P[1], u < 0.3 ? 5 : 0));
    k.push(drop(P[0] + 9, P[1], 11 * sg(u, 0.58, 0.88)));
    const sq = u > 0.5 && u < 0.92 ? Math.sin(((u - 0.5) / 0.42) * Math.PI) : 0;
    if (sq > 0) k.push(E('path', { fill: 'none', stroke: LIME, strokeWidth: 2.4, strokeLinecap: 'round', opacity: sq, d: 'M70 128l14 12-14 12M98 128l14 12-14 12M70 256l14-12-14-12' }));
    const x = 700 - 404 * sg(u, 0, 0.18) + 404 * sg(u, 0.4, 0.55);
    const y = 144 + 100 * sg(u, 0.18, 0.4);
    k.push(tool(x, y, 0, wipe()));
  }
  if (c === 3) {
    const mx = 760 - 360 * sg(u, 0, 0.3);
    const dx = 8 * sg(u, 0.32, 0.45) - 90 * sg(u, 0.8, 1);
    const f = sg(u, 0.45, 0.72);
    k.push(meterG(mx, 0.8, { off: 0, mode: 'apply', blink: Math.floor(u * 8) % 2 === 0, spot: f > 0.05, fill: f }));
    k.push(leftHand(dx));
    k.push(drop(P[0] + 9 + dx, P[1] - 4, 11 * (1 - f)));
  }
  if (c === 4) {
    const t = sg(u, 0, 0.25);
    const cu = sg(u, 0.25, 0.78);
    k.push(meterG(400 - 200 * t, 0.8 + 0.3 * t, { off: 0, spot: true, fill: 1, mode: u < 0.25 ? 'apply' : u < 0.8 ? 'count' : 'result', count: Math.round(180 * (1 - cu)) }));
  }
  return k;
}

export function MeterScene({ clip, u, label }: { clip: number; u: number; label: string }) {
  return (
    <svg viewBox="0 0 640 360" width="100%" height="100%" role="img" aria-label={label} style={{ display: 'block' }}>
      {scene(clip, u).filter(Boolean).map((n, i) => React.cloneElement(n as React.ReactElement, { key: i }))}
    </svg>
  );
}
