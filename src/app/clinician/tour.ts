import type { Step } from 'react-joyride';

/** The portal tour: one idea per step, starting on the panel. Steps whose
 *  element is not on screen are skipped by Joyride, so it never points at nothing. */
const s = (target: string, title: string, content: string, placement: Step['placement'] = 'right'): Step => ({
  target: `[data-tour="${target}"]`, title, content, placement, skipBeacon: true,
  // The portal never scrolls as a page; every target is already on screen.
  skipScroll: true, isFixed: true,
});

export const PORTAL_TOUR: Step[] = [
  s('panel-seg', 'Three views of your panel', 'What is waiting for you, who MeO is still chasing, and what MeO did since you last looked. One at a time.', 'bottom'),
  s('panel-waiting', 'Waiting for you', 'Each patient here was sent by one of your rules, and the rule is named on the row. Open one to judge it in Review.', 'top'),
  s('legend', 'Who is on it', 'A lime dot is yours and comes with buttons. A mint diamond is something MeO already did, with a receipt.'),
  s('rules', 'Your rules', 'These decide what reaches you. Tap one to change it.'),
  s('nav-talk', 'Talk to MeO', 'Say or type an instruction. Reads run at once; anything that reaches a patient waits for your tap.'),
  s('nav-settings', 'Settings', 'Your rules, what MeO may do without asking, and your view. You can replay this tour from Settings.'),
];
