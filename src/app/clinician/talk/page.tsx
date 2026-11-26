'use client';

/**
 * Talk to MeO (handoff v2 screen 3). Spoken or typed instructions, each
 * leaving a receipt: what MeO heard, what it took that to mean, what it did,
 * and what is waiting for the practitioner.
 *
 * The backend (app/services/practitioner_commands.py) maps words onto a fixed
 * set of commands and never writes clinical content. Reads run at once;
 * anything that reaches a patient or their record waits for a tap here.
 * Two actions finish in this browser because the portal owns their data:
 * "Open draft" puts the line into After the session, and "Add to Bookings"
 * adds the slot to Bookings (no invite is sent).
 */

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiFetch } from '@/app/lib/auth';
import { useVoiceInput } from '@/hooks/useVoiceInput';
import { usePanel } from '../panel-context';
import { usePractitioner } from '../practitioner-context';
import { saveClinicianBooking } from '../store';
import { addProposed } from '../proposed';
import { Diamond, Dot, PageHeader, Screen, T } from '../ui';

interface Wait { text: string; actions: string[] }
interface Receipt {
  id: number; heard: string; via: string; intent: string; kind: 'read' | 'write' | 'decide' | 'refuse' | string;
  status: 'done' | 'pending' | 'resolved'; resolution?: string | null; created_at: string;
  did?: string[]; answer?: string[]; note?: string; wait?: Wait[]; patient_id?: string | null; patient_name?: string;
  action?: { type: string; patient_id?: string; patient_name?: string; body?: string; target?: string | null; source?: string; when?: string };
}

const GROUPS: { title: string; sub: string; say: string[] }[] = [
  { title: 'Find and ask', sub: 'Reads. MeO answers straight away.', say: ['Who hasn’t logged anything in a month?', 'Who is waiting for me?', 'Which readings moved for this patient since the plan started?'] },
  { title: 'Draft and plan', sub: 'Anything that reaches a patient or their record waits for you.', say: ['Ask them to repeat their lipid test, fasted, this week', 'Add a plan line, lights out by eleven, five nights a week, checked from sleep data'] },
  { title: 'Book', sub: 'Drafts a follow-up. It waits for you.', say: ['Book them in for two weeks from now'] },
  { title: 'Decide', sub: 'Your call, spoken. MeO records it.', say: ['Mark triglycerides as discuss at session'] },
  { title: 'Set your rules', sub: 'Drafted, applied when you confirm.', say: ['Bring silent patients to me at four weeks', 'Pause nudges over Christmas', 'Send me any biomarker the first time it’s outside optimal'] },
  { title: 'Out of bounds', sub: 'MeO says no and tells you why.', say: ['Start them on a low dose statin'] },
];

const KIND: Record<string, { label: string; color: string; bg: string }> = {
  done: { label: 'Done', color: 'var(--pp-agent)', bg: 'var(--pp-agent-soft)' },
  waiting: { label: 'Waiting for you', color: 'var(--pp-lime)', bg: 'var(--pp-lime-soft)' },
  byyou: { label: 'Done, by you', color: 'var(--pp-lime)', bg: 'var(--pp-lime-soft)' },
  decide: { label: 'Your decision, carried out', color: 'var(--pp-lime)', bg: 'var(--pp-lime-soft)' },
  refuse: { label: 'Declined', color: 'var(--pp-warn)', bg: 'var(--pp-warn-soft)' },
};

function kindOf(r: Receipt) {
  if (r.kind === 'refuse') return KIND.refuse;
  if (r.kind === 'decide') return KIND.decide;
  if (r.status === 'pending') return KIND.waiting;
  if (r.status === 'resolved') return KIND.byyou;
  return KIND.done;
}

function hhmm(iso: string) {
  const d = new Date(iso.includes('T') || iso.endsWith('Z') ? iso : iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date().toDateString() === d.toDateString();
  return (today ? 'Today ' : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} `) + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** "in two weeks", "tomorrow", "next week", "in 10 days" to a date; two weeks if unclear. */
function whenToDate(when = ''): Date {
  const w = when.toLowerCase();
  const nums: Record<string, number> = { one: 1, a: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10 };
  const m = w.match(/(\d+|one|a|two|three|four|five|six|seven|eight|ten)\s+(day|week|month)/);
  const d = new Date();
  if (/tomorrow/.test(w)) d.setDate(d.getDate() + 1);
  else if (/next week/.test(w)) d.setDate(d.getDate() + 7);
  else if (m) {
    const n = /^\d+$/.test(m[1]) ? +m[1] : nums[m[1]] ?? 2;
    d.setDate(d.getDate() + n * (m[2] === 'day' ? 1 : m[2] === 'week' ? 7 : 30));
  } else d.setDate(d.getDate() + 14);
  return d;
}

function TalkInner() {
  const params = useSearchParams();
  const router = useRouter();
  const ctxId = params?.get('patient') || null;
  const { rows } = usePanel();
  const { reload: reloadSettings } = usePractitioner();
  const ctx = rows.find((r) => r.session_id === ctxId);

  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [fresh, setFresh] = useState<number | null>(null);
  const [phase, setPhase] = useState<'idle' | 'listening' | 'thinking'>('idle');
  const [live, setLive] = useState('');
  const [typed, setTyped] = useState('');
  const [micError, setMicError] = useState('');
  const finalRef = useRef('');

  useEffect(() => {
    apiFetch('/api/practitioner/receipts').then((r) => (r.ok ? r.json() : [])).then((d) => Array.isArray(d) && setReceipts(d)).catch(() => {});
  }, []);

  const run = useCallback(async (text: string, via: 'HEARD' | 'TYPED') => {
    const t = text.trim();
    if (!t) return;
    setPhase('thinking');
    setLive(t);
    try {
      const r = await apiFetch('/api/practitioner/command', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: t, via, patient_id: ctxId }),
      });
      const d = await r.json();
      if (r.ok && d?.id) { setReceipts((rs) => [d, ...rs]); setFresh(d.id); }
      else setMicError(d?.detail || 'MeO couldn’t take that just now. Nothing was done.');
    } catch {
      setMicError('MeO couldn’t be reached. Nothing was done.');
    } finally {
      setPhase('idle');
      setLive('');
    }
  }, [ctxId]);

  const onResult = useCallback((t: string, isFinal: boolean) => {
    if (isFinal) { finalRef.current = `${finalRef.current} ${t}`.trim(); setLive(finalRef.current); }
    else setLive(`${finalRef.current} ${t}`.trim());
  }, []);
  const onError = useCallback((m: string) => {
    setMicError(m === 'voice.permission_denied' ? 'The browser blocked the microphone. Allow it for this site, or type below.'
      : m === 'voice.no_mic' ? 'No microphone found. You can type below.'
      : m === 'voice.network_required' ? 'Dictation needs a connection. You can type below.' : 'The microphone stopped. You can type below.');
    setPhase('idle');
  }, []);
  const voice = useVoiceInput({ onResult, onError, lang: 'en-GB' });

  // When the browser stops listening, what it heard becomes the command.
  const wasListening = useRef(false);
  useEffect(() => {
    if (voice.listening) { wasListening.current = true; setPhase('listening'); return; }
    if (wasListening.current) {
      wasListening.current = false;
      const heard = finalRef.current || live;
      finalRef.current = '';
      if (heard.trim()) run(heard, 'HEARD'); else { setPhase('idle'); setLive(''); }
    }
  }, [voice.listening]); // eslint-disable-line react-hooks/exhaustive-deps

  const mic = useCallback(() => {
    setMicError('');
    if (phase === 'thinking') return;
    if (voice.listening) voice.stop();
    else { finalRef.current = ''; setLive(''); voice.start(); }
  }, [phase, voice]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = ((e.target as HTMLElement)?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'button' || tag === 'a') return;
      if (e.code === 'Space') { e.preventDefault(); mic(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [mic]);

  const resolve = async (r: Receipt, choice: string) => {
    const res = await apiFetch(`/api/practitioner/receipts/${r.id}/resolve`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice }),
    });
    if (!res.ok) return;
    const d: Receipt = await res.json();
    setReceipts((rs) => rs.map((x) => (x.id === d.id ? d : x)));
    const a = r.action;
    if (!a || d.resolution !== choice) return;
    if (choice === 'Apply rule') reloadSettings();
    if (choice === 'Open draft' && a.patient_id) {
      addProposed(a.patient_id, { body: a.body || '', target: a.target ?? null, source: a.source || 'none' });
      router.push(`/clinician/patients/${a.patient_id}/after`);
    }
    if (choice === 'Add to Bookings') {
      const when = whenToDate(a.when);
      saveClinicianBooking({
        patientName: a.patient_name || 'Patient', patientEmail: '', listingTitle: 'Follow-up',
        scheduledDate: when.toISOString().slice(0, 10), scheduledTime: '10:30', price: 0, duration: 30,
        notes: `Held by MeO from your voice command: ${a.when || 'two weeks'}. No invite sent.`,
      });
    }
  };

  const pendingCount = receipts.filter((r) => r.status === 'pending').length;
  const phaseLabel = phase === 'listening' ? 'LISTENING' : phase === 'thinking' ? 'WORKING ON IT' : voice.isSupported ? 'TAP THE MIC, OR PRESS SPACE' : 'TYPE BELOW';
  const liveText = live || (phase === 'idle' ? (voice.isSupported ? '“Who hasn’t logged anything in a month?”' : 'This browser can’t take dictation. Type your instruction below.') : '');

  return (
    <Screen header={<PageHeader title="Talk to MeO" sub={
      <>In context: {ctx ? <b style={{ color: T.text }}>{ctx.name}</b> : 'your panel'}{ctx ? ' and your panel' : ''}. Reads run at once. Anything that reaches a patient or their record waits for you.</>
    } />}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 24, alignItems: 'stretch' }}>
        <section style={{ background: T.card, border: `1px solid ${T.lineHi}`, borderRadius: 22, padding: '30px 30px 26px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.14em', color: T.dim }}>{phaseLabel}</div>
          <div aria-live="polite" style={{ fontSize: 28, lineHeight: 1.3, fontWeight: 600, letterSpacing: '-0.01em', minHeight: 110, display: 'flex', alignItems: 'center', justifyContent: 'center', maxWidth: 620, marginTop: 10, color: live ? T.text : T.dim, textWrap: 'balance' }}>
            {liveText}
          </div>
          <div aria-hidden className={phase === 'listening' ? 'mc-levels on' : 'mc-levels'} style={{ display: 'flex', alignItems: 'center', gap: 4, height: 44, margin: '6px 0 18px' }}>
            {Array.from({ length: 28 }).map((_, i) => (
              <span key={i} style={{ width: 4, height: 44, borderRadius: 2, background: T.lime, transformOrigin: 'center', animationDelay: `${(i * 53) % 700}ms`, ['--peak' as string]: String(0.25 + 0.75 * Math.sin((i / 27) * Math.PI)) }} />
            ))}
          </div>
          <button onClick={mic} disabled={!voice.isSupported || phase === 'thinking'} aria-label={voice.listening ? 'Stop listening' : 'Talk to MeO'} aria-pressed={voice.listening} className={`mc-press ${voice.listening ? 'mc-pulse' : ''}`} data-tour="talk-mic"
            style={{ width: 92, height: 92, borderRadius: '50%', border: `1px solid ${T.lime}`, cursor: voice.isSupported ? 'pointer' : 'default', display: 'flex', alignItems: 'center', justifyContent: 'center', background: voice.listening ? T.lime : T.limeSoft, color: voice.listening ? T.ink : T.lime, opacity: voice.isSupported ? 1 : 0.5, animation: voice.listening ? 'mc-pulse 1.6s infinite' : undefined }}>
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><path d="M12 19v3" />
            </svg>
          </button>
          <div style={{ fontSize: 13, color: micError ? T.orange : T.dim, marginTop: 12 }}>
            {micError || (voice.listening ? 'Tap again to stop early' : 'MeO listens until you pause')}
          </div>
        </section>

        <section style={{ background: T.card, border: `1px solid ${T.line}`, borderRadius: 18, padding: '20px 22px' }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.14em', color: T.dim }}>WHAT YOU CAN SAY</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 14 }}>
            {GROUPS.map((g) => (
              <div key={g.title} style={{ display: 'grid', gridTemplateColumns: '170px minmax(0,1fr)', gap: 14, alignItems: 'start' }}>
                <div><div style={{ fontWeight: 700, fontSize: 14 }}>{g.title}</div><div style={{ fontSize: 12, color: T.dim }}>{g.sub}</div></div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {g.say.map((c) => (
                    <button key={c} className="mc-press" disabled={phase !== 'idle'} onClick={() => run(c, 'TYPED')}
                      style={{ border: `1px solid ${T.lineHi}`, background: 'transparent', color: T.text, borderRadius: 999, padding: '7px 13px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}>
                      “{c}”
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 28 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Receipts</h2>
          {pendingCount > 0 && <span style={{ fontSize: 13, color: T.lime, fontWeight: 700 }}>{pendingCount} waiting for you</span>}
        </div>
        {receipts.length === 0 && (
          <div style={{ border: `1px dashed ${T.lineHi}`, borderRadius: 18, padding: 28, color: T.muted, fontSize: 14 }}>
            Every command leaves a receipt here: what MeO heard, what it took that to mean, what it did, and what is waiting for you. Nothing patient-facing happens without one of your taps.
          </div>
        )}
        {receipts.map((r) => {
          const k = kindOf(r);
          return (
            <article key={r.id} className={r.id === fresh ? 'mc-enter' : undefined} style={{ background: T.card, border: `1px solid ${T.line}`, borderRadius: 18, padding: '18px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 12, color: T.dim }}>{hhmm(r.created_at)}</span>
                <span style={{ flex: 1 }} />
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', borderRadius: 6, padding: '3px 9px', color: k.color, background: k.bg }}>{k.label}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '96px minmax(0,1fr)', gap: '6px 14px', marginTop: 10, fontSize: 14 }}>
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.1em', color: T.dim, paddingTop: 3 }}>{r.via === 'HEARD' ? 'HEARD' : 'TYPED'}</span>
                <span style={{ fontSize: 16, fontStyle: 'italic', fontWeight: 500 }}>“{r.heard}”</span>
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.1em', color: T.dim, paddingTop: 3 }}>TOOK IT AS</span>
                <span style={{ color: T.muted }}>{r.intent}</span>
              </div>
              {!!r.did?.length && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
                  {r.did.map((d, i) => (
                    <div key={i} style={{ display: 'grid', gridTemplateColumns: '14px minmax(0,1fr)', gap: 8, fontSize: 14, color: T.agent }}>
                      <span style={{ paddingTop: 6 }}><Diamond size={7} /></span>{d}
                    </div>
                  ))}
                </div>
              )}
              {!!r.answer?.length && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 10, padding: '12px 14px', borderRadius: 12, background: T.cardHi }}>
                  {r.answer.map((a, i) => <div key={i} style={{ fontSize: 14 }}>{a}</div>)}
                </div>
              )}
              {r.action?.type === 'open' && r.action.patient_id && (
                <Link href={`/clinician/patients/${r.action.patient_id}`} style={{ display: 'inline-block', marginTop: 10, color: T.lime, fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>Open {r.patient_name} →</Link>
              )}
              {r.note && <div style={{ marginTop: 10, fontSize: 14, color: T.orange }}>{r.note}</div>}
              {(r.wait ?? []).map((w, i) => (
                <div key={i} style={{ marginTop: 12, borderTop: `1px solid ${T.line}`, paddingTop: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '14px minmax(0,1fr)', gap: 8, fontSize: 14 }}>
                    <span style={{ paddingTop: 5 }}><Dot /></span><span>{w.text}</span>
                  </div>
                  {r.status === 'pending' ? (
                    <div style={{ display: 'flex', gap: 6, margin: '10px 0 0 22px', flexWrap: 'wrap' }}>
                      {w.actions.map((a, j) => (
                        <button key={a} className="mc-press" onClick={() => resolve(r, a)}
                          style={{ borderRadius: 999, padding: '7px 14px', fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: j === 0 ? T.lime : 'transparent', color: j === 0 ? T.ink : T.text, border: `1px solid ${j === 0 ? T.lime : T.lineHi}` }}>
                          {a}
                        </button>
                      ))}
                    </div>
                  ) : r.resolution ? (
                    <div style={{ margin: '6px 0 0 22px', fontSize: 13, color: T.muted }}><b style={{ color: T.text }}>You:</b> {r.resolution}</div>
                  ) : null}
                </div>
              ))}
            </article>
          );
        })}
      </section>

      <form onSubmit={(e) => { e.preventDefault(); const t = typed; setTyped(''); run(t, 'TYPED'); }}
        style={{ position: 'sticky', bottom: 0, marginTop: 24, display: 'flex', gap: 10, alignItems: 'center', background: 'var(--pp-side)', border: `1px solid ${T.lineHi}`, borderRadius: 999, padding: '8px 8px 8px 22px', boxShadow: 'var(--pp-shadow)' }}>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type to MeO"
          placeholder={`Or type to MeO, e.g. Book ${ctx ? ctx.name?.split(' ')[0] : 'Lech'} a follow-up in two weeks`}
          style={{ flex: 1, minWidth: 0, background: 'transparent', border: 0, outline: 'none', color: T.text, fontSize: 16, padding: '10px 0', fontFamily: 'inherit' }} />
        <span className="mc-hide-md" style={{ fontSize: 12, color: T.dim, whiteSpace: 'nowrap' }}>Enter to send</span>
        <button type="submit" className="mc-press" disabled={!typed.trim() || phase === 'thinking'}
          style={{ border: 0, borderRadius: 999, padding: '11px 20px', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: typed.trim() ? T.lime : T.cardHi, color: typed.trim() ? T.ink : T.dim }}>
          Send
        </button>
      </form>
    </Screen>
  );
}

export default function TalkPage() {
  return <Suspense fallback={null}><TalkInner /></Suspense>;
}
