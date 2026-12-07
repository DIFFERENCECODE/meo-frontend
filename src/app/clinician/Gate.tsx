'use client';

/**
 * The three screens between a browser and the panel:
 *
 *   signed out ──► Entry      email and password on our own screens (useAuthFlow),
 *                             sign in or create; nobody is sent to the identity provider
 *   signed in, not a practitioner ──► Setup   name and profession, grants the role
 *   practitioner, never onboarded ──► Onboarding   four short screens, once
 *
 * No paywall and no approval step (staging decision 2026-11-26). The role
 * grant is safe because a practitioner reaches patients only through care
 * links: a new account opens on an empty panel.
 */

import React, { useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { apiFetch, signOut, storeTokens } from '@/app/lib/auth';
import { PASSWORD_RULE, useAuthFlow, type AuthMode } from '@/app/lib/useAuthFlow';
import { PERSONAS } from './persona';
import { Diamond, Dot, T, usePersona } from './ui';
import { RULE_DEFS, type Settings } from './practitioner-context';

function Mark({ size = 30 }: { size?: number }) {
  return <span aria-hidden style={{ width: size, height: size, background: T.lime, borderRadius: '50% 0 50% 50%', transform: 'rotate(-45deg)', display: 'inline-block', flex: 'none' }} />;
}

function Frame({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="mc-portal" style={{ minHeight: '100dvh', background: 'var(--pp-grad)', color: T.text, fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', fontSize: 15, lineHeight: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, WebkitFontSmoothing: 'antialiased' }}>
      <div className="mc-enter" style={{ width: '100%', maxWidth: wide ? 640 : 440 }}>{children}</div>
    </div>
  );
}

const primary: React.CSSProperties = { border: 0, borderRadius: 999, padding: '13px 26px', fontSize: 15, fontWeight: 800, cursor: 'pointer', background: T.lime, color: T.ink, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontFamily: 'inherit', textDecoration: 'none' };
const quiet: React.CSSProperties = { ...primary, background: 'transparent', color: T.text, border: `1px solid ${T.lineHi}` };
const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', background: 'var(--pp-field)', border: `1px solid ${T.lineHi}`, borderRadius: 12, color: T.text, padding: '12px 14px', fontSize: 16, outline: 'none', fontFamily: 'inherit' };

// ─── Signed out ──────────────────────────────────────────────────────────────

const link: React.CSSProperties = { border: 0, background: 'none', color: T.muted, cursor: 'pointer', fontSize: 14, fontFamily: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3, padding: 0 };
const codeField: React.CSSProperties = { ...field, fontSize: 24, fontWeight: 800, letterSpacing: '0.4em', textAlign: 'center' };

function Field({ label, hint, ...props }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left' }}>
      <span style={{ fontSize: 14, fontWeight: 700 }}>{label}</span>
      <input {...props} style={props.inputMode === 'numeric' ? codeField : field} />
      {hint && <span style={{ fontSize: 13, color: T.dim }}>{hint}</span>}
    </label>
  );
}

const TITLES: Record<AuthMode, [string, string]> = {
  login: ['Sign in', 'Your panel is where you left it.'],
  register: ['Create a practitioner account', 'Email and password. We send a code to confirm your email.'],
  verify: ['Check your email', ''],
  forgot: ['Reset your password', 'We’ll email you a 6-digit code.'],
  confirmReset: ['Enter your reset code', ''],
  newPassword: ['Choose your password', 'Your account was set up for you. Pick the password you’ll use from now on.'],
};

/** The portal's own sign-in. Opens on the welcome; Sign in and Create an
 *  account open their form in place, and Back returns to the welcome. */
export function Entry({ signedOut, onSignedIn }: { signedOut?: boolean; onSignedIn: () => void }) {
  const start = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('start') === 'register' ? 'register' : null;
  const [open, setOpen] = useState<AuthMode | null>(start);
  const f = useAuthFlow((t) => {
    storeTokens(t);
    if (start) window.history.replaceState(null, '', window.location.pathname);
    onSignedIn();
  }, start ?? 'login');

  const show = (m: AuthMode) => { f.go(m); setOpen(m); };

  if (!open) {
    return (
      <Frame>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 14 }}>
          <Mark />
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.14em', color: T.lime, marginTop: 14 }}>PRACTITIONER PORTAL · POWERED BY MEO</div>
          <h1 style={{ margin: 0, fontSize: 30, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2, textWrap: 'balance' }}>
            {signedOut ? 'You’re signed out' : 'Your patients, between consultations'}
          </h1>
          <p style={{ margin: 0, color: T.muted, fontSize: 16, textWrap: 'pretty' }}>
            {signedOut
              ? 'MeO keeps working under your rules while you’re away. Anything that needs you will be waiting when you’re back.'
              : 'MeO checks, reminds and summarises under your rules. Anything that needs your judgement waits for you.'}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', marginTop: 12 }}>
            <button type="button" className="mc-press" onClick={() => show('login')} style={primary}>Sign in <ArrowRight size={16} /></button>
            <button type="button" className="mc-press" onClick={() => show('register')} style={quiet}>Create a practitioner account</button>
          </div>
        </div>
      </Frame>
    );
  }

  const m = f.mode;
  const [title, sub] = TITLES[m];
  const submit = { login: f.login, register: f.register, verify: f.verify, forgot: f.forgot, confirmReset: f.confirmReset, newPassword: f.setFirstPassword }[m];
  const cta = { login: 'Sign in', register: 'Create account', verify: 'Confirm email', forgot: 'Email me a code', confirmReset: 'Save and sign in', newPassword: 'Save and sign in' }[m];
  const back = m === 'login' || m === 'register' ? () => setOpen(null) : () => f.go('login');

  return (
    <Frame>
      <form key={m} className="mc-enter" onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Mark size={22} />
          <span style={{ flex: 1 }} />
          <button type="button" onClick={back} style={{ ...link, textDecoration: 'none' }}>Back</button>
        </div>
        <div>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2 }}>{title}</h1>
          <p style={{ margin: '6px 0 0', color: T.muted }}>
            {sub || <>We sent a 6-digit code to <b style={{ color: T.text }}>{f.email}</b>.</>}
          </p>
        </div>

        {(m === 'login' || m === 'register' || m === 'forgot') && (
          <Field label="Email" type="email" autoComplete="email" autoFocus value={f.email} onChange={(e) => f.setEmail(e.target.value)} placeholder="you@practice.co.uk" />
        )}
        {m === 'register' && (
          <Field label="Your name" autoComplete="name" value={f.name} onChange={(e) => f.setName(e.target.value)} placeholder="Dr Jane Smith" />
        )}
        {(m === 'login' || m === 'register') && (
          <Field label="Password" type="password" autoComplete={m === 'login' ? 'current-password' : 'new-password'} value={f.password}
            onChange={(e) => f.setPassword(e.target.value)} hint={m === 'register' ? PASSWORD_RULE : undefined} />
        )}
        {(m === 'verify' || m === 'confirmReset') && (
          <Field label="Code" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} value={f.code} onChange={(e) => f.setCode(e.target.value)} placeholder="000000" />
        )}
        {(m === 'confirmReset' || m === 'newPassword') && (
          <Field label="New password" type="password" autoComplete="new-password" autoFocus={m === 'newPassword'} value={f.newPassword}
            onChange={(e) => f.setNewPassword(e.target.value)} hint={PASSWORD_RULE} />
        )}

        {f.error && <div role="alert" style={{ color: T.orange, fontSize: 14 }}>{f.error}</div>}
        {f.info && !f.error && <div role="status" style={{ color: T.muted, fontSize: 14 }}>{f.info}</div>}

        <button type="submit" className="mc-press" disabled={f.loading} style={{ ...primary, opacity: f.loading ? 0.7 : 1 }}>
          {f.loading ? <Loader2 size={16} className="animate-spin" /> : <>{cta} <ArrowRight size={16} /></>}
        </button>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          {m === 'login' && <><button type="button" onClick={() => f.go('forgot')} style={link}>Forgot password?</button><button type="button" onClick={() => f.go('register')} style={link}>Create an account</button></>}
          {m === 'register' && <button type="button" onClick={() => f.go('login')} style={link}>I already have an account</button>}
          {(m === 'verify' || m === 'confirmReset') && <button type="button" onClick={m === 'verify' ? f.resend : () => f.forgot()} style={link}>Send a new code</button>}
        </div>
      </form>
    </Frame>
  );
}

// ─── Signed in, not yet a practitioner ───────────────────────────────────────

const PROFESSIONS = ['Physician', 'Nutritional therapist', 'Dietitian', 'Health coach', 'Nurse', 'Pharmacist', 'Other'];
const BODIES = ['GMC', 'NMC', 'GPhC', 'HCPC', 'BANT', 'AfN', 'CNHC', 'BDA', 'Other', 'Not registered'];

export function Setup({ email, defaultName, onDone }: { email?: string; defaultName?: string; onDone: () => void }) {
  const [name, setName] = useState(defaultName || '');
  const [profession, setProfession] = useState('');
  const [body, setBody] = useState('');
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = name.trim().length >= 2 && profession;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await apiFetch('/api/me/practitioner', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), profession, registration_body: body || null, registration_number: number.trim() || null }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Couldn't set up your account (${r.status}).`);
      onDone();
    } catch (err) {
      setError((err as Error).message || 'Something went wrong. Try again.');
      setBusy(false);
    }
  };

  return (
    <Frame>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Mark size={24} />
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.14em', color: T.lime }}>SET UP YOUR PRACTITIONER ACCOUNT</div>
          <h1 style={{ margin: '8px 0 0', fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>Who should patients see?</h1>
          <p style={{ margin: '6px 0 0', color: T.muted }}>Your name goes on every note and plan line you send. {email && <>Signed in as <b style={{ color: T.text }}>{email}</b>.</>}</p>
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>Name, as patients see it</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Dr Jane Smith" style={field} />
        </label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>What you practise as</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {PROFESSIONS.map((p) => (
              <button key={p} type="button" className="mc-press" onClick={() => setProfession(p)} aria-pressed={profession === p}
                style={{ borderRadius: 999, padding: '8px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: profession === p ? T.limeSoft : 'transparent', color: profession === p ? T.text : T.muted, border: `1px solid ${profession === p ? T.lime : T.lineHi}` }}>
                {p}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>Registration body <span style={{ color: T.dim, fontWeight: 500 }}>(optional)</span></span>
            <select value={body} onChange={(e) => setBody(e.target.value)} style={field}>
              <option value="">Choose…</option>
              {BODIES.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>Number <span style={{ color: T.dim, fontWeight: 500 }}>(optional)</span></span>
            <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="1234567" style={field} />
          </label>
        </div>
        {error && <div role="alert" style={{ color: T.orange, fontSize: 14 }}>{error}</div>}
        <button type="submit" className="mc-press" disabled={!ready || busy} style={{ ...primary, opacity: ready ? 1 : 0.5 }}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <>Open my panel <ArrowRight size={16} /></>}
        </button>
        <button type="button" onClick={() => { void signOut(); }}
          style={{ border: 0, background: 'none', color: T.dim, cursor: 'pointer', fontSize: 13, fontFamily: 'inherit' }}>
          Not you? Use a different account
        </button>
      </form>
    </Frame>
  );
}

// ─── First login: four screens, once ─────────────────────────────────────────

export function Onboarding({ name, settings, save, onDone }: {
  name: string; settings: Settings | null;
  save: (p: { onboarded: boolean }) => Promise<void>; onDone: (thenTour: boolean) => void;
}) {
  const [step, setStep] = useState(0);
  const [persona, setPersona] = usePersona();
  const total = 4;
  const finish = async (tour: boolean) => { await save({ onboarded: true }); onDone(tour); };
  const first = name.replace(/^(dr|prof)\.?\s+/i, '').split(' ')[0];
  const contact = settings?.rules.contact;

  return (
    <Frame wide>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Mark size={20} />
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 13, color: T.dim }}>{step + 1} of {total}</span>
          <button onClick={() => finish(false)} style={{ border: 0, background: 'none', color: T.dim, cursor: 'pointer', fontSize: 13, fontFamily: 'inherit' }}>Skip</button>
        </div>
        <div aria-hidden style={{ display: 'flex', gap: 6 }}>
          {Array.from({ length: total }).map((_, i) => (
            <span key={i} style={{ flex: 1, height: 3, borderRadius: 3, background: i <= step ? T.lime : T.line, transition: 'background 240ms ease-out' }} />
          ))}
        </div>

        <div key={step} className="mc-enter" style={{ minHeight: 330 }}>
          {step === 0 && (
            <>
              <h1 style={{ margin: 0, fontSize: 30, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2 }}>Welcome, {first}. One idea runs the whole portal.</h1>
              <p style={{ color: T.muted, fontSize: 17, margin: '12px 0 0' }}>It is always clear what MeO did on its own and what is waiting for you. Two marks say which, everywhere.</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 24 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '28px 1fr', gap: 12, padding: '16px 18px', border: `1px solid ${T.line}`, borderRadius: 16, background: T.card }}>
                  <span style={{ paddingTop: 6 }}><Dot /></span>
                  <div><b>Yours.</b> <span style={{ color: T.muted }}>A lime dot waits for you, and comes with buttons. Nothing patient-facing happens without one of your taps.</span></div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '28px 1fr', gap: 12, padding: '16px 18px', border: `1px solid ${T.line}`, borderRadius: 16, background: T.agentSoft }}>
                  <span style={{ paddingTop: 6 }}><Diamond /></span>
                  <div><b>MeO did it.</b> <span style={{ color: T.muted }}>A mint diamond is past tense, with a receipt. It never has buttons, and it never changes a plan line or makes a clinical call.</span></div>
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>What should lead on your screens?</h1>
              <p style={{ color: T.muted, fontSize: 16, margin: '10px 0 0' }}>It changes order and emphasis only, never a value or a flag. You can switch any time from your profile.</p>
              <div role="radiogroup" aria-label="Your view" style={{ display: 'flex', flexDirection: 'column', marginTop: 18 }}>
                {PERSONAS.map((p) => {
                  const on = p.id === persona;
                  return (
                    <button key={p.id} role="radio" aria-checked={on} className="mc-press" onClick={() => setPersona(p.id)}
                      style={{ display: 'flex', gap: 14, alignItems: 'center', border: 0, borderTop: `1px solid ${T.line}`, background: 'transparent', color: T.text, padding: '16px 4px', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                      <span style={{ width: 22, height: 22, flex: 'none', borderRadius: '50%', border: `2px solid ${on ? T.lime : T.lineHi}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                        <span style={{ width: 10, height: 10, borderRadius: '50%', background: on ? T.lime : 'transparent' }} />
                      </span>
                      <span><span style={{ display: 'block', fontWeight: 700, fontSize: 16 }}>{p.label}</span><span style={{ display: 'block', fontSize: 14, color: T.muted }}>{p.blurb}</span></span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>Your rules decide what reaches you</h1>
              <p style={{ color: T.muted, fontSize: 16, margin: '10px 0 0' }}>These are MeO’s starting rules. Everything else MeO handles: checking, reminding, summarising. Change any of them in Settings, or just say it to MeO.</p>
              <div style={{ display: 'flex', flexDirection: 'column', marginTop: 16 }}>
                {RULE_DEFS.filter((r) => r.id !== 'quiet').map((r) => {
                  const v = settings?.rules[r.id];
                  return (
                    <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 0', borderTop: `1px solid ${T.line}`, fontSize: 15 }}>
                      <Dot size={8} color={r.tone === 'warn' ? T.orange : r.tone === 'hold' ? T.amber : r.tone === 'agent' ? T.agent : T.lime} />
                      <span style={{ flex: 1 }}>{v ? r.side(v) : r.pre}</span>
                      <span style={{ fontSize: 13, color: T.dim, whiteSpace: 'nowrap' }}>{r.who}</span>
                    </div>
                  );
                })}
              </div>
              {contact && <div style={{ fontSize: 14, color: T.muted, marginTop: 12 }}>A patient who goes silent is nudged by MeO first. They reach you at {contact.n} weeks.</div>}
            </>
          )}

          {step === 3 && (
            <>
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>Say it, and MeO does it or drafts it</h1>
              <p style={{ color: T.muted, fontSize: 16, margin: '10px 0 0' }}>Talk to MeO takes spoken or typed instructions. Reads run at once. Anything that reaches a patient or their record waits for your tap, and every command leaves a receipt.</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 18 }}>
                {[
                  ['Find and ask', '“Who hasn’t logged anything in a month?”', 'Runs at once'],
                  ['Draft and plan', '“Add a plan line, lights out by eleven, five nights a week”', 'Waits for you'],
                  ['Set your rules', '“Bring silent patients to me at four weeks”', 'Applies when you confirm'],
                  ['Out of bounds', '“Start him on a statin”', 'Declined, with a reason'],
                ].map(([t, say, who]) => (
                  <div key={t} style={{ display: 'grid', gridTemplateColumns: '150px minmax(0,1fr)', gap: 14, alignItems: 'baseline', padding: '12px 0', borderTop: `1px solid ${T.line}` }}>
                    <div><div style={{ fontWeight: 700, fontSize: 14 }}>{t}</div><div style={{ fontSize: 12, color: T.dim }}>{who}</div></div>
                    <div style={{ fontStyle: 'italic', color: T.muted }}>{say}</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 13, color: T.dim, marginTop: 12 }}>Your browser will ask for the microphone the first time you tap the mic.</div>
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {step > 0 && <button className="mc-press" onClick={() => setStep((s) => s - 1)} style={{ ...quiet, padding: '12px 20px' }}>Back</button>}
          <span style={{ flex: 1 }} />
          {step < total - 1 ? (
            <button className="mc-press" onClick={() => setStep((s) => s + 1)} style={primary}>Continue <ArrowRight size={16} /></button>
          ) : (
            <>
              <button className="mc-press" onClick={() => finish(false)} style={{ ...quiet, padding: '12px 20px' }}>Go to my panel</button>
              <button className="mc-press" onClick={() => finish(true)} style={primary}>Show me around <ArrowRight size={16} /></button>
            </>
          )}
        </div>
      </div>
    </Frame>
  );
}
