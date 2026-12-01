'use client';

/**
 * Plays the portal's screen tours (./tour).
 *
 *   first visit   a screen's tour plays once, after its data has had a moment
 *                 to arrive, unless the practitioner has seen it (server-side)
 *   replay        Settings sends PORTAL_TOUR_EVENT with one screen: open it, play it
 *   walkthrough   { all: true } plays the consult in order (Panel, the four
 *                 patient tabs, Talk to MeO), moving to each screen in turn;
 *                 "Skip tour" ends the whole walk, not just the screen
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Step } from 'react-joyride';
import { ProductTour } from '@/components/tour/ProductTour';
import { usePanel } from './panel-context';
import { usePractitioner } from './practitioner-context';
import { CONSULT_ORDER, PATIENT_TABS, PORTAL_TOUR_EVENT, TABS_INTRO, TOURS, pathFor, tourFor, type TourId, type TourRequest } from './tour';

const FIRST_VISIT_DELAY = 1600;
const ASKED_DELAY = 700;

export function PortalTour() {
  const path = usePathname() || '';
  const router = useRouter();
  const { settings, save } = usePractitioner();
  const { rows } = usePanel();
  const [steps, setSteps] = useState<Step[]>([]);
  const [run, setRun] = useState(false);
  const [current, setCurrent] = useState<TourId | null>(null);
  // Screens still to play: the asked-for one, or the rest of the walkthrough.
  const queue = useRef<TourId[]>([]);
  const seenLocal = useRef<Set<string>>(new Set());

  const patientId = (() => {
    const m = path.match(/^\/clinician\/patients\/([^/]+)/);
    if (m) return decodeURIComponent(m[1]);
    const first = rows.find((r) => r.urgency_level !== 'low') ?? rows[0];
    return first?.session_id ?? null;
  })();

  const seen = useCallback((id: TourId) => {
    if (seenLocal.current.has(id)) return true;
    const s = settings?.tours_seen ?? [];
    // The first portal tour (before screen tours existed) covered the panel.
    return s.includes(id) || (id === 'panel' && !!settings?.toured_at);
  }, [settings]);

  const play = useCallback((id: TourId) => {
    let all = TOURS.find((t) => t.id === id)?.steps ?? [];
    // First patient tab this practitioner opens, whichever it is: explain the four first.
    if (PATIENT_TABS.includes(id) && !PATIENT_TABS.some((t) => t !== id && seen(t))) all = [TABS_INTRO, ...all];
    const present = all.filter((st) => typeof st.target === 'string' && document.querySelector(st.target));
    setCurrent(id);
    if (!present.length) return false;
    setSteps(present);
    setRun(true);
    return true;
  }, [seen]);

  const goNext = useCallback(() => {
    // Move to the next queued screen that has somewhere to play.
    while (queue.current.length) {
      const next = queue.current[0];
      const to = pathFor(next, patientId);
      if (to) { if (to !== path) router.push(to, { scroll: false }); return to; }
      queue.current.shift();
    }
    return null;
  }, [patientId, path, router]);

  // A screen opened: play what was asked for, or its first-visit tour.
  useEffect(() => {
    setRun(false);
    const here = tourFor(path);
    if (!here || !settings || !settings.onboarded_at) return;
    const asked = queue.current[0] === here;
    if (!asked && (queue.current.length || seen(here))) return;
    const t = setTimeout(() => {
      if (!play(here) && asked) { queue.current.shift(); goNext(); }
    }, asked ? ASKED_DELAY : FIRST_VISIT_DELAY);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, !!settings, settings?.onboarded_at]);

  // Settings (or onboarding) asks for a tour.
  useEffect(() => {
    const on = (e: Event) => {
      const req = ((e as CustomEvent<TourRequest>).detail ?? { all: true }) as TourRequest;
      const here = tourFor(path);
      queue.current = req.all ? [...CONSULT_ORDER] : req.screen ? [req.screen] : req.here && here ? [here] : [];
      setRun(false);
      const to = goNext();
      if (to === path && queue.current[0]) {
        const id = queue.current[0];
        setTimeout(() => { if (!play(id)) { queue.current.shift(); goNext(); } }, ASKED_DELAY);
      }
    };
    window.addEventListener(PORTAL_TOUR_EVENT, on);
    return () => window.removeEventListener(PORTAL_TOUR_EVENT, on);
  }, [goNext, path, play]);

  const finish = useCallback((status?: string) => {
    setRun(false);
    if (current) {
      seenLocal.current.add(current);
      save({ tour_seen: current });
    }
    if (queue.current[0] === current) queue.current.shift();
    if (status === 'skipped') queue.current = [];
    // Undo any offset a tooltip left on the shell.
    document.querySelectorAll<HTMLElement>('html, body, .mc-portal, .mc-portal > main, .mc-sidebar').forEach((el) => { el.scrollTop = 0; el.scrollLeft = 0; });
    if (queue.current.length) goNext();
  }, [current, save, goNext]);

  if (!run || !steps.length) return null;
  return <ProductTour run={run} onFinish={finish} steps={steps} />;
}

export default PortalTour;
