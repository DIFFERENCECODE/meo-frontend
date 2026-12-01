'use client';

/**
 * The practitioner's own state, fetched once for the portal: their rules,
 * what MeO may do without asking, onboarding progress, and what MeO did for
 * their caseload. The sidebar's rules list, Settings, the panel's "MeO is
 * chasing" count and Talk to MeO all read this, so none of them can disagree.
 */

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '@/app/lib/auth';

export interface Rule { on: boolean; n?: number; by?: string; from?: string; to?: string }
export type RuleId = 'out' | 'held' | 'rise' | 'short' | 'contact' | 'quiet' | 'safety';
export interface Settings {
  rules: Record<RuleId, Rule>;
  autonomy: Record<'remind' | 'hold' | 'explain', boolean>;
  onboarded_at: string | null;
  toured_at: string | null;
  tours_seen?: string[];
  profession?: string | null;
}
export interface ActivityItem { patient_id: string; what: string; kind: string; at: string }
export interface Activity { did: ActivityItem[]; nudges: Record<string, { count: number; last: string }> }
export interface Profile { name?: string; email?: string; role?: string }

/** Rule copy and the stepper bounds. `applied` says whether the panel uses it
 *  today; the rest are stored but MeO's defaults still decide the flag. */
export const RULE_DEFS: { id: RuleId; pre: string; post?: string; min?: number; max?: number; step?: number; who: string; tone: 'lime' | 'hold' | 'agent' | 'warn'; applied: boolean; side: (r: Rule) => string }[] = [
  { id: 'out', pre: 'Send me a biomarker when it’s outside optimal on', post: 'readings in a row', min: 1, max: 4, who: 'You decide', tone: 'lime', applied: true, side: (r) => `Outside optimal · ${r.n} in a row` },
  { id: 'held', pre: 'Hold back a value the device can’t plausibly read until I confirm it', who: 'Held for you', tone: 'hold', applied: true, side: () => 'Implausible values · held for you' },
  { id: 'rise', pre: 'Send me the Biological Age Score when it rises by more than', post: 'points', min: 2, max: 10, who: 'You decide', tone: 'lime', applied: true, side: (r) => `Age Score · rise over ${r.n}` },
  { id: 'short', pre: 'Move a patient up my panel when a plan line is well short for', post: 'days', min: 7, max: 28, step: 7, who: 'Panel order', tone: 'agent', applied: false, side: (r) => `Plan line short · ${r.n} days` },
  { id: 'contact', pre: 'MeO nudges a silent patient on its schedule. Send them to me at', post: 'weeks', min: 2, max: 10, who: 'MeO nudges, then you', tone: 'agent', applied: true, side: (r) => `No contact · ${r.n} weeks` },
  { id: 'quiet', pre: 'Pause all patient nudges from 24 Dec to 2 Jan', who: 'Quiet period', tone: 'agent', applied: true, side: () => 'Quiet period · 24 Dec to 2 Jan' },
  { id: 'safety', pre: 'Email me at once if a safety risk comes up in a patient conversation', who: 'Always on', tone: 'warn', applied: true, side: () => 'Safety · emailed at once' },
];

interface State {
  profile: Profile;
  settings: Settings | null;
  activity: Activity;
  save: (patch: Partial<{ rules: Partial<Record<RuleId, Partial<Rule>>>; autonomy: Partial<Settings['autonomy']>; onboarded: boolean; toured: boolean; tour_seen: string; tours_reset: boolean }>) => Promise<void>;
  reload: () => void;
}

const empty: Activity = { did: [], nudges: {} };
const Ctx = createContext<State>({ profile: {}, settings: null, activity: empty, save: async () => {}, reload: () => {} });

export function PractitionerProvider({ profile, children }: { profile: Profile; children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [activity, setActivity] = useState<Activity>(empty);
  const [n, setN] = useState(0);

  useEffect(() => {
    apiFetch('/api/practitioner/settings').then((r) => (r.ok ? r.json() : null)).then((d) => d && setSettings(d)).catch(() => {});
    apiFetch('/api/practitioner/activity').then((r) => (r.ok ? r.json() : null)).then((d) => d && setActivity(d)).catch(() => {});
  }, [n]);

  const save: State['save'] = useCallback(async (patch) => {
    const r = await apiFetch('/api/practitioner/settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
    });
    if (r.ok) setSettings(await r.json());
  }, []);

  const reload = useCallback(() => setN((x) => x + 1), []);
  return <Ctx.Provider value={{ profile, settings, activity, save, reload }}>{children}</Ctx.Provider>;
}

export function usePractitioner() {
  return useContext(Ctx);
}
