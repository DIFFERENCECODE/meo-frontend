'use client';

/**
 * Brief (handoff v2, tab 1): a narrative document with no controls.
 *
 * What happened since the plan was agreed, written in code from the stored
 * record (no model call, so nothing in it is inferred), then the questions
 * only the practitioner can ask, the patient's own words, and the plan line by
 * line. Numbers are judged in Review and laid out over time in Between
 * consultations; the Brief points there instead of repeating them, so each
 * fact has one home. The aside says where the facts came from, who the
 * patient is, and what the data can't tell.
 */

import React from 'react';
import Link from 'next/link';
import { Diamond, Screen, T, firstName, useAuthed, usePatient } from '../../ui';
import { ProfileToggle } from '../../ProfileCard';
import { usePractitioner } from '../../practitioner-context';
import { useRecord } from '../../BriefVisuals';
import {
  CantTellCard, JudgementCard, PatientAsk, PatientHeader, ProvenanceCard, VERDICT, fmtDay, plans, useBetween, usePatientId, type Note,
} from './shared';
import { dayRange, iso, judge, judgeScore } from './v2';

const UNSEEN = ['no_data', 'not_shared', 'unavailable', 'not_measurable', 'too_early'];
const TOPIC = /dinner|supper|breakfast|lunch|snack|sleep|bed|steps?|walk/i;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const h3: React.CSSProperties = { fontSize: 18, fontWeight: 800, margin: '40px 0 12px' };

/** Longest stretch since the plan with nothing recorded on any line. */
function quietStretch(lines: Note[]): { days: number; from: string } | null {
  const start = lines.map((l) => l.created_at.slice(0, 10)).sort()[0];
  if (!start) return null;
  const marked = new Set(lines.flatMap((l) => Object.keys(l.progress?.marks ?? {})));
  const markFrom = lines.map((l) => l.progress?.marks_from).filter(Boolean).sort()[0] as string | undefined;
  let best: { days: number; from: string } | null = null;
  let run: string[] = [];
  const today = iso(new Date());
  for (const d of dayRange(markFrom && markFrom > start ? markFrom : start, today)) {
    if (marked.has(d) || d === today) {
      if (run.length && (!best || run.length > best.days)) best = { days: run.length, from: run[0] };
      run = [];
    } else run.push(d);
  }
  return best && best.days >= 14 ? best : null;
}

export default function BriefPage() {
  const id = usePatientId();
  const patient = usePatient(id);
  const name = firstName(patient.data?.patient_name);
  const nm = name === 'them' ? 'They' : name;
  const between = useBetween(id);
  const record = useRecord(id);
  const { settings } = usePractitioner();
  const decisions = useAuthed<Record<string, { choice: string }>>(id ? `/api/practitioner/decisions/${encodeURIComponent(id)}` : null);
  const b = between.data;
  const lines = plans(b);
  const byDate = Array.from(new Set(lines.map((l) => l.created_at.slice(0, 10)))).sort();
  const start = byDate[0];
  const writtenAt = between.data ? new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null;

  // ── The lead paragraph, sentence by sentence, each from a stored fact ──
  const lead: React.ReactNode[] = [];
  if (!start) {
    lead.push(`${nm} has no plan with you yet, so there is nothing to hold the record against. `);
  } else {
    lead.push(`${nm} agreed a plan with you on ${fmtDay(start)}${byDate.length > 1 ? ` and added to it on ${list(byDate.slice(1).map(fmtDay))}` : ''}. `);
    const seen = lines.filter((l) => !UNSEEN.includes(l.progress?.status ?? 'no_data'));
    lead.push(`Of ${lines.length === 1 ? 'that line' : `the ${lines.length} lines`}, ${seen.length === 0 ? 'none has' : seen.length === lines.length ? 'all have' : `${seen.length === 1 ? 'only one has' : `only ${seen.length} have`}`} any record in the last two weeks. `);
    const readings = (b?.readings ?? []).filter((r) => r.date && r.date.slice(0, 10) >= start && r.kind === 'panel');
    const rl = lines.find((l) => l.source === 'readings');
    if (readings.length || rl) {
      lead.push(<React.Fragment key="r">There {readings.length === 1 ? 'is' : 'are'} <b style={{ color: T.lime }}>{readings.length || 'no'} lipid reading{readings.length === 1 ? '' : 's'}</b> since then{readings.length ? ` (latest ${fmtDay(readings[0].date)})` : ''}. </React.Fragment>);
    }
    const meal = lines.find((l) => l.source === 'meals' && l.progress?.expected != null && !UNSEEN.includes(l.progress.status));
    if (meal?.progress) {
      lead.push(<React.Fragment key="m">For “{meal.body}”, <b style={{ color: T.lime }}>{meal.progress.qualifying_days ?? 0} of {meal.progress.expected}</b> in the last two weeks. </React.Fragment>);
    }
    const q = quietStretch(lines);
    if (q) lead.push(`${nm} went quiet for ${q.days} days from ${fmtDay(q.from)}. `);
    const blind = Array.from(new Set(lines.filter((l) => /sleep|steps/.test(l.source || '') && UNSEEN.includes(l.progress?.status ?? 'no_data')).map((l) => (l.source === 'sleep' ? 'Sleep' : 'Steps'))));
    if (blind.length) lead.push(`${list(blind)} ${blind.length === 1 ? 'has' : 'have'} nothing recorded, which is not the same as not done.`);
  }

  // ── What Review holds, named, not repeated ──
  const judged = [
    ...(record.data?.meterbolic ?? []).filter((s) => s.points.length).map((s) => judge(s, settings?.rules)),
    judgeScore(record.data?.scores ?? [], settings?.rules),
  ].filter((j): j is NonNullable<typeof j> => !!j && j.opts.length > 0 && !decisions.data?.[j.key]);

  // ── Questions only the practitioner can ask, each from a gap in the record ──
  const questions: string[] = [];
  for (const l of lines.filter((x) => /sleep|steps/.test(x.source || '') && UNSEEN.includes(x.progress?.status ?? 'no_data'))) {
    questions.push(`Is “${l.body}” happening? ${l.source === 'sleep' ? 'Sleep' : 'Step data'} isn’t reaching MeO, and nothing has been typed.`);
  }
  const topics = new Map<string, Note[]>();
  for (const l of lines) { const t = l.body.match(TOPIC)?.[0]?.toLowerCase().replace(/s$/, ''); if (t) topics.set(`${l.source}:${t}`, [...(topics.get(`${l.source}:${t}`) ?? []), l]); }
  for (const [k, ls] of topics) if (ls.length > 1) questions.push(`Which ${k.split(':')[1]} line does ${name === 'them' ? 'they' : name} actually follow? ${ls.length} overlap (${ls.map((l) => `“${l.body}”`).join(', ')}).`);
  const q = quietStretch(lines);
  if (q) questions.push(`What happened in the ${q.days} quiet days from ${fmtDay(q.from)}? MeO can see that ${name === 'them' ? 'they' : name} went silent, not why.`);
  if (!questions.length) questions.push(`How does ${name === 'them' ? 'the patient' : name} feel about the plan? The record shows what happened, not how it felt.`);

  const words = (b?.commitments ?? []).filter((c) => c.commitment);

  return (
    <Screen header={<PatientHeader id={id} title="Brief" sub={(n) => `${n} · what happened since the plan`} />}
      ask={<PatientAsk id={id} example="what changed after the last session?" />}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,300px),1fr))', gap: 40, alignItems: 'start' }}>
        <article style={{ maxWidth: 700 }} data-tour="brief-lead">
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: T.lime }}>BRIEF · WHAT HAPPENED{start ? ` SINCE ${fmtDay(start).toUpperCase()}` : ''}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: T.agent, marginTop: 8 }}><Diamond size={7} />Written by MeO from the record{writtenAt ? ` at ${writtenAt}` : ''}. No value was inferred by a model.</div>
          {between.loading && !b ? (
            <p style={{ fontSize: 17, color: T.muted, marginTop: 22 }}>Reading the record…</p>
          ) : (
            <>
              <p style={{ fontSize: 23, lineHeight: 1.5, fontWeight: 500, letterSpacing: '-0.01em', margin: '22px 0 0', textWrap: 'pretty' }}>{lead}</p>
              <p style={{ fontSize: 17, lineHeight: 1.65, color: T.muted, margin: '18px 0 0', textWrap: 'pretty' }}>
                {judged.length ? `${judged.length === 1 ? 'One number' : `${judged.length} numbers`} tripped your rules. They are judged in Review, not here. ` : 'Nothing is waiting on your rules in Review. '}
                The weeks since the plan, bloods beside lifestyle, are laid out in <Link href={`/clinician/patients/${id}/between`} style={{ color: T.lime, textDecoration: 'none' }}>Between consultations</Link>.
              </p>
              {judged.length > 0 && (
                <Link href={`/clinician/patients/${id}/review`} className="mc-press"
                  style={{ marginTop: 16, border: `1px solid ${T.lineHi}`, background: T.card, color: T.text, borderRadius: 14, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14, textDecoration: 'none' }}>
                  <span style={{ width: 24, height: 24, borderRadius: 7, background: T.cardHi, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, color: T.muted, flex: 'none' }}>2</span>
                  <span style={{ flex: 1 }}><b>Review</b><span style={{ color: T.muted }}> · {judged.length} marker{judged.length === 1 ? ' needs' : 's need'} your call: {list(judged.map((j) => j.name.toLowerCase().replace('biological age score', 'Biological Age Score')))}</span></span>
                  <span style={{ color: T.lime, fontWeight: 700 }}>Open →</span>
                </Link>
              )}

              <h3 style={h3} data-tour="brief-questions">Questions only you can ask</h3>
              <ol style={{ margin: 0, paddingLeft: 22, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 17, lineHeight: 1.55 }}>
                {questions.map((x) => <li key={x}>{x}</li>)}
              </ol>

              <h3 style={h3}>In {name === 'them' ? 'their' : `${name}’s`} own words</h3>
              {words.length === 0 ? (
                <div style={{ fontSize: 15, color: T.muted }}>Nothing committed to the coach yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {words.slice(0, 4).map((c, i) => (
                    <blockquote key={i} style={{ margin: 0, padding: '0 0 0 18px', borderLeft: `2px solid ${T.lineHi}` }}>
                      <div style={{ fontSize: 17, fontStyle: 'italic', fontWeight: 500 }}>“{c.commitment}”</div>
                      <div style={{ fontSize: 13, color: T.dim, marginTop: 4 }}>To the coach{c.committed_at || c.created_at ? `, ${fmtDay(c.committed_at || c.created_at)}` : ''}{c.timeframe ? ` · ${c.timeframe}` : ''} · {c.followed_up ? 'followed up' : 'still open'}</div>
                    </blockquote>
                  ))}
                </div>
              )}

              <h3 style={h3}>Your plan since last time</h3>
              {lines.length === 0 ? (
                <div style={{ fontSize: 15, color: T.muted }}>No plan lines yet. Set them in <Link href={`/clinician/patients/${id}/after`} style={{ color: T.lime, textDecoration: 'none' }}>After the session</Link>.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', fontSize: 15 }}>
                  {lines.map((l) => {
                    const v = VERDICT[l.progress?.status ?? ''] ?? VERDICT.unavailable;
                    const seen = !UNSEEN.includes(l.progress?.status ?? 'no_data');
                    return (
                      <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: `1px solid ${T.line}` }}>
                        <span>{l.body}{l.target ? `, ${l.target}` : ''}</span>
                        <span style={{ color: seen ? v.color : T.dim, fontWeight: seen ? 700 : 400, textAlign: 'right' }}>{l.progress?.summary || v.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              <Link href={`/clinician/patients/${id}/between`} style={{ display: 'inline-block', marginTop: 14, color: T.lime, fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>See every day and event in order, in Between consultations →</Link>
            </>
          )}
        </article>
        <aside data-tour="brief-aside" style={{ display: 'flex', flexDirection: 'column', gap: 16, position: 'sticky', top: 24 }}>
          <ProvenanceCard between={b} />
          <ProfileToggle patientId={id} />
          <CantTellCard between={b} name={name === 'them' ? 'they' : name} />
          <JudgementCard />
        </aside>
      </div>
    </Screen>
  );
}
