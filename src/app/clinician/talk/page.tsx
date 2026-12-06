'use client';

/**
 * Talk to MeO (handoff v2 screen 3). Spoken or typed instructions, each
 * leaving a receipt: what MeO heard, what it took that to mean, what it did,
 * and what is waiting for the practitioner.
 *
 * Desk mode (voice agent v1) is a turn-based conversation loop:
 *
 *   idle ──tap──► listening ──pause──► thinking ──► speaking ──► listening …
 *     ▲               │ silence / "that's all" / tap                │ tap = interrupt
 *     └───────────────┴─────────────────────────────────────────────┘
 *
 * Speech to text is AWS Transcribe (London), the reply is written in code by
 * the backend (`say`, the receipt's own words) and spoken by Polly (London).
 * A spoken "yes" only carries out drafts that reach no one (`voice_choice`);
 * anything that reaches a patient still needs a tap.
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
import { Diamond, Dot, PageHeader, Screen, T, firstName } from '../ui';

const END_WORDS = /^\W*(that'?s (all|it)|stop|end|goodbye|bye|thanks,? that'?s (all|it)|thank you,? that'?s (all|it)|we'?re done)\W*$/i;

interface Wait { text: string; actions: string[] }
interface Receipt {
  id: number; heard: string; via: string; intent: string; kind: 'read' | 'write' | 'decide' | 'refuse' | string;
  status: 'done' | 'pending' | 'resolved'; resolution?: string | null; created_at: string;
  did?: string[]; answer?: string[]; note?: string; wait?: Wait[]; patient_id?: string | null; patient_name?: string;
  action?: { type: string; patient_id?: string; patient_name?: string; body?: string; target?: string | null; source?: string; when?: string };
  say?: string; voice_choice?: string | null;
}

/** Example commands, naming the patient in context (or the first on the panel). */
function groups(who: string): { title: string; sub: string; say: string[] }[] {
  return [
    { title: 'Find and ask', sub: 'Reads. MeO answers straight away.', say: ['Who hasn’t logged anything in a month?', 'Who is waiting for me?', `Which readings moved for ${who} since the plan started?`, `What food has ${who} logged, and what were the markers then?`] },
    { title: 'Draft and plan', sub: 'Anything that reaches a patient or their record waits for you.', say: [`Ask ${who} to repeat the lipid test, fasted, this week`, `Add a plan line for ${who}: lights out by eleven, five nights a week, checked from sleep data`] },
    { title: 'Book', sub: 'Drafts a follow-up. It waits for you.', say: [`Book ${who} in for two weeks from now`] },
    { title: 'Decide', sub: 'Your call, spoken. MeO records it.', say: [`Mark ${who}’s triglycerides as discuss at session`] },
    { title: 'Set your rules', sub: 'Drafted, applied when you confirm.', say: ['Bring silent patients to me at four weeks', 'Pause nudges over Christmas', 'Send me any biomarker the first time it’s outside optimal'] },
    { title: 'Out of bounds', sub: 'MeO says no and tells you why.', say: [`Start ${who} on a low dose statin`] },
  ];
}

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

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';

function TalkInner() {
  const params = useSearchParams();
  const router = useRouter();
  const ctxId = params?.get('patient') || null;
  const { rows } = usePanel();
  const { reload: reloadSettings } = usePractitioner();
  const ctx = rows.find((r) => r.session_id === ctxId);

  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [fresh, setFresh] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [conversing, setConversing] = useState(false);
  const [live, setLive] = useState('');
  const [typed, setTyped] = useState('');
  const [micError, setMicError] = useState('');
  const [showSay, setShowSay] = useState(false);
  const [panel, setPanel] = useState(true);
  // Narrow screens start with the receipts tucked away, so the mic has the room.
  useEffect(() => { if (window.innerWidth < 1100) setPanel(false); }, []);

  // Refs the voice loop reads from inside callbacks.
  const convo = useRef(false);
  const confirming = useRef<number | null>(null);
  const heard = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const audioUrl = useRef<string | null>(null);

  useEffect(() => {
    apiFetch('/api/practitioner/receipts').then((r) => (r.ok ? r.json() : [])).then((d) => Array.isArray(d) && setReceipts(d)).catch(() => {});
  }, []);


  const setConvo = (on: boolean) => { convo.current = on; setConversing(on); if (!on) confirming.current = null; };

  const onResultRef = useRef<(t: string) => void>(() => {});
  const onError = useCallback((m: string) => {
    setConvo(false);
    setMicError(m === 'voice.permission_denied' ? 'The browser blocked the microphone. Allow it for this site, or type below.'
      : m === 'voice.no_mic' ? 'No microphone found. You can type below.'
      : m === 'voice.transcribe_failed' ? 'MeO couldn’t transcribe that. Try again, or type below.' : 'The microphone stopped. You can type below.');
  }, []);
  const voice = useVoiceInput({ onResult: (t) => onResultRef.current(t), onError, lang: 'en-GB' });

  const listen = useCallback(() => { heard.current = false; voice.start(); }, [voice]);

  const stopAudio = useCallback(() => {
    try { audio.current?.pause(); } catch {}
    try { window.speechSynthesis?.cancel(); } catch {}
    setSpeaking(false);
  }, []);

  /** Say MeO's reply, then listen again if the conversation is still on. */
  const say = useCallback(async (text: string) => {
    const next = () => { setSpeaking(false); if (convo.current) listen(); };
    if (!text) return next();
    setSpeaking(true);
    try {
      const r = await apiFetch('/api/practitioner/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      if (!r.ok) throw new Error(String(r.status));
      const blob = await r.blob();
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
      audioUrl.current = URL.createObjectURL(blob);
      const a = audio.current ?? (audio.current = new Audio());
      a.src = audioUrl.current;
      a.onended = next;
      a.onerror = next;
      await a.play();
    } catch {
      // Polly unreachable: the browser's own voice, so the loop never stalls.
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'en-GB';
        u.onend = next;
        u.onerror = next;
        window.speechSynthesis.speak(u);
      } catch { next(); }
    }
  }, [listen]);

  const run = useCallback(async (text: string, via: 'VOICE' | 'TYPED') => {
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    setLive(t);
    let reply = '';
    try {
      const r = await apiFetch('/api/practitioner/command', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: t, via, patient_id: ctxId, confirming: via === 'VOICE' ? confirming.current : null }),
      });
      const d: Receipt & { detail?: string } = await r.json();
      if (r.ok && d?.id) {
        setReceipts((rs) => (rs.some((x) => x.id === d.id) ? rs.map((x) => (x.id === d.id ? d : x)) : [d, ...rs]));
        setFresh(d.id);
        confirming.current = d.voice_choice ? d.id : null;
        reply = d.say || '';
        if (d.resolution) await afterResolve(d, d.resolution);
        if (d.action?.type === 'open' && d.action.patient_id && /^Open patient/.test(d.intent)) router.push(`/clinician/patients/${d.action.patient_id}`);
      } else {
        reply = 'I couldn’t take that just now. Nothing was done.';
        setMicError(d?.detail || reply);
      }
    } catch {
      reply = 'I can’t reach MeO just now. Nothing was done.';
      setMicError(reply);
    } finally {
      setBusy(false);
      setLive('');
    }
    if (via === 'VOICE') say(reply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctxId, say]);

  onResultRef.current = (t: string) => {
    heard.current = true;
    if (END_WORDS.test(t)) { setConvo(false); say('OK.'); return; }
    run(t, 'VOICE');
  };

  // Nothing said before the mic closed: the conversation ends quietly.
  useEffect(() => {
    if (!voice.listening && !voice.transcribing && convo.current && !heard.current && !busy && !speaking) setConvo(false);
  }, [voice.listening, voice.transcribing, busy, speaking]);

  const phase: Phase = voice.listening ? 'listening' : speaking ? 'speaking' : (busy || voice.transcribing) ? 'thinking' : 'idle';

  /** The one button: start, interrupt MeO, or end the conversation. */
  const mic = useCallback(() => {
    setMicError('');
    if (phase === 'speaking') { stopAudio(); listen(); return; }
    if (phase === 'listening') { setConvo(false); voice.stop(); return; }
    if (phase === 'thinking') return;
    setConvo(true);
    listen();
  }, [phase, stopAudio, listen, voice]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = ((e.target as HTMLElement)?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'button' || tag === 'a') return;
      if (e.code === 'Space') { e.preventDefault(); mic(); }
      if (e.code === 'Escape') { setConvo(false); stopAudio(); voice.stop(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [mic, stopAudio, voice]);

  useEffect(() => () => { convo.current = false; stopAudio(); if (audioUrl.current) URL.revokeObjectURL(audioUrl.current); }, [stopAudio]);

  /** Portal-side half of a resolution: the draft and Bookings live here. */
  const afterResolve = async (r: Receipt, choice: string) => {
    const a = r.action;
    if (!a) return;
    if (choice === 'Apply rule') reloadSettings();
    if (choice === 'Open draft' && a.patient_id) {
      addProposed(a.patient_id, { body: a.body || '', target: a.target ?? null, source: a.source || 'none' });
      if (!convo.current) router.push(`/clinician/patients/${a.patient_id}/after`);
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

  const resolve = async (r: Receipt, choice: string) => {
    const res = await apiFetch(`/api/practitioner/receipts/${r.id}/resolve`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice }),
    });
    if (!res.ok) return;
    const d: Receipt = await res.json();
    if (confirming.current === d.id) confirming.current = null;
    setReceipts((rs) => rs.map((x) => (x.id === d.id ? d : x)));
    if (d.resolution === choice) await afterResolve({ ...d, action: r.action }, choice);
  };

  const pendingCount = receipts.filter((r) => r.status === 'pending').length;
  const who = firstName(ctx?.name ?? rows[0]?.name);

  const glow = phase === 'speaking' ? 'var(--pp-agent)' : T.lime;
  const reach = phase === 'listening' ? 1 + voice.level * 0.55 : phase === 'speaking' ? 1.12 : phase === 'thinking' ? 1.04 : 1;

  const receiptList = (
    <aside data-tour="talk-receipts" aria-label="Receipts" aria-live="polite"
      style={{ borderLeft: `1px solid ${T.line}`, paddingLeft: 22, position: 'sticky', top: 0, maxHeight: 'calc(100dvh - 190px)', overflowY: 'auto', overscrollBehavior: 'contain' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '4px 0 10px' }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Receipts</h2>
        {pendingCount > 0 && <span style={{ fontSize: 12, color: T.lime, fontWeight: 700 }}>{pendingCount} waiting for you</span>}
      </div>
      {receipts.length === 0 && <div style={{ color: T.muted, fontSize: 14, lineHeight: 1.5 }}>Every command leaves a receipt here: what MeO heard, what it did, and what is waiting for you.</div>}
      {receipts.map((r) => {
        const k = kindOf(r);
        return (
          <article key={r.id} className={r.id === fresh ? 'mc-enter' : undefined} style={{ padding: '14px 0', borderTop: `1px solid ${T.line}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 11, color: T.dim }}>{hhmm(r.created_at)}</span>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', borderRadius: 6, padding: '2px 8px', color: k.color, background: k.bg }}>{k.label}</span>
            </div>
            <div style={{ fontSize: 14, fontStyle: 'italic', fontWeight: 500, marginTop: 6 }}>“{r.heard}”</div>
            <div style={{ fontSize: 12, color: T.dim, marginTop: 3 }}>{r.intent}</div>
            {!!r.did?.length && r.did.map((d, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '12px minmax(0,1fr)', gap: 6, fontSize: 13, color: T.agent, marginTop: 6 }}>
                <span style={{ paddingTop: 5 }}><Diamond size={6} /></span>{d}
              </div>
            ))}
            {!!r.answer?.length && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 6, paddingLeft: 10, borderLeft: `2px solid ${T.lineHi}` }}>
                {r.answer.map((x, i) => <div key={i} style={{ fontSize: 13, color: T.muted }}>{x}</div>)}
              </div>
            )}
            {r.action?.type === 'open' && r.action.patient_id && (
              <Link href={`/clinician/patients/${r.action.patient_id}`} style={{ display: 'inline-block', marginTop: 6, color: T.lime, fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>Open {r.patient_name} →</Link>
            )}
            {r.note && <div style={{ marginTop: 6, fontSize: 13, color: T.orange }}>{r.note}</div>}
            {(r.wait ?? []).map((w, i) => (
              <div key={i} style={{ marginTop: 8 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '12px minmax(0,1fr)', gap: 6, fontSize: 13 }}><span style={{ paddingTop: 4 }}><Dot /></span><span>{w.text}</span></div>
                {r.status === 'pending' ? (
                  <div style={{ display: 'flex', gap: 6, margin: '8px 0 0 18px', flexWrap: 'wrap', alignItems: 'center' }}>
                    {w.actions.map((x, j) => (
                      <button key={x} className="mc-press" onClick={() => resolve(r, x)}
                        style={{ borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: j === 0 ? T.lime : 'transparent', color: j === 0 ? T.ink : T.text, border: `1px solid ${j === 0 ? T.lime : T.lineHi}` }}>
                        {x}
                      </button>
                    ))}
                    {r.voice_choice && <span style={{ fontSize: 11, color: T.dim }}>or say “yes”</span>}
                  </div>
                ) : r.resolution ? (
                  <div style={{ margin: '4px 0 0 18px', fontSize: 12, color: T.muted }}><b style={{ color: T.text }}>You:</b> {r.resolution}</div>
                ) : null}
              </div>
            ))}
          </article>
        );
      })}
    </aside>
  );

  return (
    <Screen header={<PageHeader title="Talk to MeO" sub={
      <>In context: {ctx ? <b style={{ color: T.text }}>{ctx.name}</b> : 'your panel'}{ctx ? ' and your panel' : ''}. Reads run at once. Anything that reaches a patient waits for your tap.</>
    } right={
      <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
        <button onClick={() => setShowSay((v) => !v)} className="mc-press" data-tour="talk-say"
          style={{ background: 'transparent', border: 0, color: T.muted, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
          {showSay ? 'Hide examples' : 'What can I say?'}
        </button>
        <button onClick={() => setPanel((v) => !v)} className="mc-press" aria-expanded={panel}
          style={{ background: 'transparent', border: 0, color: T.lime, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
          {panel ? 'Hide receipts' : `Receipts${pendingCount ? ` · ${pendingCount} waiting` : ''}`}
        </button>
      </div>
    } />}>
      <style>{`
        @keyframes meo-breathe { 0%,100% { opacity: .55 } 50% { opacity: .9 } }
        @keyframes meo-speak { 0%,100% { transform: scale(1.06) } 50% { transform: scale(1.18) } }
        .meo-halo { transition: transform 140ms ease-out, opacity 300ms ease; }
        .meo-halo[data-phase="idle"] { animation: meo-breathe 4s ease-in-out infinite; }
        .meo-halo[data-phase="thinking"] { animation: meo-breathe 1.2s ease-in-out infinite; }
        .meo-halo[data-phase="speaking"] { animation: meo-speak 1.1s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .meo-halo { animation: none !important; transition: opacity 200ms ease; } }
      `}</style>
      <div style={{ display: 'grid', gridTemplateColumns: panel ? 'minmax(0,1fr) minmax(300px, 380px)' : 'minmax(0,1fr)', gap: 28, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 'calc(100dvh - 190px)' }}>
          <section style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '12px 0' }}>
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.14em', color: T.dim }}>
              {phase === 'listening' ? 'LISTENING' : phase === 'speaking' ? 'MEO IS SPEAKING' : phase === 'thinking' ? (voice.transcribing ? 'TRANSCRIBING' : 'WORKING ON IT') : conversing ? 'CONVERSATION ON' : voice.isSupported ? 'TAP THE MIC, OR PRESS SPACE' : 'TYPE BELOW'}
            </div>
            <div style={{ fontSize: 26, lineHeight: 1.3, fontWeight: 600, letterSpacing: '-0.01em', minHeight: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', maxWidth: 620, marginTop: 8, color: live ? T.text : T.dim, textWrap: 'balance' }}>
              {live || (phase === 'listening' ? 'Listening… pause when you’re done.' : voice.isSupported ? '“Who hasn’t logged anything in a month?”' : 'This browser can’t record audio. Type your instruction below.')}
            </div>

            <div style={{ position: 'relative', width: 340, height: 340, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '4px 0' }}>
              <div aria-hidden className="meo-halo" data-phase={phase}
                style={{ position: 'absolute', inset: 0, borderRadius: '50%', pointerEvents: 'none', transform: phase === 'listening' ? `scale(${reach})` : undefined,
                  opacity: phase === 'idle' ? undefined : 1,
                  background: `radial-gradient(circle, color-mix(in srgb, ${glow} 55%, transparent) 0%, color-mix(in srgb, ${glow} 28%, transparent) 22%, color-mix(in srgb, ${glow} 10%, transparent) 42%, transparent 68%)` }} />
              <div aria-hidden style={{ position: 'absolute', width: 150, height: 150, borderRadius: '50%', pointerEvents: 'none',
                boxShadow: `0 0 40px 6px color-mix(in srgb, ${glow} 40%, transparent)`, opacity: phase === 'idle' ? 0.4 : 0.9, transition: 'opacity 300ms ease' }} />
              <button onClick={mic} disabled={!voice.isSupported || phase === 'thinking'} data-tour="talk-mic"
                aria-label={phase === 'speaking' ? 'Interrupt MeO' : phase === 'listening' ? 'End the conversation' : 'Talk to MeO'} aria-pressed={conversing}
                className="mc-press"
                style={{ position: 'relative', width: 104, height: 104, borderRadius: '50%', border: `1px solid ${glow}`, cursor: voice.isSupported ? 'pointer' : 'default', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: phase === 'idle' || phase === 'thinking' ? 'var(--pp-bg)' : glow, color: phase === 'idle' || phase === 'thinking' ? glow : T.ink, opacity: voice.isSupported ? 1 : 0.5, transition: 'background 200ms ease, color 200ms ease' }}>
                {phase === 'speaking' ? (
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
                ) : (
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><path d="M12 19v3" />
                  </svg>
                )}
              </button>
            </div>

            <div role="status" style={{ fontSize: 14, color: micError ? T.orange : T.muted, minHeight: 20 }}>
              {micError || (phase === 'speaking' ? 'Tap to interrupt.' : phase === 'listening' ? 'Tap to stop. Say “that’s all” to end.' : conversing ? 'MeO will listen again after it answers.' : 'MeO answers out loud, then listens again.')}
            </div>

            {showSay && (
              <div style={{ marginTop: 26, width: '100%', maxWidth: 760, textAlign: 'left', borderTop: `1px solid ${T.line}`, paddingTop: 14 }}>
                {groups(who).map((g) => (
                  <div key={g.title} style={{ display: 'grid', gridTemplateColumns: '160px minmax(0,1fr)', gap: 14, padding: '8px 0' }}>
                    <div><div style={{ fontWeight: 700, fontSize: 14 }}>{g.title}</div><div style={{ fontSize: 12, color: T.dim }}>{g.sub}</div></div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {g.say.map((c) => (
                        <button key={c} className="mc-press" disabled={busy} onClick={() => run(c, 'TYPED')}
                          style={{ border: `1px solid ${T.lineHi}`, background: 'transparent', color: T.text, borderRadius: 999, padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}>
                          “{c}”
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <form onSubmit={(e) => { e.preventDefault(); const t = typed; setTyped(''); run(t, 'TYPED'); }}
            style={{ position: 'sticky', bottom: 0, marginTop: 16, display: 'flex', gap: 10, alignItems: 'center', background: 'var(--pp-side)', border: `1px solid ${T.lineHi}`, borderRadius: 999, padding: '8px 8px 8px 22px', boxShadow: 'var(--pp-shadow)' }}>
            <input data-tour="talk-bar" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type to MeO"
              placeholder={`Or type to MeO, e.g. Book ${who} a follow-up in two weeks`}
              style={{ flex: 1, minWidth: 0, background: 'transparent', border: 0, outline: 'none', color: T.text, fontSize: 16, padding: '10px 0', fontFamily: 'inherit' }} />
            <span className="mc-hide-md" style={{ fontSize: 12, color: T.dim, whiteSpace: 'nowrap' }}>Enter to send</span>
            <button type="submit" className="mc-press" disabled={!typed.trim() || busy}
              style={{ border: 0, borderRadius: 999, padding: '11px 20px', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: typed.trim() ? T.lime : T.cardHi, color: typed.trim() ? T.ink : T.dim }}>
              Send
            </button>
          </form>
        </div>
        {panel && receiptList}
      </div>
    </Screen>
  );
}

export default function TalkPage() {
  return <Suspense fallback={null}><TalkInner /></Suspense>;
}
