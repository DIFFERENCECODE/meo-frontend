'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

/**
 * Panel triage — frame p00.
 *
 * The frame's own caption is the argument: "Sorted by what changed since you
 * last looked · Not alphabetical". A caseload in alphabetical order makes the
 * practitioner do the triage, which is the work this screen claims to take off
 * them. So the ordering is the feature, and it is labelled on the screen.
 *
 * A patient we could not enrich shows "—" and "no trend" rather than borrowing
 * another patient's numbers. The frame does exactly this for its two clients
 * with too little data, and it is the honest shape: a thin row is a patient we
 * cannot see, not a patient who is fine.
 */
export interface PanelRow {
  session_id: string;
  name: string;
  urgency_level: 'high' | 'medium' | 'low';
  urgency_reason: string;
  signal_tags?: string[];
  days_since_last_message: number | null;
  unfollowed_commitments: number;
  readings_count?: number;
  headline?: string | null;
  trend?: string;
  last_reading?: string | null;
  /**
   * Values on the latest panel that are kept but not believed (an HDL no home
   * strip should read, a waist typed in inches). They are excluded from the
   * headline and the flags, so the row says so instead of looking calmer than
   * the data is.
   */
  needs_review?: string[];
  /** The practitioner's own plan, counted by the Truth Engine. Null: no plan. */
  plan?: { lines: number; on_track: number; off_track: number; judged: number } | null;
  /** Gone quiet, counted from meals logged and messages sent (app/services/drift.py). */
  drift?: { status: 'active' | 'quiet' | 'not_started'; quiet_days: number | null; active_7d: number; last_active: string | null } | null;
  /** A lab marker outside optimal and further out than the reading before. */
  moving_away?: { display_name: string; value: number; unit: string; range: string; direction: string } | null;
  /** Quiet, but under the practitioner's contact rule: MeO is still nudging. */
  chasing?: { quiet_days: number; reaches_you_in: number; not_started: boolean; extended?: boolean } | null;
  /** ISO date the practitioner paused MeO's nudges for this patient, from the panel. */
  paused?: string | null;
  /** Which of the practitioner's rules put this row on the panel. */
  rules_fired?: string[];
}

const TREND: Record<string, { label: string; color: string }> = {
  improving:    { label: 'improving',   color: 'var(--mc-accent)' },
  steady:       { label: 'steady',      color: 'var(--mc-accent)' },
  worsening:    { label: 'worsening',   color: 'var(--mc-orange)' },
  slow:         { label: 'slow',        color: 'var(--mc-amber)' },
  'no trend':   { label: 'no trend',    color: 'var(--mc-text)' },
  // No meter reading yet is a fact, not an alarm: a patient on a lifestyle
  // plan may simply not use the meter. Neutral, and worded as what it is.
  'not started':{ label: 'no meter reading', color: 'rgba(var(--mc-fg-rgb),0.7)' },
};

export function PanelTiles({ rows, consults }: { rows: PanelRow[]; consults: number }) {
  // "Need review" is deliberately absent: it equals the Fortnight banner's
  // "need you" count and the highlighted rows below, so it is not repeated here.
  const stalled = rows.filter((r) => (r.readings_count ?? 0) === 1).length;
  const notStarted = rows.filter((r) => (r.readings_count ?? 0) === 0).length;
  // On track means the plan is: counted lines and none well short, and
  // nothing flagged. Bloods trending is shown per row, not counted here.
  const onTrack = rows.filter((r) => r.urgency_level === 'low' && (r.plan?.judged ?? 0) > 0 && (r.plan?.off_track ?? 0) === 0).length;

  const tiles = [
    { label: 'Stalled', n: stalled, sub: 'no second reading', color: 'var(--mc-amber)' },
    { label: 'No meter reading', n: notStarted, sub: 'never taken a guided test', color: 'var(--mc-text)' },
    { label: 'On track', n: onTrack, sub: 'plan on course, nothing flagged', color: 'var(--mc-accent)' },
    { label: 'Consults this week', n: consults, sub: 'from your bookings', color: 'var(--mc-text)' },
  ];

  return (
    <div className="mc-tiles">
      {tiles.map((t) => (
        <div
          key={t.label}
          style={{
            background: 'var(--mc-card)', border: '1px solid rgba(var(--mc-fg-rgb),0.12)',
            borderRadius: 16, padding: '15px 20px', minWidth: 0,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--mc-text)' }}>{t.label}</div>
          <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.025em', marginTop: 2, color: t.color }}>
            {t.n}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--mc-text)' }}>{t.sub}</div>
        </div>
      ))}
    </div>
  );
}

/** The row's right-hand sentence: why it is where it is, then how the plan is going. */
function reasonLine(r: PanelRow): string {
  const parts = [r.urgency_reason].filter(Boolean);
  if (r.plan) {
    parts.push(r.plan.judged ? `plan ${r.plan.on_track}/${r.plan.judged} on track` : 'plan set, nothing recorded yet');
  }
  return parts.join(' · ');
}

export function PanelRows({ rows, to = '' }: { rows: PanelRow[]; to?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {rows.map((r) => {
        const trend = TREND[r.trend ?? 'no trend'] ?? TREND['no trend'];
        const flags = r.unfollowed_commitments || 0;
        const initials = (r.name || r.session_id).replace(/[^A-Za-z ]/g, '').split(' ')
          .filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'P';
        const attention = r.urgency_level !== 'low';
        return (
          <Link
            key={r.session_id}
            href={`/clinician/patients/${r.session_id}${to}`}
            className="mc-row"
            style={{
              display: 'flex', alignItems: 'center', gap: 14, textDecoration: 'none',
              padding: '12px 16px', borderRadius: 12, color: 'var(--mc-text)',
              background: attention ? 'rgba(var(--mc-accent-rgb),0.1)' : 'rgba(var(--mc-fg-rgb),0.03)',
              border: `1px solid ${attention ? 'rgba(var(--mc-accent-rgb),0.35)' : 'rgba(var(--mc-fg-rgb),0.08)'}`,
            }}
          >
            <div
              style={{
                width: 34, height: 34, flex: 'none', borderRadius: '50%',
                background: 'rgba(var(--mc-accent-rgb),0.2)', color: 'var(--mc-accent)', fontWeight: 700, fontSize: 14,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              {initials}
            </div>

            <div style={{ width: 148, flex: 'none' }}>
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>{r.name || 'Unknown'}</div>
              <div style={{ fontSize: 11, color: 'var(--mc-text)' }}>
                {r.readings_count ?? 0} reading{(r.readings_count ?? 0) === 1 ? '' : 's'} · {r.plan ? 'plan tracked' : 'no plan yet'}
              </div>
            </div>

            <div className="mc-hide-md" style={{ width: 140, flex: 'none', fontSize: 12.5, color: 'var(--mc-text)' }}>
              {r.headline ?? '—'}
              {(r.needs_review?.length ?? 0) > 0 && (
                <div title={r.needs_review!.join('\n')} style={{ fontSize: 11, color: 'var(--mc-amber)', marginTop: 2 }}>
                  {r.needs_review!.length} value{r.needs_review!.length === 1 ? '' : 's'} to confirm
                </div>
              )}
            </div>

            <div className="mc-hide-md" style={{ width: 92, flex: 'none' }}>
              <span
                style={{
                  display: 'inline-block', fontSize: 11, fontWeight: 700, color: trend.color,
                  background: 'rgba(var(--mc-fg-rgb),0.06)', border: `1px solid ${trend.color}`,
                  borderRadius: 999, padding: '3px 10px',
                }}
              >
                {trend.label}
              </span>
            </div>

            <div title="Commitments they made with the coach that MeO has not followed up yet"
              style={{ width: 62, flex: 'none', textAlign: 'center', fontSize: 13, fontWeight: 800, color: flags ? 'var(--mc-orange)' : 'var(--mc-text)' }}>
              {flags} open
            </div>

            <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'var(--mc-text)', textAlign: 'right' }}>{reasonLine(r)}</div>

            <ChevronRight className="h-4 w-4" style={{ color: 'var(--mc-text)', flexShrink: 0 }} />
          </Link>
        );
      })}
    </div>
  );
}
