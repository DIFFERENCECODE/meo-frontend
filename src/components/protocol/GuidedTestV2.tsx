'use client';

/**
 * Guided test, patient v2 (design_handoff_meo_patient_v2, screen 2).
 *
 * Five steps: fasted check, meter prep, sample with the animated meter demo
 * and a real 3-minute wait, numbers, then review and add. Values are checked
 * as they are typed against the same review ranges the backend uses
 * (app/services/plausibility.py), so what the screen says will be held is
 * what is held. A non-fasted reading is accepted and saved as not fasted.
 *
 * Body measurements are not in the design's flow, but the Biological Age
 * Score needs them on the same reading, so the review step carries them,
 * prefilled from the last reading and the onboarding profile.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getValidIdToken } from '@/app/lib/auth';
import { CLIPS, CLIP_MS, KEYFRAME, MeterScene } from './MeterDemo';

const C = {
  lime: '#a6d65a', onLime: '#15291c', orange: '#f28c3b', teal: '#5ecfb5', ink: '#eef4f0', mut: '#b3c4bd',
  body: '#c3d2cc', faint: '#8ea59d', rule: '#335049', ctl: '#46675f', input: '#1d3632', stage: '#1a312d', step: '#4f6f67',
};

/** Optimal ranges (app/services/biomarkers.py) and review ranges (app/services/plausibility.py). */
const MARKERS = [
  { k: 'tc', name: 'Total cholesterol (TC)', bang: 'Cholesterol', band: [3.5, 5.0], target: '3.5 to 5.0', plaus: [1.5, 15], required: false },
  { k: 'hdl', name: 'HDL cholesterol', bang: 'HDL', band: [1.6, 99], target: 'over 1.6', plaus: [0.4, 3.5], required: true },
  { k: 'tg', name: 'Triglycerides', bang: 'Triglyceride', band: [0, 1.0], target: 'under 1.0', plaus: [0.2, 10], required: true },
  { k: 'ldl', name: 'LDL cholesterol', bang: 'LDL', band: [1.5, 3.0], target: '1.5 to 3.0', plaus: [0.3, 10], required: true },
  { k: 'glu', name: 'Fasting glucose', bang: 'Glucose', band: [3.9, 5.0], target: '3.9 to 5.0', plaus: [2.5, 25], required: false },
] as const;
type MK = (typeof MARKERS)[number]['k'];
/** The meter shows "Lo" or "Hi" when a value is outside what its strip can measure. */
type Beyond = 'lo' | 'hi' | null;
const LIPIDS: MK[] = ['tc', 'hdl', 'tg', 'ldl'];

const BODY = [
  { k: 'weight', label: 'Weight', unit: 'kg', bang: 'Weight', range: [30, 300] },
  { k: 'waist', label: 'Waist', unit: 'cm', bang: 'Waist', range: [50, 180] },
  { k: 'height', label: 'Height', unit: 'cm', bang: 'Height', range: [120, 230] },
] as const;
type BK = (typeof BODY)[number]['k'];

const TITLES: [string, string][] = [
  ['Before you start', 'fasted or not'],
  ['Get the meter ready', '3 quick checks'],
  ['Take the sample', 'about 3 minutes'],
  ['Enter your numbers', 'from the meter screen'],
  ['Check and add', 'to your record'],
];
const CHECKS = ['Wash your hands in warm water and dry them', 'Have a new test cartridge and the lancing pen ready', 'Turn the meter on'];
const WAIT = 180;

const num = (s: string) => parseFloat((s || '').replace(',', '.'));
const btn = (primary: boolean, enabled = true): React.CSSProperties => ({
  whiteSpace: 'nowrap', minHeight: 48, padding: primary ? '0 24px' : '0 20px', borderRadius: 999, fontSize: 15, fontWeight: 600,
  cursor: enabled ? 'pointer' : 'default', fontFamily: 'inherit',
  background: primary ? (enabled ? C.lime : C.rule) : 'transparent', color: primary ? (enabled ? C.onLime : C.faint) : C.ink,
  border: primary ? 'none' : `1px solid ${C.ctl}`,
});

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return r;
}

/** The five-clip demo with chapter bars, a caption and play/pause. */
function Demo({ reduced }: { reduced: boolean }) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(!reduced);
  const raf = useRef(0);
  const last = useRef(0);

  useEffect(() => {
    if (!playing || reduced) return;
    last.current = performance.now();
    const step = (t: number) => {
      setAt((a) => {
        const n = a + (t - last.current);
        last.current = t;
        if (n >= CLIPS.length * CLIP_MS) { setPlaying(false); return CLIPS.length * CLIP_MS - 1; }
        return n;
      });
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, reduced]);

  const clip = Math.min(CLIPS.length - 1, Math.floor(at / CLIP_MS));
  const u = reduced ? KEYFRAME[clip] : (at - clip * CLIP_MS) / CLIP_MS;
  const ended = at >= CLIPS.length * CLIP_MS - 1;
  const label = reduced ? (clip < CLIPS.length - 1 ? 'Next step' : 'Start again')
    : playing ? 'Pause' : ended ? 'Watch again' : 'Play';
  const toggle = () => {
    if (reduced) { setAt(clip < CLIPS.length - 1 ? (clip + 1) * CLIP_MS : 0); return; }
    if (ended) { setAt(0); setPlaying(true); return; }
    setPlaying((p) => !p);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', borderRadius: 16, overflow: 'hidden', background: C.stage, border: '1px solid #2c4741' }}>
        <MeterScene clip={clip} u={u} label={CLIPS[clip][1]} />
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        {CLIPS.map((c, i) => {
          const fill = i < clip || (reduced && i === clip) ? 100 : i === clip ? u * 100 : 0;
          return (
            <button key={c[0]} aria-label={c[0]} onClick={() => { setAt(i * CLIP_MS); setPlaying(!reduced); }}
              style={{ flex: 1, border: 'none', background: 'transparent', padding: '10px 0', cursor: 'pointer' }}>
              <span style={{ display: 'block', position: 'relative', height: 4, borderRadius: 2, background: C.rule, overflow: 'hidden' }}>
                <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, background: C.lime, width: `${fill.toFixed(1)}%` }} />
              </span>
            </button>
          );
        })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.12em', color: C.lime }}>{clip + 1} OF 5 · {CLIPS[clip][0].toUpperCase()}</span>
          <span style={{ fontSize: 17, lineHeight: 1.45, fontWeight: 600, textWrap: 'pretty' }}>{CLIPS[clip][1]}</span>
        </div>
        <button className="gt-press" onClick={toggle} style={{ ...btn(false), minHeight: 44, padding: '0 18px', fontSize: 14 }}>{label}</button>
      </div>
      <span style={{ fontSize: 14, color: C.mut }}>Then leave the meter flat until it shows your numbers.</span>
    </div>
  );
}

interface Prior { values: Partial<Record<BK, string>>; sex: 'male' | 'female' | ''; birthYear: string }

export function GuidedTestV2() {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [gs, setGs] = useState(0);
  const [fast, setFast] = useState<'more' | 'less' | null>(null);
  const [checks, setChecks] = useState([false, false, false]);
  const [timer, setTimer] = useState(0);
  const [timing, setTiming] = useState(false);
  const [vals, setVals] = useState<Record<MK, string>>({ tc: '', tg: '', hdl: '', ldl: '', glu: '' });
  const [beyond, setBeyond] = useState<Record<MK, Beyond>>({ tc: null, tg: null, hdl: null, ldl: null, glu: null });
  const [body, setBody] = useState<Record<BK, string>>({ weight: '', waist: '', height: '' });
  const [sex, setSex] = useState<'male' | 'female' | ''>('');
  const [birthYear, setBirthYear] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  const [sentAt, setSentAt] = useState<Date | null>(null);

  // Prefill body measurements from the last reading and the onboarding profile.
  useEffect(() => {
    (async () => {
      const token = await getValidIdToken();
      if (!token) return;
      const h = { Authorization: `Bearer ${token}` };
      const prior: Prior = { values: {}, sex: '', birthYear: '' };
      try {
        const r = await fetch('/api/readings', { headers: h });
        if (r.ok) {
          const rec = await r.json();
          for (const reading of rec.readings ?? []) {
            const v = reading.values ?? {};
            for (const b of BODY) if (prior.values[b.k] === undefined && v[b.bang] != null && !(reading.held_back ?? {})[b.bang]) prior.values[b.k] = String(v[b.bang]);
            if (!prior.sex && v.Sex != null) prior.sex = v.Sex >= 0.5 ? 'male' : 'female';
            if (!prior.birthYear && v.Age != null && reading.date) prior.birthYear = String(new Date(reading.date).getFullYear() - Math.round(v.Age));
          }
        }
      } catch { /* prefill is a convenience; the fields stay editable */ }
      try {
        const r = await fetch('/api/profile', { headers: h });
        if (r.ok) {
          const p = await r.json();
          const dob: string | undefined = p?.onboarding?.dob;
          if (dob && /^\d{4}/.test(dob)) prior.birthYear = dob.slice(0, 4);
          const s = (p?.onboarding?.sex || '').toLowerCase();
          if (!prior.sex && (s === 'male' || s === 'female')) prior.sex = s;
        }
      } catch { /* as above */ }
      setBody((b) => ({ weight: b.weight || prior.values.weight || '', waist: b.waist || prior.values.waist || '', height: b.height || prior.values.height || '' }));
      setSex((s) => s || prior.sex);
      setBirthYear((y) => y || prior.birthYear);
    })();
  }, []);

  // The real three-minute wait, counted from when the drop goes on.
  useEffect(() => {
    if (!timing) return;
    const started = Date.now() - timer * 1000;
    const id = setInterval(() => {
      const t = Math.min(WAIT, Math.floor((Date.now() - started) / 1000));
      setTimer(t);
      if (t >= WAIT) { setTiming(false); clearInterval(id); }
    }, 250);
    return () => clearInterval(id);
  }, [timing]); // eslint-disable-line react-hooks/exhaustive-deps

  const fields = MARKERS.map((m) => {
    const raw = vals[m.k];
    const n = num(raw);
    const out = beyond[m.k];
    let note = '', color = C.mut, held = false, border = C.ctl;
    if (out) {
      note = out === 'lo'
        ? 'Your meter shows Lo: below the lowest value it can measure. Your record keeps it as Lo, never as a number.'
        : 'Your meter shows Hi: above the highest value it can measure. Your record keeps it as Hi, never as a number.';
      color = C.body;
    } else if (raw) {
      if (Number.isNaN(n)) { note = 'Numbers only, like 1.4'; color = C.orange; border = C.orange; }
      else if (n < m.plaus[0] || n > m.plaus[1]) {
        held = true; border = C.teal; color = '#d7e2dd';
        note = 'That’s outside what a home meter usually reads. MeO will hold it for Dr Sen to check, or you can retake it now.';
      } else {
        const ok = n >= m.band[0] && n <= m.band[1];
        note = ok ? 'In your optimal range' : `${n > m.band[1] ? 'Above' : 'Below'} your optimal range`;
        color = ok ? C.lime : C.orange;
      }
    }
    return { ...m, raw: out ? '' : raw, n, note, color, held, border, out };
  });
  const byK = (k: MK) => fields.find((f) => f.k === k)!;
  const filled = (f: (typeof fields)[number]) => !!f.out || (!!f.raw && !Number.isNaN(f.n));
  const lipidsOk = fields.filter((f) => f.required).every(filled)
    && fields.filter((f) => !f.required).every((f) => !f.raw || !Number.isNaN(f.n));
  const gluOk = !byK('glu').raw || !Number.isNaN(byK('glu').n);
  // A typing check, not a measurement: TC/HDL is just the two divided.
  const tcHdl = (() => { const t = byK('tc'), h = byK('hdl'); return t.raw && h.raw && !Number.isNaN(t.n) && !Number.isNaN(h.n) && h.n > 0 ? t.n / h.n : null; })();
  const bodyOk = BODY.every((b) => { const n = num(body[b.k]); return !Number.isNaN(n) && n >= b.range[0] && n <= b.range[1]; })
    && !!sex && /^(19|20)\d{2}$/.test(birthYear);

  const canNext = [fast != null, true, timer >= WAIT, lipidsOk && gluOk, bodyOk][gs];
  const nextLabel = status === 'sent' ? 'Back to My record'
    : [ 'Continue', 'Continue', timer >= WAIT ? 'Continue' : 'Waiting for the meter',
        lipidsOk && gluOk ? 'Continue' : 'Enter HDL, TG and LDL',
        status === 'saving' ? 'Adding…' : fast === 'less' ? 'Add as not fasted' : 'Add to my record'][gs];

  const save = useCallback(async () => {
    setStatus('saving');
    setError('');
    try {
      const token = await getValidIdToken();
      if (!token) throw new Error('Your session ended. Sign in again, your numbers are still on this screen.');
      const now = new Date();
      const iso = now.toISOString();
      const series = `${iso.slice(0, 10).replace(/-/g, '')}_guided_${iso.slice(11, 16).replace(':', '')}`;
      const state = fast === 'less' ? 'POSTPRANDIAL' : 'FASTING';
      const it = (name: string, unit: string, value: number, date = iso) =>
        ({ date, measurementSeries: series, name, unit, value, source: 'INCOMING', recordType: 'CLINICAL', subjectState: state, canontimeofglucose: iso });
      const age = now.getFullYear() - parseInt(birthYear, 10);
      const items = [
        ...fields.filter((f) => f.raw && !Number.isNaN(f.n)).map((f) => it(f.bang, 'mMol', f.n)),
        ...BODY.map((b) => it(b.bang, b.unit, num(body[b.k]))),
        it('Sex', sex === 'male' ? 'M' : 'F', sex === 'male' ? 1 : 0),
        it('Age', 'years', age),
        it('DOB', 'ISO', parseInt(birthYear, 10), `${birthYear}-01-01T00:00:00Z`),
      ];
      const res = await fetch('/api/personalize/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ items, capture_method: 'typed', beyond_range: Object.fromEntries(fields.filter((f) => f.out).map((f) => [f.bang, f.out])) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) throw new Error(json.error || json.detail || `The record refused it (${res.status}).`);
      setSentAt(now);
      setStatus('sent');
    } catch (e) {
      setError((e as Error).message || 'Couldn’t add it just now.');
      setStatus('error');
    }
  }, [fields, body, sex, birthYear, fast]);
  const toggleBeyond = (k: MK, v: Beyond) => setBeyond((b) => ({ ...b, [k]: b[k] === v ? null : v }));

  const next = () => {
    if (status === 'sent') { router.push('/'); return; }
    if (!canNext || status === 'saving') return;
    if (gs < 4) { setGs(gs + 1); return; }
    save();
  };

  const left = Math.max(0, WAIT - timer);
  const prog = status === 'sent' ? 5 : gs + (canNext ? 0.5 : 0);
  const held = fields.filter((f) => f.held);
  const dateLabel = (sentAt ?? new Date()).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const field: React.CSSProperties = {
    width: 110, height: 48, boxSizing: 'border-box', borderRadius: 12, background: C.input, color: C.ink, fontSize: 20,
    fontWeight: 600, textAlign: 'right', padding: '0 14px', outline: 'none', fontVariantNumeric: 'tabular-nums', fontFamily: 'inherit',
  };

  const steps = useMemo(() => TITLES.map((t, i) => {
    const done = i < gs || status === 'sent', cur = i === gs && status !== 'sent';
    return { i, done, cur, t };
  }), [gs, status]);

  return (
    <div className="gt-root" style={{ flex: 1, minWidth: 0, overflowY: 'auto', background: 'linear-gradient(165deg,#1d3732,#22433d 55%,#1e3934)', color: C.ink, fontFamily: '"Instrument Sans", system-ui, sans-serif' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&display=swap');
        .gt-press { transition: transform .18s cubic-bezier(.3,1.4,.5,1); }
        .gt-press:active { transform: scale(0.96); }
        .gt-wrap { max-width: 1160px; margin: 0 auto; box-sizing: border-box; padding: 40px 40px 32px; display: flex; flex-direction: column; gap: 32px; }
        .gt-grid { display: grid; grid-template-columns: 260px minmax(0,1fr); gap: 48px; align-items: start; }
        .gt-root h1 { font-size: 36px; }
        .gt-root input:focus { border-color: ${C.lime} !important; }
        .gt-enter { animation: gt-in 420ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        @keyframes gt-in { from { opacity: .4; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @media (max-width: 1024px) { .gt-grid { grid-template-columns: minmax(0,1fr); } .gt-rail { display: none !important; } }
        @media (max-width: 760px) { .gt-wrap { padding: 22px 16px 24px; } .gt-root h1 { font-size: 30px; } }
        @media (prefers-reduced-motion: reduce) { .gt-press, .gt-press:active { transition: none; transform: none; } .gt-enter { animation: none; } }
      `}</style>
      <div className="gt-wrap">
        <header style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h1 style={{ margin: 0, fontWeight: 600, letterSpacing: '-0.015em' }}>Guided test</h1>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, color: C.body, maxWidth: 640, textWrap: 'pretty' }}>
            A fasted lipid reading with your meter, one step at a time. It takes about 5 minutes.
          </p>
        </header>
        <div style={{ position: 'relative', height: 4, borderRadius: 2, background: C.rule, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 2, background: C.lime, width: `${(prog / 5) * 100}%`, transition: reduced ? 'none' : 'width 520ms cubic-bezier(0.22, 1, 0.36, 1)' }} />
        </div>

        <div className="gt-grid">
          <div className="gt-rail" style={{ display: 'flex', flexDirection: 'column' }}>
            {steps.map(({ i, done, cur, t }) => (
              <button key={i} onClick={() => { if (done && status !== 'sent') setGs(i); }}
                style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: '14px 0', border: 'none', borderTop: `1px solid ${C.rule}`, background: 'transparent', textAlign: 'left', color: C.ink, cursor: done ? 'pointer' : 'default', fontFamily: 'inherit' }}>
                <span style={{ flex: 'none', width: 28, height: 28, borderRadius: 14, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, background: done ? C.lime : 'transparent', color: done ? C.onLime : cur ? C.lime : C.faint, border: `1.5px solid ${done || cur ? C.lime : C.step}` }}>
                  {done ? '✓' : i + 1}
                </span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: done || cur ? C.ink : C.mut }}>{t[0]}</span>
                  <span style={{ fontSize: 13, color: C.faint }}>{t[1]}</span>
                </span>
              </button>
            ))}
          </div>

          <div key={status === 'sent' ? 'sent' : gs} className="gt-enter" style={{ display: 'flex', flexDirection: 'column', gap: 22, maxWidth: 640 }}>
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.14em', color: C.lime }}>
              {status === 'sent' ? 'DONE' : `STEP ${gs + 1} OF 5 · ${TITLES[gs][0].toUpperCase()}`}
            </div>

            {gs === 0 && status !== 'sent' && (
              <>
                <h2 style={{ margin: 0, fontSize: 26, fontWeight: 600 }}>When did you last eat or drink anything but water?</h2>
                <div role="radiogroup" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {([['more', '8 hours ago or more'], ['less', 'Less than 8 hours ago']] as const).map(([k, label]) => {
                    const on = fast === k;
                    return (
                      <button key={k} role="radio" aria-checked={on} className="gt-press" onClick={() => setFast(k)}
                        style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '0 18px', borderRadius: 14, textAlign: 'left', fontSize: 16, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', border: `1px solid ${on ? C.lime : C.ctl}`, background: on ? '#2b4c3b' : 'transparent', color: C.ink }}>
                        <span style={{ width: 18, height: 18, borderRadius: 9, boxSizing: 'border-box', border: `2px solid ${on ? C.lime : C.ctl}`, background: on ? C.lime : 'transparent' }} />
                        {label}
                      </button>
                    );
                  })}
                </div>
                {fast && (
                  <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: C.body, textWrap: 'pretty' }}>
                    {fast === 'more'
                      ? 'Good, that’s a fasted reading, which is what Dr Sen asked for. 8 to 12 hours is ideal.'
                      : 'Dr Sen asked for fasted readings. You can still take one now. It will be marked not fasted and kept apart from your fasted trend. Or come back tomorrow before breakfast.'}
                  </p>
                )}
              </>
            )}

            {gs === 1 && status !== 'sent' && (
              <>
                <h2 style={{ margin: 0, fontSize: 26, fontWeight: 600 }}>Get your meter ready</h2>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {CHECKS.map((c, i) => (
                    <button key={c} role="checkbox" aria-checked={checks[i]} onClick={() => setChecks((cs) => cs.map((x, j) => (j === i ? !x : x)))}
                      style={{ display: 'flex', gap: 14, alignItems: 'center', minHeight: 56, padding: 0, border: 'none', borderTop: `1px solid ${C.rule}`, background: 'transparent', textAlign: 'left', color: C.ink, fontSize: 16, cursor: 'pointer', fontFamily: 'inherit' }}>
                      <span style={{ flex: 'none', width: 22, height: 22, borderRadius: 6, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `2px solid ${checks[i] ? C.lime : C.ctl}`, background: checks[i] ? C.lime : 'transparent', color: C.onLime, fontSize: 14, fontWeight: 700 }}>
                        {checks[i] ? '✓' : ''}
                      </span>
                      {c}
                    </button>
                  ))}
                </div>
                <span style={{ fontSize: 14, color: C.mut }}>Tick each one as you go. Warm hands give a better drop.</span>
              </>
            )}

            {gs === 2 && status !== 'sent' && (
              <>
                <h2 style={{ margin: 0, fontSize: 26, fontWeight: 600 }}>Take the sample, then wait</h2>
                <Demo reduced={reduced} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap', padding: '8px 0' }}>
                  <span style={{ fontSize: 56, fontWeight: 600, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>
                    {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
                  </span>
                  <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ position: 'relative', height: 6, borderRadius: 3, background: C.rule, overflow: 'hidden' }}>
                      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, background: C.lime, width: `${(timer / WAIT) * 100}%`, transition: 'width 250ms linear' }} />
                    </div>
                    <span style={{ fontSize: 14, color: C.mut }}>
                      {timer >= WAIT ? 'Done. Your numbers should be on the meter screen now.' : timing ? 'Keep the meter flat and still' : 'Starts when you apply the drop'}
                    </span>
                  </div>
                </div>
                {!timing && timer < WAIT && (
                  <button className="gt-press" onClick={() => setTiming(true)} style={{ ...btn(false), alignSelf: 'flex-start', minHeight: 44, border: `1px solid ${C.lime}`, color: C.lime }}>
                    I’ve applied the drop · start the wait
                  </button>
                )}
                {timer < WAIT && (
                  <button onClick={() => { setTiming(false); setTimer(WAIT); }} style={{ alignSelf: 'flex-start', border: 'none', background: 'transparent', color: C.faint, fontSize: 13, cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>
                    My meter already shows the numbers
                  </button>
                )}
              </>
            )}

            {gs === 3 && status !== 'sent' && (
              <>
                <h2 style={{ margin: 0, fontSize: 26, fontWeight: 600 }}>Type in what your meter shows</h2>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {fields.map((f) => (
                    <div key={f.k} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '14px 0', borderTop: `1px solid ${C.rule}` }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                        <label htmlFor={`gt-${f.k}`} style={{ flex: 1, minWidth: 150, display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span style={{ fontSize: 16, fontWeight: 600 }}>{f.name}</span>
                          <span style={{ fontSize: 12, color: C.faint }}>
                            optimal {f.target}{f.k === 'glu' ? ' · from a glucose meter, if you have one' : ''}
                          </span>
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {LIPIDS.includes(f.k) && (['lo', 'hi'] as const).map((v) => (
                            <button key={v} type="button" className="gt-press" onClick={() => toggleBeyond(f.k, v)} aria-pressed={f.out === v}
                              title={v === 'lo' ? 'The meter shows Lo instead of a number' : 'The meter shows Hi instead of a number'}
                              style={{ minHeight: 40, padding: '0 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', border: `1px solid ${f.out === v ? C.lime : C.ctl}`, background: f.out === v ? '#2b4c3b' : 'transparent', color: C.ink }}>
                              {v === 'lo' ? 'Lo' : 'Hi'}
                            </button>
                          ))}
                          <input id={`gt-${f.k}`} value={f.out ? (f.out === 'lo' ? 'Lo' : 'Hi') : f.raw} disabled={!!f.out} inputMode="decimal" placeholder={f.required ? '0.0' : 'optional'} aria-label={f.name}
                            onChange={(e) => { const v = e.target.value; setVals((s) => ({ ...s, [f.k]: v })); }}
                            style={{ ...field, border: `1px solid ${f.border}`, fontSize: f.raw || f.out ? 20 : 15, opacity: f.out ? 0.75 : 1 }} />
                          <span style={{ width: 58, fontSize: 13, color: C.mut }}>mmol/L</span>
                        </div>
                      </div>
                      {f.note && (
                        <div style={{ display: 'flex', gap: 9, alignItems: 'flex-start' }}>
                          {f.held && <span style={{ flex: 'none', width: 7, height: 7, marginTop: 6, transform: 'rotate(45deg)', background: C.teal }} />}
                          <span style={{ fontSize: 14, lineHeight: 1.45, textWrap: 'pretty', color: f.color }}>{f.note}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <span style={{ fontSize: 14, lineHeight: 1.45, color: C.mut, textWrap: 'pretty' }}>
                  {tcHdl != null && <>TC/HDL works out at <b style={{ color: C.ink }}>{tcHdl.toFixed(2)}</b>. If your meter shows a very different TC/HDL, check the numbers you typed. </>}
                  If your meter shows Lo or Hi instead of a number, tap Lo or Hi next to that marker. Your lipid meter doesn’t measure glucose: without a fasting glucose this reading is saved, but it can’t give an Age Score.
                </span>
              </>
            )}

            {gs === 4 && status !== 'sent' && (
              <>
                <h2 style={{ margin: 0, fontSize: 26, fontWeight: 600 }}>Check, then add it to your record</h2>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {fields.filter((f) => f.raw || f.out).map((f) => (
                    <div key={f.k} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 12, alignItems: 'center', minHeight: 50, borderTop: `1px solid ${C.rule}` }}>
                      <span style={{ fontSize: 15 }}>{f.name}</span>
                      <span style={{ fontSize: 16, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: f.held ? C.teal : f.color }}>
                        {f.out ? (f.out === 'lo' ? 'Lo · below what the meter can read' : 'Hi · above what the meter can read') : f.held ? `${f.raw} · held for Dr Sen` : `${f.n} mmol/L`}
                      </span>
                    </div>
                  ))}
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 12, alignItems: 'center', minHeight: 50, borderTop: `1px solid ${C.rule}` }}>
                    <span style={{ fontSize: 15 }}>Fasted</span>
                    <span style={{ fontSize: 16, fontWeight: 600 }}>{fast === 'less' ? 'No, kept apart' : 'Yes'}</span>
                  </div>
                </div>

                <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.14em', color: C.mut, marginTop: 6 }}>YOUR BODY TODAY · FOR YOUR AGE SCORE</div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {BODY.map((b) => {
                    const n = num(body[b.k]);
                    const bad = body[b.k] !== '' && (Number.isNaN(n) || n < b.range[0] || n > b.range[1]);
                    return (
                      <div key={b.k} style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: '10px 0', borderTop: `1px solid ${C.rule}` }}>
                        <label htmlFor={`gt-${b.k}`} style={{ flex: 1, minWidth: 150, fontSize: 15, fontWeight: 600 }}>{b.label}</label>
                        <input id={`gt-${b.k}`} value={body[b.k]} inputMode="decimal" onChange={(e) => { const v = e.target.value; setBody((s) => ({ ...s, [b.k]: v })); }}
                          style={{ ...field, height: 44, fontSize: 18, border: `1px solid ${bad ? C.orange : C.ctl}` }} />
                        <span style={{ width: 58, fontSize: 13, color: C.mut }}>{b.unit}</span>
                        {bad && <span style={{ flexBasis: '100%', fontSize: 13, color: C.orange }}>{b.label} should be between {b.range[0]} and {b.range[1]} {b.unit}.</span>}
                      </div>
                    );
                  })}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: '10px 0', borderTop: `1px solid ${C.rule}` }}>
                    <span style={{ flex: 1, minWidth: 150, fontSize: 15, fontWeight: 600 }}>Sex</span>
                    {(['female', 'male'] as const).map((s) => (
                      <button key={s} className="gt-press" onClick={() => setSex(s)} aria-pressed={sex === s}
                        style={{ minHeight: 44, padding: '0 16px', borderRadius: 999, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', border: `1px solid ${sex === s ? C.lime : C.ctl}`, background: sex === s ? '#2b4c3b' : 'transparent', color: C.ink }}>
                        {s === 'female' ? 'Female' : 'Male'}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: '10px 0', borderTop: `1px solid ${C.rule}` }}>
                    <label htmlFor="gt-by" style={{ flex: 1, minWidth: 150, fontSize: 15, fontWeight: 600 }}>Year of birth</label>
                    <input id="gt-by" value={birthYear} inputMode="numeric" maxLength={4} onChange={(e) => setBirthYear(e.target.value.replace(/\D/g, ''))}
                      style={{ ...field, height: 44, fontSize: 18, border: `1px solid ${C.ctl}` }} />
                    <span style={{ width: 58 }} />
                  </div>
                </div>
                <span style={{ fontSize: 14, lineHeight: 1.5, color: C.mut, textWrap: 'pretty' }}>
                  {held.length ? `${held.map((h) => h.name).join(' and ')} will wait for Dr Sen to check before it appears on your charts. ` : ''}
                  {fast === 'less' ? 'This one is marked not fasted, so it’s kept apart from your fasted trend.' : 'Dr Sen sees this as soon as you add it.'}
                </span>
                {status === 'error' && <span role="alert" style={{ fontSize: 14, color: C.orange }}>{error} Nothing was lost; try again.</span>}
              </>
            )}

            {status === 'sent' && (
              <>
                <h2 style={{ margin: 0, fontSize: 26, fontWeight: 600 }}>Added to your record</h2>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {[
                    { title: 'Added this reading to your record', sub: `${dateLabel} · ${fast === 'less' ? 'not fasted' : 'fasted'} · typed from your meter` },
                    ...(held.length ? [{ title: `Held back ${held.map((h) => h.name).join(' and ')}`, sub: 'Waiting for Dr Sen to check this reading. It stays out of your charts and score until then.' }] : []),
                    { title: 'Shared with Dr Sen', sub: 'It’s on Dr Sen’s panel now, beside your earlier readings.' },
                    ...(!byK('glu').raw ? [{ title: 'No Age Score for this reading', sub: 'There’s no fasting glucose on it. Your lipid values are saved and shown in Trends.' }] : []),
                  ].map((r) => (
                    <div key={r.title} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '14px 0', borderTop: `1px solid ${C.rule}` }}>
                      <span style={{ flex: 'none', width: 8, height: 8, marginTop: 7, transform: 'rotate(45deg)', background: C.teal }} />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <span style={{ fontSize: 15, fontWeight: 600 }}>{r.title}</span>
                        <span style={{ fontSize: 14, lineHeight: 1.45, color: C.mut }}>{r.sub}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 6 }}>
              {gs > 0 && status !== 'sent' && (
                <button className="gt-press" onClick={() => setGs(gs - 1)} style={btn(false)}>Back</button>
              )}
              <button className="gt-press" onClick={next} disabled={!canNext && status !== 'sent'} style={btn(true, canNext || status === 'sent')}>{nextLabel}</button>
              {status === 'sent' && (
                <button className="gt-press" onClick={() => router.push('/trends')} style={{ ...btn(false), border: `1px solid ${C.lime}`, color: C.lime }}>See it in Trends</button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default GuidedTestV2;
