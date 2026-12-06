import type { Step } from 'react-joyride';

/**
 * The portal's situational tours, the same pattern as the patient app: each
 * screen explains itself the first time a practitioner opens it, in two to
 * four steps, and Settings lists every tour to take again. Steps whose element
 * is not on screen are dropped at run time, so a tour never points at nothing.
 *
 * Which tours a practitioner has seen is stored with their settings on the
 * server, so a tour plays once per person, not once per browser.
 */

export type TourId = 'panel' | 'brief' | 'review' | 'between' | 'after' | 'talk' | 'bookings' | 'settings';
export const PORTAL_TOUR_EVENT = 'meo:portal-tour';
/** detail: { screen: TourId } replays one; { all: true } walks the consult in order. */
export interface TourRequest { screen?: TourId; all?: boolean; here?: boolean }
export const PATIENT_TABS: TourId[] = ['brief', 'review', 'between', 'after'];
export const askTour = (detail: TourRequest) => window.dispatchEvent(new CustomEvent(PORTAL_TOUR_EVENT, { detail }));

/** The sidebar never moves; content targets live in the scrolling pane. */
const side = (target: string, title: string, content: string): Step => ({
  target: `[data-tour="${target}"]`, title, content, placement: 'right', skipBeacon: true, skipScroll: true, isFixed: true,
});
const pane = (target: string, title: string, content: string, placement: Step['placement'] = 'bottom'): Step => ({
  target: `[data-tour="${target}"]`, title, content, placement, skipBeacon: true,
});

export interface TourScreen { id: TourId; label: string; blurb: string; patient?: string; path?: string; steps: Step[] }

export const TOURS: TourScreen[] = [
  {
    id: 'panel', label: 'Your panel', path: '/clinician', blurb: 'What is waiting for you, who MeO is chasing, and the two marks.',
    steps: [
      pane('panel-seg', 'Three views of your panel', 'What is waiting for you, who MeO is still chasing, and what MeO did since you last looked. One at a time.'),
      pane('panel-waiting', 'Waiting for you', 'Each patient here was sent by one of your rules, and the rule is named on the row. Quiet patients come with your choices right on the row.', 'top'),
      side('legend', 'Who is on it', 'A lime dot is yours and comes with buttons. A mint diamond is something MeO already did, with a receipt.'),
      side('rules', 'Your rules', 'These decide what reaches you. Tap one to change it.'),
    ],
  },
  {
    id: 'brief', label: 'A patient: Brief', patient: '', blurb: 'The story since the plan, in plain words, and the questions only you can ask.',
    steps: [
      pane('brief-lead', 'What happened, in words', 'Written by MeO from the record in code. No value is inferred by a model, and nothing here is judged.', 'right'),
      pane('brief-questions', 'Questions only you can ask', 'Each comes from a gap in the record: something MeO can see is missing, but not why.', 'right'),
      pane('brief-aside', 'Where it came from', 'Every source and how much arrived, the patient’s profile, and what the data can’t tell you.', 'left'),
    ],
  },
  {
    id: 'review', label: 'A patient: Review', patient: '/review', blurb: 'Every number against its optimal range, and your calls.',
    steps: [
      pane('review-views', 'Meter or lab', 'Meterbolic’s own meter markers, or lab and practice panels uploaded by the care team.', 'left'),
      pane('review-table', 'Every number against optimal', 'Tap a marker to open its trend. The bar shows earlier readings and the optimal band.', 'top'),
      pane('review-rule', 'Your rules, applied in code', '“Sent to you” means a rule fired. “Held for you” means a value no meter should read. “Noted” waits for a repeat.'),
      pane('review-call', 'Your call', 'The buttons are yours. Once you choose, MeO says what it did about it, underneath.', 'left'),
    ],
  },
  {
    id: 'between', label: 'A patient: Between consultations', patient: '/between', blurb: 'The weeks since the plan, day by day and side by side.',
    steps: [
      pane('between-plan', 'One square per day', 'Lime is met, orange is recorded but missed, an outline is nothing recorded. Empty never means not done.', 'top'),
      pane('between-bloods', 'Bloods beside lifestyle', 'The same weeks on every row, each on its own scale. Hover a week to read every row at once. MeO shows, it never says what caused what.', 'top'),
      pane('between-timeline', 'Everything, attributed', 'Filter by the patient, MeO or you. Anything waiting for your call links to Review.', 'top'),
    ],
  },
  {
    id: 'after', label: 'A patient: After the session', patient: '/after', blurb: 'Your note and the plan lines MeO will hold them to.',
    steps: [
      pane('after-note', 'Your note', 'In your words, sent exactly as written under your name. MeO never writes or edits it.', 'right'),
      pane('after-lines', 'Keep or drop each line', 'Lines you dictated arrive here dashed, waiting for Accept. MeO points out lines that overlap; you decide.', 'right'),
      pane('after-add', 'Say what checks it', 'A line nobody checks is a line nobody follows. Pick the food log, steps, sleep or the meter.', 'top'),
      pane('after-willdo', 'What MeO will do', 'Worked out from your lines. Anything it can’t check yet is in amber.', 'left'),
    ],
  },
  {
    id: 'talk', label: 'Talk to MeO', path: '/clinician/talk', blurb: 'A spoken conversation with MeO, and the record it leaves.',
    steps: [
      pane('talk-mic', 'Talk, and MeO answers', 'Tap once (or press Space). MeO answers out loud, then listens again. Tap to interrupt; say “that’s all” to end.', 'top'),
      pane('talk-say', 'What you can say', 'Examples, by kind. Questions run at once. Treatment and diagnosis are declined, with the reason.', 'left'),
      pane('talk-receipts', 'The conversation is the record', 'What you said and what MeO did. A spoken “yes” only adds drafts that reach no one; anything that reaches a patient waits for your tap.', 'left'),
      pane('talk-bar', 'Or type it', 'Same commands, typed.', 'top'),
    ],
  },
  {
    id: 'bookings', label: 'Bookings', path: '/clinician/bookings', blurb: 'Sessions booked by patients, by you, or held by MeO.',
    steps: [
      pane('bookings-filters', 'Filter your bookings', 'Upcoming, completed, cancelled or no-show.'),
      pane('bookings-table', 'Held by MeO', 'A slot MeO held from your voice command shows a diamond. No invite goes out until you send it.', 'top'),
    ],
  },
  {
    id: 'settings', label: 'Settings', path: '/clinician/settings', blurb: 'Your rules and what MeO may do without asking.',
    steps: [
      pane('settings-rules', 'Your rules', 'Each sentence is a rule MeO follows in code. Change the number, or switch it off. The safety email is always on.', 'top'),
      pane('settings-auto', 'What MeO may do without asking', 'Reminders and holding a slot are yours to allow. Messaging in your name always asks, and changing a plan never happens.', 'top'),
    ],
  },
];

/** Played before the first patient tab someone opens, whichever it is: most
 *  arrive on Review from the panel, not on Brief. */
export const TABS_INTRO: Step = pane('patient-tabs', 'One patient, four tabs', 'Brief is the story since the plan. Review is every number and your calls. Between consultations is the weeks day by day. After the session is your note and the plan. They follow a consult in order; keys 1 to 4 switch.');

export const CONSULT_ORDER: TourId[] = ['panel', 'brief', 'review', 'between', 'after', 'talk'];

/** Which tour belongs to this path, if any. */
export function tourFor(path: string): TourId | null {
  if (path === '/clinician') return 'panel';
  const m = path.match(/^\/clinician\/patients\/[^/]+(\/(review|between|after))?$/);
  if (m) return (m[2] as TourId) || 'brief';
  if (path.startsWith('/clinician/talk')) return 'talk';
  if (path.startsWith('/clinician/bookings')) return 'bookings';
  if (path.startsWith('/clinician/settings')) return 'settings';
  return null;
}

/** Where a tour plays. Patient tours need a patient: the one open, or the first on the panel. */
export function pathFor(id: TourId, patientId: string | null): string | null {
  const t = TOURS.find((x) => x.id === id)!;
  if (t.patient === undefined) return t.path!;
  return patientId ? `/clinician/patients/${patientId}${t.patient}` : null;
}
