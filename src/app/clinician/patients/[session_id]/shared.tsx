'use client';

/**
 * Pieces shared by the four views of one patient (brief, needs review, between
 * visits, after the session). Everything here renders stored or counted facts:
 * plan verdicts come from the Truth Engine (app/services/plan_progress.py), and
 * where the data cannot answer a question the card says so instead of guessing.
 */

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import { FlaskConical, Hospital, PencilLine, Utensils, Footprints, Moon, Mic } from 'lucide-react';
import { AskBar, Avatar, Card, Dot, Label, T, firstName, useAuthed, usePatient, type AskChip } from '../../ui';
import { usePanel } from '../../panel-context';
import { askTour } from '../../tour';
import type { PlanProgress } from '@/components/record/PractitionerNotes';

export interface Note {
  id: number;
  kind: 'note' | 'plan' | string;
  body: string;
  target: string | null;
  source: string | null;
  practitioner_name: string | null;
  created_at: string;
  progress?: PlanProgress | null;
}
export interface Reading {
  date: string | null;
  kind: string | null;
  bas: number | null;
  has_score: boolean;
  captured_by: string | null;
  marker_count: number;
  /** Markers the meter showed as Lo/Hi instead of a number. */
  beyond_range?: Record<string, 'lo' | 'hi'>;
}
export interface Commitment {
  commitment?: string;
  category?: string;
  timeframe?: string;
  committed_at?: string;
  created_at?: string;
  followed_up?: boolean;
}
export interface MealEvent { at: string; meal: string; time: string; meets_line: boolean | null; line: string }
export interface Between {
  meal_log?: MealEvent[];
  readings: Reading[];
  commitments: Commitment[];
  notes: Note[];
  lifestyle_available: boolean;
  lifestyle_note: string;
}

export function usePatientId(): string {
  const p = useParams();
  const v = p?.session_id;
  return Array.isArray(v) ? v[0] : (v as string) || '';
}

export function useBetween(id: string) {
  return useAuthed<Between>(id ? `/api/clinician/${encodeURIComponent(id)}/between` : null);
}

export const VERDICT: Record<string, { label: string; color: string }> = {
  on_track: { label: 'On track', color: T.lime },
  partial: { label: 'Partly', color: T.amber },
  off_track: { label: 'Well short', color: T.orange },
  no_data: { label: 'Nothing recorded', color: T.dim },
  tracked: { label: 'Counted', color: T.blue },
  too_early: { label: 'Too early to tell', color: T.dim },
  not_measurable: { label: 'Not checked', color: T.dim },
  not_shared: { label: 'Not shared', color: T.dim },
  unavailable: { label: "Couldn't check", color: T.dim },
};

export const SOURCE_LABEL: Record<string, string> = {
  meals: 'checked from the food log',
  steps: 'checked from step data',
  sleep: 'checked from sleep data',
  readings: 'checked from the meter',
  none: 'not checked automatically',
};

export function fmtDay(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function plans(b?: Between | null): Note[] {
  return (b?.notes ?? []).filter((n) => n.kind === 'plan');
}

/** "5/8": qualifying of expected, or the verdict word when there is no count. */
export function fraction(n: Note): string | null {
  const p = n.progress;
  if (!p || p.expected == null || p.status === 'no_data' || p.status === 'too_early') return null;
  return `${p.qualifying_days ?? 0}/${p.expected}`;
}

const TABS = [
  { seg: '', label: 'Brief' },
  { seg: '/review', label: 'Review' },
  { seg: '/between', label: 'Between consultations' },
  { seg: '/after', label: 'After the session' },
];
const SPRING = { type: 'spring' as const, stiffness: 360, damping: 30 };

/** One patient's header (handoff v2): who, why they are here, and the four
 *  views numbered in consult order. Keys 1 to 4 switch views. `title` and
 *  `sub` describe the current view for screen readers and the context line. */
export function PatientHeader({ id, title, sub, right }: { id: string; title: string; sub: (name: string) => string; right?: React.ReactNode }) {
  const { data } = usePatient(id);
  const { rows } = usePanel();
  const path = usePathname() || '';
  const router = useRouter();
  const reduce = useReducedMotion();
  const row = rows.find((r) => r.session_id === id);
  const name = data?.patient_name || row?.name || '…';
  const base = `/clinician/patients/${id}`;
  const waiting = row && row.urgency_level !== 'low' ? Math.max(1, row.rules_fired?.length ?? 1) : 0;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = ((e.target as HTMLElement)?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.metaKey || e.ctrlKey || e.altKey) return;
      const i = ['1', '2', '3', '4'].indexOf(e.key);
      if (i >= 0) router.push(base + TABS[i].seg);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [base, router]);

  const status = (seg: string): { t: string; c: string } => {
    if (seg === '') return { t: 'The story', c: T.dim };
    if (seg === '/review') return waiting ? { t: `${waiting} to judge`, c: T.orange } : { t: 'Nothing sent to you', c: T.dim };
    if (seg === '/between') return { t: row?.plan?.judged ? `${row.plan.on_track} of ${row.plan.judged} lines on track` : 'In order', c: T.dim };
    return { t: 'Note and plan', c: T.dim };
  };

  const context = [
    row?.last_reading ? `last reading ${fmtDay(row.last_reading)}` : 'no reading yet',
    `${row?.readings_count ?? 0} reading${row?.readings_count === 1 ? '' : 's'}`,
    row?.plan ? `plan of ${row.plan.lines} line${row.plan.lines === 1 ? '' : 's'}` : 'no plan yet',
  ].join(' · ');

  return (
    <header style={{ padding: '28px 44px 0', maxWidth: 1324 }}>
      <Link href="/clinician" style={{ color: T.dim, fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>← Panel</Link>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 14, flexWrap: 'wrap' }}>
        <Avatar name={name} size={52} tone={row?.moving_away || row?.urgency_level === 'high' ? 'warn' : 'lime'} />
        <div style={{ flex: 1, minWidth: 240 }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
            {name}<span className="sr-only"> · {title}</span>
          </h1>
          <div style={{ color: T.muted, fontSize: 14 }} title={sub(name)}>{context}</div>
        </div>
        {right}
        <button className="mc-press" onClick={() => askTour({ here: true })} aria-label="Tour this tab" title="Tour this tab"
          style={{ width: 38, height: 38, borderRadius: 999, border: `1px solid ${T.lineHi}`, background: 'transparent', color: T.muted, fontSize: 15, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', flex: 'none' }}>?</button>
        {waiting > 0 && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, border: `1px solid ${T.lime}`, color: T.lime, borderRadius: 999, padding: '8px 14px', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>
            <Dot size={8} />{waiting} waiting for you
          </span>
        )}
        <Link href={`/clinician/talk?patient=${encodeURIComponent(id)}`} className="mc-press" data-tour="patient-talk"
          style={{ border: `1px solid ${T.lineHi}`, background: T.card, color: T.text, borderRadius: 999, padding: '9px 16px', fontSize: 13, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap', textDecoration: 'none' }}>
          <Mic size={15} color={T.lime} aria-hidden /> Talk to MeO
        </Link>
      </div>
      <nav aria-label="Patient views" data-tour="patient-tabs" style={{ position: 'relative', display: 'flex', gap: 6, marginTop: 22, borderBottom: `1px solid ${T.line}`, overflowX: 'auto', scrollbarWidth: 'none' }}>
        {TABS.map((t, i) => {
          const href = base + t.seg;
          const on = path === href;
          const st = status(t.seg);
          return (
            <Link key={t.seg} href={href} aria-current={on ? 'page' : undefined} className="mc-press"
              style={{ position: 'relative', padding: '12px 18px 14px', display: 'flex', alignItems: 'center', gap: 11, flex: 'none', textDecoration: 'none' }}>
              <span style={{ width: 24, height: 24, borderRadius: 7, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, background: on ? T.lime : T.cardHi, color: on ? T.ink : T.muted }}>{i + 1}</span>
              <span style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: on ? T.text : T.muted }}>{t.label}</span>
                <span style={{ fontSize: 12, fontWeight: 600, color: st.c }}>{st.t}</span>
              </span>
              {on && <motion.span layoutId="mc-tab-underline" transition={reduce ? { duration: 0 } : SPRING}
                style={{ position: 'absolute', left: 0, right: 0, bottom: -1, height: 3, borderRadius: 3, background: T.lime }} />}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

export function PatientAsk({ id, example, chips }: { id: string; example: string; chips?: AskChip[] }) {
  const { data } = usePatient(id);
  return <AskBar patientId={id} placeholder={`Ask MeO about ${firstName(data?.patient_name)}: "${example}"`} chips={chips} />;
}

// ─── Right-column cards ───────────────────────────────────────────────────────

/** Where the numbers came from. A source with nothing behind it reads as such. */
export function ProvenanceCard({ between }: { between: Between | null }) {
  const id = usePatientId();
  // The patient's logs, counted the same way as the lens charts.
  const life = useAuthed<{ nutrition: { status: string; days_logged?: number }; activity: { status: string; steps_days?: number; sleep_nights?: number } }>(
    id ? `/api/clinician/${encodeURIComponent(id)}/lifestyle` : null,
  );
  const readings = between?.readings ?? [];
  const n = (k: string) => readings.filter((r) => r.kind === k).length;
  const lines = plans(between);
  const lifestyle = (src: string) => {
    const l = lines.find((x) => x.source === src && x.progress && !['not_shared', 'unavailable'].includes(x.progress.status));
    if (!l?.progress) return null;
    return l.progress.status === 'no_data' ? 'nothing in 14 days' : `${l.progress.qualifying_days ?? 0} of 14 days`;
  };
  const rows = [
    { label: 'Meter, at home', Icon: FlaskConical, value: n('panel') ? `${n('panel')} readings` : null },
    { label: 'Lab / clinic', Icon: Hospital, value: n('insulin') ? `${n('insulin')} panel${n('insulin') === 1 ? '' : 's'}` : null },
    { label: 'Typed by the patient', Icon: PencilLine, value: n('body') ? `${n('body')} entries` : null },
    { label: 'Food log', Icon: Utensils, value: life.data?.nutrition.status === 'ok' ? `${life.data.nutrition.days_logged} of 14 days` : lifestyle('meals') },
    { label: 'Steps', Icon: Footprints, value: life.data?.activity.status === 'ok' && life.data.activity.steps_days ? `${life.data.activity.steps_days} of 14 days` : lifestyle('steps') },
    { label: 'Sleep', Icon: Moon, value: life.data?.activity.status === 'ok' && life.data.activity.sleep_nights ? `${life.data.activity.sleep_nights} of 14 nights` : lifestyle('sleep') },
  ];
  return (
    <Card>
      <Label style={{ marginBottom: 8 }}>Where these numbers came from</Label>
      {rows.map((r) => (
        <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '5px 0', opacity: r.value ? 1 : 0.55 }}>
          <r.Icon size={15} color={r.value ? T.lime : T.dim} aria-hidden />
          <div style={{ flex: 1, fontSize: 13, color: T.muted }}>{r.label}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: r.value ? T.text : T.dim }}>{r.value ?? 'not connected'}</div>
        </div>
      ))}
      <div style={{ fontSize: 11.5, color: T.dim, marginTop: 8 }}>No value in this brief was inferred by a model.</div>
    </Card>
  );
}

/** What the practitioner agreed with them, and how each line has gone. */
export function CommittedCard({ between, title = 'What they committed to' }: { between: Between | null; title?: string }) {
  const lines = plans(between);
  if (!lines.length) {
    return (
      <Card>
        <Label style={{ marginBottom: 6 }}>{title}</Label>
        <div style={{ fontSize: 13, color: T.muted, lineHeight: 1.55 }}>
          No plan yet. Lines you write after the session are checked here from then on.
        </div>
      </Card>
    );
  }
  const first = lines[lines.length - 1];
  return (
    <Card>
      <Label color={T.lime} style={{ marginBottom: 6 }}>{title}</Label>
      <div style={{ fontSize: 13, color: T.muted, lineHeight: 1.55, marginBottom: 12 }}>
        Agreed {fmtDay(first.created_at)} with {first.practitioner_name || 'you'}. MeO has checked each line since.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 14 }}>
        {lines.map((l) => {
          const v = VERDICT[l.progress?.status ?? ''] ?? VERDICT.unavailable;
          const f = fraction(l);
          return (
            <div key={l.id} title={l.progress?.summary}>
              <div style={{ fontSize: f ? 24 : 14, fontWeight: 800, letterSpacing: '-0.025em', color: v.color, lineHeight: 1.2 }}>
                {f ?? v.label}
              </div>
              <div style={{ fontSize: 11.5, color: T.dim, marginTop: 3, lineHeight: 1.35 }}>{l.body}</div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** The questions only the practitioner can ask, derived from what is missing. */
export function CantTellCard({ between, name }: { between: Between | null; name: string }) {
  const lines = plans(between);
  const silent = lines.filter((l) => l.progress?.status === 'no_data');
  const short = lines.filter((l) => l.progress && ['partial', 'off_track'].includes(l.progress.status));
  const said: string[] = [];
  if (short.length) {
    said.push(`Why "${short[0].body}" is met ${short[0].progress?.status === 'partial' ? 'on some days but not others' : 'so rarely'}: the record shows what happened, not why.`);
  }
  if (silent.length) {
    said.push(`Whether "${silent[0].body}" is happening. Nothing was recorded, which is not the same as not done.`);
  }
  if (!said.length) said.push(`How ${name} feels about the plan. The record shows what happened, not how it felt.`);
  return (
    <Card>
      <Label style={{ marginBottom: 6 }}>What the data can&apos;t tell you</Label>
      {said.map((s) => (
        <div key={s} style={{ fontSize: 13, color: T.muted, lineHeight: 1.55, marginTop: 4 }}>{s}</div>
      ))}
      <div style={{ fontSize: 13, color: T.muted, lineHeight: 1.55, marginTop: 4 }}>MeO hasn&apos;t asked. That&apos;s yours.</div>
    </Card>
  );
}

export function JudgementCard() {
  return (
    <Card style={{ fontSize: 12.5, color: T.muted, lineHeight: 1.55 }}>
      MeO summarises and organises. <strong style={{ color: T.text }}>You make every clinical judgement.</strong> No
      diagnosis and no treatment suggestion anywhere in this view.
    </Card>
  );
}

/** Two columns as in the frames: the record on the left, context on the right. */
export function Columns({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  return (
    <div className="mc-cols">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>{left}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>{right}</div>
    </div>
  );
}


/** The plan's dinner cut-off ("Dinner before 21:00" -> "21:00"), for the chart. */
export function planCutoff(b?: Between | null): string | null {
  for (const l of plans(b)) {
    if (l.source !== 'meals') continue;
    const m = l.body.match(/before\s+(\d{1,2})[:.](\d{2})/i);
    if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  }
  return null;
}

/** Scored readings, oldest first, for the physician's line. */
export function basPoints(b?: Between | null): { date: string; value: number }[] {
  return (b?.readings ?? [])
    .filter((r) => r.bas != null && r.date)
    .map((r) => ({ date: r.date as string, value: r.bas as number }))
    .reverse();
}
