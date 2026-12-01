'use client';

/**
 * Library, patient v2 (handoff screen 5). MeO's own guides to the app's
 * conventions, plus the reading list. The handoff's "from Dr Sen" articles
 * are not included: they would put words in a practitioner's mouth that they
 * never wrote. Practitioner-written articles come when practitioners can
 * publish them.
 */

import React, { useState } from 'react';
import { C, Glyph, Page, drName, usePractitioner } from './kit';

interface Article { id: string; src: 'MEO GUIDE' | 'READING'; mins: string; title: string; blurb: string; body?: string[]; pdf?: string; author?: string }

const ARTICLES = (dr: string): Article[] => [
  { id: 'fasted', src: 'MEO GUIDE', mins: '3 min read', title: 'Taking a good fasted reading', blurb: 'Eight to twelve hours without food, warm hands, the second drop. Small things that make your numbers comparable.',
    body: ['Fasted means nothing but water for about 8 to 12 hours. Most people take it before breakfast.', 'Wash your hands in warm water and let them hang down for a moment. Use the side of your fingertip, wipe away the first drop and use the second.', `If a number looks very unusual, MeO holds it for ${dr} to check rather than putting it straight on your charts. Retaking is always fine.`] },
  { id: 'trends', src: 'MEO GUIDE', mins: '2 min read', title: 'Reading your Trends page', blurb: 'Optimal ranges, dotted lines and the shaded weeks, explained.',
    body: ['Each marker has its own chart and its own optimal range, shaded in green.', 'A dotted line along the bottom of a chart means nothing was recorded that week. It never means zero, and it never means you didn’t do it.', 'Tap a reading and the 4 weeks before it are shaded across every chart, so you can see what was happening then. Seeing two things side by side doesn’t mean one caused the other.'] },
  { id: 'waiting', src: 'MEO GUIDE', mins: '1 min read', title: `What “waiting for ${dr}” means`, blurb: 'Why MeO sometimes holds a number back.',
    body: ['Home meters occasionally give a number far outside what they usually read. When that happens, MeO keeps it off your charts and your score and asks for it to be checked.', `You haven’t done anything wrong. ${dr} may ask you to retake it, or may confirm it.`] },
  { id: 'thin-guide', src: 'READING', mins: 'Book', author: 'Marina Young', title: 'The Thin Guide to Fat', blurb: 'Why weight isn’t the whole story: visceral fat, “thin outside, fat inside”, and what the Biological Age Score shows that BMI can’t.', pdf: '/docs/TheThinGuideToFat_MarinaYoung_book.pdf#toolbar=0&navpanes=0' },
];

export function LibraryV2() {
  const pr = usePractitioner();
  const dr = drName(pr.data?.practitioner?.name);
  const all = ARTICLES(dr);
  const [tab, setTab] = useState<'guides' | 'reading' | 'all'>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [read, setRead] = useState<Record<string, boolean>>({});
  const list = all.filter((a) => tab === 'all' || (tab === 'guides' ? a.src === 'MEO GUIDE' : a.src === 'READING'));
  const art = all.find((a) => a.id === openId);
  const open = (id: string) => { setOpenId(id); setRead((r) => ({ ...r, [id]: true })); };

  return (
    <Page title="Library" sub="Short guides to how MeO works, and longer reading. Ask MeO about anything in here.">
      <div data-tour="library-tabs" style={{ display: 'flex', gap: 4, padding: 4, border: `1px solid ${C.ctl}`, borderRadius: 999, width: 'max-content', marginTop: -16 }}>
        {([['all', `All · ${all.length}`], ['guides', `Guides · ${all.filter((a) => a.src === 'MEO GUIDE').length}`], ['reading', `Reading · ${all.filter((a) => a.src === 'READING').length}`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className="v2-press"
            style={{ border: 'none', borderRadius: 999, padding: '9px 16px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', background: tab === k ? C.limeTint : 'transparent', color: tab === k ? C.lime : C.mut }}>{l}</button>
        ))}
      </div>
      <div className="v2-2col" style={{ gridTemplateColumns: art ? 'minmax(0,1fr) minmax(0,1.2fr)' : 'minmax(0,1fr)' }}>
        <section data-tour="library-list" style={{ display: art ? undefined : 'block' }} className={art ? 'v2-lib-list' : ''}>
          {list.map((a) => (
            <button key={a.id} onClick={() => open(a.id)}
              style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 6, padding: '18px 0', border: 'none', borderTop: `1px solid ${C.rule}`, background: 'transparent', color: C.ink, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
              <span style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12, fontWeight: 600, letterSpacing: '0.12em' }}>
                <span style={{ color: a.src === 'MEO GUIDE' ? C.teal : C.clinic }}>{a.src}{a.author ? ` · ${a.author.toUpperCase()}` : ''}</span>
                <span style={{ color: C.faint }}>{a.mins}</span>
                {!read[a.id] && <Glyph kind="todo" size={7} />}
              </span>
              <span style={{ fontSize: 18, fontWeight: 600, color: openId === a.id ? C.lime : C.ink }}>{a.title}</span>
              <span style={{ fontSize: 14, lineHeight: 1.45, color: C.mut }}>{a.blurb}</span>
            </button>
          ))}
        </section>
        {art && (
          <article className="v2-enter" style={{ position: 'sticky', top: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <button className="v2-link" onClick={() => setOpenId(null)} style={{ alignSelf: 'flex-start' }}>← Library</button>
            <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.12em', color: art.src === 'MEO GUIDE' ? C.teal : C.clinic }}>{art.src}{art.author ? ` · ${art.author.toUpperCase()}` : ''}</span>
            <h2 style={{ margin: 0, fontSize: 28, fontWeight: 600, lineHeight: 1.2 }}>{art.title}</h2>
            {art.body?.map((p) => <p key={p} style={{ margin: 0, fontSize: 17, lineHeight: 1.6, color: C.body }}>{p}</p>)}
            {art.pdf && <iframe src={art.pdf} title={art.title} style={{ width: '100%', height: '70vh', border: `1px solid ${C.rule}`, borderRadius: 12, background: '#fff' }} />}
          </article>
        )}
      </div>
    </Page>
  );
}

export default LibraryV2;
