import type { Step } from 'react-joyride';

/**
 * Tours, written the way a person would explain the screen to a friend: one
 * idea per step, plain words, no feature names they haven't met yet.
 *
 * MEO_TOUR_STEPS is the chat's tour. SCREEN_TOURS are the situational ones:
 * each screen explains itself the first time a person opens it, and Settings
 * > Take the tour replays the one for the screen they are on. Steps whose
 * element isn't on screen are dropped at run time, so a tour never points at
 * nothing.
 */

const s = (target: string, title: string, content: string, placement: Step['placement'] = 'bottom'): Step => ({
  target: `[data-tour="${target}"]`, title, content, placement, skipBeacon: true,
});

export const MEO_TOUR_STEPS: Step[] = [
  s('new-chat', 'Start a conversation', 'Ask MeO about your readings, your plan or anything metabolic. It knows your record.', 'right'),
  s('plan-nav', 'Your plan', 'What your practitioner asked you to do, in their words, with how it is going.', 'right'),
  s('library-nav', 'Library', 'Short guides on metabolic health, written to be read in a few minutes.', 'right'),
  s('marketplace-nav', 'Marketplace', 'Test kits and practitioners you can book.', 'right'),
];

export const SCREEN_TOURS: Record<string, Step[]> = {
  '/': [
    s('bas', 'Your Biological Age Score', 'One number for your metabolic health, in years. The line shows how it has moved with each reading.'),
    s('latest', 'Your latest reading', 'Each marker against its optimal range. A number waiting for your practitioner stays off your charts until they check it.'),
    s('next', 'Next for you', 'What your plan asks for next, in your practitioner’s words.'),
    s('typed', 'Add what you measure', 'Type in your weight or waist. It goes on your record as typed by you.', 'top'),
    s('ask-bar', 'Ask about what you see', 'Ask MeO anything about this screen. The paperclip adds results you already have, from a PDF or a photo.', 'top'),
  ],
  '/trends': [
    s('trend-bloods', 'Your bloods over time', 'Each marker has its own chart and its own optimal range, shaded green. Tap a reading to shade the 4 weeks before it.'),
    s('trend-days', 'Your days, the same weeks', 'Late dinners, steps and sleep, lined up with your bloods. A dotted line means nothing was recorded, never zero.', 'top'),
    s('trend-weeks', 'The 4 weeks before each reading', 'Averages side by side. Seeing two things together doesn’t mean one caused the other.', 'top'),
    s('meo-did', 'What MeO did', 'Every nudge and every number MeO held back, with the date.', 'top'),
  ],
  '/plan': [
    s('plan-lines', 'Your plan, line by line', 'Your practitioner’s words. Each line shows how it is going, counted from what you log. MeO never writes or changes a line.'),
    s('ask-bar', 'Not sure about a line?', 'Ask MeO why it matters or how to fit it into your week. Changes go back to your practitioner.', 'top'),
  ],
  '/timeline': [
    s('timeline-filters', 'Filter what you see', 'Readings, your devices, what you typed, the clinic, your practitioner or MeO.'),
    s('timeline-list', 'Everything, in order', 'Newest first. A dot is you or your devices, a ring is your practitioner, a diamond is MeO. Nothing here is guessed.', 'top'),
  ],
  '/from-practitioner': [
    s('dr-held', 'Waiting on your practitioner', 'Numbers MeO held back for them to check. They stay off your charts and score until then.'),
    s('dr-notes', 'In their words', 'Every note and plan line they wrote for you. MeO passes them on and never changes them.', 'top'),
    s('dr-message', 'If you feel unwell', 'Don’t wait for a reply here: call 111, or 999 in an emergency.', 'top'),
  ],
  '/library': [
    s('library-tabs', 'Guides and reading', 'Short MeO guides to how the app works, and longer reading.'),
    s('library-list', 'Open one', 'Tap to read it beside the list. Ask MeO about anything you read.', 'top'),
  ],
  '/connectors': [
    s('connectors-list', 'Where your data comes from', 'Each source, and what has actually arrived. Phone sources connect in the MeO phone app.'),
    s('connectors-sharing', 'Who sees it', 'Your readings go to your practitioner. Sleep, steps and meals stay off until you turn sharing on.', 'top'),
  ],
};
