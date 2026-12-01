'use client';

/**
 * After the session (handoff v2, tab 4): what goes back into the record.
 *
 * Left: the practitioner's note (sent verbatim, under their name; MeO never
 * writes or edits it), every plan line with Keep / Drop, lines proposed by
 * voice waiting for Accept / Discard, and a row to add a line with what checks
 * it. Right: what MeO will do once it is sent, computed from the lines, with
 * the lines it can't check yet in amber.
 *
 * Overlaps ("MeO noticed") are found in code: two kept lines checked from the
 * same source about the same habit. The practitioner decides; nothing merges.
 */

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/app/lib/auth';
import { Diamond, Dot, Screen, T, firstName, useAuthed, usePatient } from '../../../ui';
import { readProposed, writeProposed, type Proposed } from '../../../proposed';
import { usePanel } from '../../../panel-context';
import { usePractitioner } from '../../../practitioner-context';
import { PatientHeader, fmtDay, usePatientId, type Note } from '../shared';

type Src = 'meals' | 'steps' | 'sleep' | 'readings' | 'none';
interface Line { key: string; text: string; freq: string; src: Src; set: string; st: 'keep' | 'drop' | 'proposed' | 'new'; noteId?: number; from?: string }
interface Life { nutrition: { status: string }; activity: { status: string; daily?: { sleep_hours: number | null; steps: number | null }[] } }

const SRC: [Src, string][] = [['meals', 'food log'], ['steps', 'step data'], ['sleep', 'sleep data'], ['readings', 'meter'], ['none', 'not checked automatically']];
const SRC_LABEL = Object.fromEntries(SRC) as Record<Src, string>;
const TOPIC = /dinner|supper|breakfast|lunch|snack|sleep|bed|steps?|walk|reading|test/i;
const card: React.CSSProperties = { background: T.card, border: `1px solid ${T.line}`, borderRadius: 16, padding: '20px 22px' };
const field: React.CSSProperties = { background: 'var(--pp-field)', border: `1px solid ${T.lineHi}`, borderRadius: 10, color: T.text, padding: '10px 12px', fontSize: 14, outline: 'none', minWidth: 0, fontFamily: 'inherit' };

function overlaps(l: Line, all: Line[]): string | null {
  if (l.st === 'drop') return null;
  const topic = l.text.match(TOPIC)?.[0]?.toLowerCase().replace(/s$/, '');
  if (!topic) return null;
  const same = all.filter((o) => o.key !== l.key && o.st !== 'drop' && o.src === l.src && o.text.match(TOPIC)?.[0]?.toLowerCase().replace(/s$/, '') === topic);
  if (!same.length) return null;
  return `Overlaps with ${same.map((o) => `“${o.text}”`).join(' and ')}. Your call.`;
}

export default function AfterPage() {
  const id = usePatientId();
  const patient = usePatient(id);
  const name = firstName(patient.data?.patient_name);
  const who = name === 'them' ? 'them' : name;
  const notes = useAuthed<Note[]>(id ? `/api/clinician/${encodeURIComponent(id)}/notes` : null);
  const life = useAuthed<Life>(id ? `/api/clinician/${encodeURIComponent(id)}/lifestyle?days=14` : null);
  const { reload: reloadPanel } = usePanel();
  const { settings } = usePractitioner();
  const decisions = useAuthed<Record<string, { choice: string }>>(id ? `/api/practitioner/decisions/${encodeURIComponent(id)}` : null);
  const agenda = Object.entries(decisions.data ?? {}).filter(([m, d]) => m !== 'panel' && d.choice === 'Discuss at session').map(([m]) => m);

  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [nlText, setNlText] = useState('');
  const [nlFreq, setNlFreq] = useState('');
  const [nlSrc, setNlSrc] = useState<Src>('meals');
  const [sending, setSending] = useState(false);
  const [sentAt, setSentAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Existing plan lines (Keep by default) plus voice proposals waiting for a call.
  useEffect(() => {
    if (!notes.data || !id) return;
    const existing: Line[] = notes.data.filter((n) => n.kind === 'plan').map((n) => ({
      key: `n${n.id}`, noteId: n.id, text: n.body, freq: n.target || '', src: (n.source || 'none') as Src, set: fmtDay(n.created_at), st: 'keep',
    }));
    const prop: Line[] = readProposed(id).map((p: Proposed) => ({
      key: `p${p.key}`, text: p.body, freq: p.target || '', src: (p.source || 'none') as Src, set: 'today', st: 'proposed', from: 'From your voice note',
    }));
    setLines((cur) => [...existing, ...prop, ...cur.filter((l) => l.st === 'new')]);
  }, [notes.data, id]);

  const setSt = (key: string, st: Line['st']) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, st } : l)));
  const discardProposed = (l: Line) => {
    setLines((ls) => ls.filter((x) => x.key !== l.key));
    writeProposed(id, readProposed(id).filter((p) => `p${p.key}` !== l.key));
  };
  const addLine = () => {
    if (!nlText.trim()) return;
    setLines((ls) => [...ls, { key: `x${Date.now()}`, text: nlText.trim(), freq: nlFreq.trim(), src: nlSrc, set: 'today', st: 'new' }]);
    setNlText(''); setNlFreq('');
  };

  const sleepOn = (life.data?.activity.daily ?? []).some((d) => d.sleep_hours != null);
  const stepsOn = (life.data?.activity.daily ?? []).some((d) => d.steps != null);
  const shared = life.data ? life.data.nutrition.status !== 'not_shared' : true;
  const willDo = useMemo(() => {
    const kept = lines.filter((l) => l.st === 'keep' || l.st === 'new');
    const out: { t: string; amber?: boolean }[] = kept.map((l) => {
      const f = l.freq ? ` (${l.freq})` : '';
      if (l.src === 'none') return { t: `Show “${l.text}” on ${who === 'them' ? 'their' : `${who}’s`} plan. Nothing checks it, so MeO won’t count it.`, amber: true };
      if (!shared && l.src !== 'readings') return { t: `Can’t check “${l.text}” yet: ${who} hasn’t shared lifestyle data with you.`, amber: true };
      if (l.src === 'sleep' && !sleepOn) return { t: `Can’t check “${l.text}” yet: sleep isn’t connected. It shows, uncounted, until it is.`, amber: true };
      if (l.src === 'steps' && !stepsOn) return { t: `Can’t check “${l.text}” yet: no step data has arrived. It shows, uncounted, until it does.`, amber: true };
      return { t: `Check “${l.text}”${f} from ${who === 'them' ? 'their' : 'the'} ${SRC_LABEL[l.src]}.` };
    });
    if (kept.length) {
      out.push({ t: `Nudge ${who} when a line goes quiet, under your reminder rules.` });
      out.push({ t: `Move ${who} up your panel if a line is well short for ${settings?.rules.short.n ?? 14} days.` });
      out.push({ t: `Explain the lines in ${who === 'them' ? 'their' : 'the'} assistant, in your words. Never change one.` });
    }
    return out;
  }, [lines, who, sleepOn, stepsOn, shared, settings]);

  const toSend = lines.filter((l) => l.st === 'new');
  const toDrop = lines.filter((l) => l.st === 'drop' && l.noteId);
  const pendingProposals = lines.filter((l) => l.st === 'proposed').length;
  const canSend = note.trim().length > 0 && !sending;

  const send = async () => {
    setSending(true); setError(null);
    try {
      const post = async (payload: object) => {
        const r = await apiFetch(`/api/clinician/${id}/note`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.detail || `The record refused it (${r.status}).`); }
      };
      await post({ body: note.trim(), kind: 'note' });
      for (const l of toSend) await post({ body: l.text, kind: 'plan', target: l.freq || null, source: l.src });
      for (const l of toDrop) {
        const r = await apiFetch(`/api/practitioner/notes/${encodeURIComponent(id)}/${l.noteId}/drop`, { method: 'POST' });
        if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(`“${l.text}”: ${d.detail || 'couldn’t be dropped'}`); }
      }
      // Accepted proposals were sent as new lines; clear them from the voice queue.
      writeProposed(id, readProposed(id).filter((p) => !lines.some((l) => l.key === `p${p.key}` && l.st === 'new')));
      setSentAt(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
      setNote('');
      setLines((ls) => ls.filter((l) => l.st !== 'new' && l.st !== 'drop'));
      notes.reload();
      reloadPanel();
    } catch (e) {
      setError(`${(e as Error).message} Anything before that point was sent; check the record before trying again.`);
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen header={<PatientHeader id={id} title="After the session" sub={(nm) => `${nm} · what goes back into their record`} />}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))', gap: 32, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: T.lime }}>AFTER THE SESSION · WHAT GOES BACK INTO {who === 'them' ? 'THEIR' : `${who.toUpperCase()}’S`} RECORD</div>
            <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.01em', marginTop: 8 }}>Your words, and the lines MeO will hold {who} to</div>
          </div>

          <section style={card} data-tour="after-note">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: T.lime }}><Dot size={8} />YOUR NOTE TO {who.toUpperCase()}</div>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} aria-label={`Your note to ${who}`}
              placeholder={`In your words. ${who === 'them' ? 'They see' : `${who} sees`} it exactly as written, with your name on it. MeO doesn't write or edit this.`}
              style={{ ...field, width: '100%', boxSizing: 'border-box', minHeight: 120, marginTop: 12, borderRadius: 12, padding: '14px 16px', fontSize: 16, lineHeight: 1.55, resize: 'vertical' }} />
          </section>

          <section style={card} data-tour="after-lines">
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: T.dim }}>PLAN LINES</div>
            <div style={{ fontSize: 14, color: T.muted, marginTop: 4 }}>One line per habit, each with what checks it so the line can report how it’s going.</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
              {notes.loading && !notes.data && <div style={{ color: T.muted, fontSize: 14 }}>Reading the plan…</div>}
              {notes.data && lines.length === 0 && <div style={{ color: T.muted, fontSize: 14 }}>No plan lines yet. Add the first below.</div>}
              {lines.map((l) => {
                const flag = overlaps(l, lines);
                const proposed = l.st === 'proposed';
                const dropped = l.st === 'drop';
                return (
                  <div key={l.key} className="mc-enter" style={{ border: proposed ? `1px dashed ${T.lime}` : `1px solid ${T.line}`, borderRadius: 12, padding: '12px 14px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 12, alignItems: 'center' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, color: dropped ? T.dim : T.text, textDecoration: dropped ? 'line-through' : 'none' }}>{l.text}{l.freq && <span style={{ fontWeight: 500, color: T.muted }}> · {l.freq}</span>}</div>
                        <div style={{ fontSize: 12, color: T.dim, marginTop: 2 }}>checked from {SRC_LABEL[l.src]} · {l.st === 'new' ? 'new, sends with your note' : `set ${l.set}`}</div>
                      </div>
                      {proposed ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button className="mc-press" onClick={() => setSt(l.key, 'new')} style={{ border: 0, borderRadius: 999, padding: '7px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer', background: T.lime, color: T.ink, fontFamily: 'inherit' }}>Accept</button>
                          <button className="mc-press" onClick={() => discardProposed(l)} style={{ border: `1px solid ${T.lineHi}`, borderRadius: 999, padding: '7px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer', background: 'transparent', color: T.text, fontFamily: 'inherit' }}>Discard</button>
                        </div>
                      ) : (
                        <div role="radiogroup" aria-label={`${l.text}: keep or drop`} style={{ display: 'flex', gap: 3, padding: 3, border: `1px solid ${T.line}`, borderRadius: 999 }}>
                          {(['keep', 'drop'] as const).map((k) => {
                            const on = k === 'keep' ? !dropped : dropped;
                            return (
                              <button key={k} role="radio" aria-checked={on} onClick={() => (l.st === 'new' && k === 'drop' ? setLines((ls) => ls.filter((x) => x.key !== l.key)) : setSt(l.key, k === 'keep' ? (l.noteId ? 'keep' : 'new') : 'drop'))}
                                style={{ border: 0, borderRadius: 999, padding: '5px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: on ? (k === 'keep' ? T.lime : T.warnSoft) : 'transparent', color: on ? (k === 'keep' ? T.ink : T.orange) : T.muted }}>
                                {k === 'keep' ? 'Keep' : 'Drop'}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    {proposed && <div style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 12, color: T.lime, marginTop: 6 }}><Dot size={7} />Proposed · {l.from} · waiting for you</div>}
                    {flag && <div style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 12, color: T.agent, marginTop: 6 }}><Diamond size={6} />MeO noticed: {flag}</div>}
                  </div>
                );
              })}
            </div>
            <div data-tour="after-add" style={{ borderTop: `1px solid ${T.line}`, marginTop: 16, paddingTop: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,1fr) auto', gap: 8 }}>
                <input value={nlText} onChange={(e) => setNlText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLine()} placeholder="New line, e.g. Dinner before 21:00" aria-label="New plan line" style={field} />
                <input value={nlFreq} onChange={(e) => setNlFreq(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLine()} placeholder="4 nights a week" aria-label="How often" style={field} />
                <button className="mc-press" onClick={addLine} disabled={!nlText.trim()} style={{ border: `1px solid ${T.lime}`, background: 'transparent', color: T.lime, borderRadius: 10, padding: '0 16px', fontWeight: 800, fontSize: 13, cursor: nlText.trim() ? 'pointer' : 'default', opacity: nlText.trim() ? 1 : 0.6, fontFamily: 'inherit' }}>+ Add line</button>
              </div>
              <div role="radiogroup" aria-label="Checked from" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                {SRC.map(([k, l]) => (
                  <button key={k} role="radio" aria-checked={nlSrc === k} className="mc-press" onClick={() => setNlSrc(k)}
                    style={{ border: `1px solid ${nlSrc === k ? T.lime : T.lineHi}`, background: nlSrc === k ? T.lime : 'transparent', color: nlSrc === k ? T.ink : T.text, borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                    {k === 'none' ? l : `checked from ${l}`}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            {sentAt && !note ? (
              <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700 }}><Dot size={10} />Sent by you at {sentAt}, under your name. MeO has taken it from here.</div>
            ) : (
              <>
                <button className="mc-press" onClick={send} disabled={!canSend}
                  style={{ border: 0, borderRadius: 999, padding: '14px 24px', fontSize: 15, fontWeight: 800, fontFamily: 'inherit', background: canSend ? T.lime : T.cardHi, color: canSend ? T.ink : T.dim, cursor: canSend ? 'pointer' : 'default' }}>
                  {sending ? 'Sending…' : `Send to ${who === 'them' ? 'their' : `${who}’s`} record`}
                </button>
                <span style={{ fontSize: 13, color: T.muted }}>
                  {!note.trim() ? 'Write your note first. It goes out exactly as written, under your name.'
                    : `Your note${toSend.length ? `, ${toSend.length} new line${toSend.length === 1 ? '' : 's'}` : ''}${toDrop.length ? `, ${toDrop.length} dropped` : ''}.${pendingProposals ? ` ${pendingProposals} proposal${pendingProposals === 1 ? '' : 's'} not accepted won’t be sent.` : ''}`}
                </span>
              </>
            )}
            {error && <span role="alert" style={{ fontSize: 13, color: T.orange, flexBasis: '100%' }}>{error}</span>}
          </div>
        </div>

        <aside data-tour="after-willdo" style={{ background: T.agentSoft, border: `1px solid ${T.line}`, borderRadius: 16, padding: '20px 22px', position: 'sticky', top: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: T.agent }}><Diamond size={8} />{sentAt ? 'MEO IS NOW' : 'WHEN YOU SEND, MEO WILL'}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
            {willDo.length === 0 && <div style={{ fontSize: 14, color: T.muted }}>Pass your note on, exactly as written. With no plan lines, there is nothing to check.</div>}
            {willDo.map((w) => (
              <div key={w.t} style={{ display: 'grid', gridTemplateColumns: '12px minmax(0,1fr)', gap: 10, fontSize: 14, lineHeight: 1.5 }}>
                <span style={{ width: 6, height: 6, marginTop: 8, transform: 'rotate(45deg)', background: w.amber ? T.amber : T.agent }} />
                <span style={{ color: T.text }}>{w.t}</span>
              </div>
            ))}
          </div>
          {agenda.length > 0 && (
            <div style={{ borderTop: `1px solid ${T.line}`, marginTop: 16, paddingTop: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: T.lime, display: 'flex', alignItems: 'center', gap: 8 }}><Dot size={7} />ON YOUR AGENDA, FROM REVIEW</div>
              {agenda.map((m) => <div key={m} style={{ fontSize: 14, marginTop: 6 }}>{m}: discuss</div>)}
            </div>
          )}
          <div style={{ borderTop: `1px solid ${T.line}`, marginTop: 16, paddingTop: 14, fontSize: 14, color: T.muted }}>
            Any change to a line is yours to make. {who === 'them' ? 'Their' : `${who}’s`} assistant explains lines and never edits them.
          </div>
          <Link href={`/clinician/patients/${id}/between#bloods`} style={{ display: 'inline-block', marginTop: 12, color: T.lime, fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>Before you set lines: their bloods beside lifestyle →</Link>
        </aside>
      </div>
    </Screen>
  );
}
