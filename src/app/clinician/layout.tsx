'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import { getValidIdToken, signOut } from '@/app/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';
import { PortalStyles, T, Diamond, Dot, usePersona } from './ui';
import { PERSONAS } from './persona';
import { PanelProvider, usePanel, waitingRows } from './panel-context';
import { PractitionerProvider, RULE_DEFS, usePractitioner, type Profile } from './practitioner-context';
import { Entry, Onboarding, Setup } from './Gate';
import { PORTAL_TOUR_EVENT, askTour, tourFor } from './tour';
import { PortalTour } from './PortalTour';

const PRACTITIONER = new Set(['clinician', 'admin', 'practitioner']);
type Phase = 'checking' | 'signed-out' | 'setup' | 'ready' | 'error';

export default function ClinicianLayout({ children }: { children: React.ReactNode }) {
  const [phase, setPhase] = useState<Phase>('checking');
  const [profile, setProfile] = useState<Profile>({});
  const [n, setN] = useState(0);

  useEffect(() => {
    (async () => {
      // The portal is served on its own origin (clinician.<env>.meterbolic.com),
      // so it finishes a Google or Apple redirect itself: getValidIdToken() exchanges
      // a pending ?code= before anything else, or refreshes a stale token.
      const token = await getValidIdToken();
      if (!token) { setPhase('signed-out'); return; }
      try {
        const r = await fetch('/api/profile', { headers: { Authorization: `Bearer ${token}` } });
        if (r.status === 401) { setPhase('signed-out'); return; }
        const data = r.ok ? await r.json() : null;
        if (!data) { setPhase('error'); return; }
        setProfile(data);
        setPhase(PRACTITIONER.has((data.role || '').toLowerCase()) ? 'ready' : 'setup');
      } catch {
        setPhase('error');
      }
    })();
  }, [n]);

  if (phase === 'checking') {
    return (
      <div className="mc-portal" style={{ width: '100%', height: '100dvh', background: 'var(--pp-grad)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span aria-label="Loading" style={{ width: 24, height: 24, background: T.lime, borderRadius: '50% 0 50% 50%', transform: 'rotate(-45deg)', opacity: 0.8 }} />
      </div>
    );
  }
  if (phase === 'signed-out') return <><PortalStyles /><Entry onSignedIn={() => { setPhase('checking'); setN((x) => x + 1); }} /></>;
  if (phase === 'error') return <><PortalStyles /><Entry signedOut onSignedIn={() => { setPhase('checking'); setN((x) => x + 1); }} /></>;
  if (phase === 'setup') return <><PortalStyles /><Setup email={profile.email} defaultName={profile.name} onDone={() => setN((x) => x + 1)} /></>;

  return (
    <PractitionerProvider profile={profile}>
      <PanelProvider>
        <Portal>{children}</Portal>
      </PanelProvider>
    </PractitionerProvider>
  );
}

/** Onboarding once, then the shell. Screen tours play over the shell (./PortalTour). */
function Portal({ children }: { children: React.ReactNode }) {
  const { profile, settings, save } = usePractitioner();
  const router = useRouter();

  if (settings && !settings.onboarded_at) {
    return (
      <>
        <PortalStyles />
        <Onboarding name={profile.name || profile.email || 'there'} settings={settings} save={save}
          onDone={(tour) => {
            router.push('/clinician');
            if (tour) setTimeout(() => window.dispatchEvent(new CustomEvent(PORTAL_TOUR_EVENT, { detail: { all: true } })), 600);
          }} />
      </>
    );
  }
  return (
    <>
      <Shell>{children}</Shell>
      <PortalTour />
    </>
  );
}

// ─── Shell ───────────────────────────────────────────────────────────────────

const IC = {
  panel: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  person: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  mic: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3',
  cal: 'M4 5h16v16H4zM16 3v4M8 3v4M4 10h16',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
};

function Icon({ d, color }: { d: string; color: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flex: 'none' }}>
      {d.split('M').filter(Boolean).map((seg, i) => <path key={i} d={`M${seg}`} />)}
    </svg>
  );
}

const SIDE_KEY = 'meo.portal.side';

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '';
  const { rows } = usePanel();
  const { profile, settings } = usePractitioner();
  const [persona, setPersona] = usePersona();
  const { colorMode, setColorMode } = useTheme();
  const [open, setOpen] = useState(true);
  const [menu, setMenu] = useState(false);

  useEffect(() => { try { setOpen(localStorage.getItem(SIDE_KEY) !== '0'); } catch {} }, []);
  const toggle = () => setOpen((o) => { try { localStorage.setItem(SIDE_KEY, o ? '0' : '1'); } catch {} return !o; });
  useEffect(() => {
    if (!menu) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [menu]);

  const waiting = waitingRows(rows).length;
  const name = profile.name || profile.email || 'Practitioner';
  const lens = PERSONAS.find((p) => p.id === persona) ?? PERSONAS[0];
  const pm = pathname.match(/\/clinician\/patients\/([^/]+)/);
  const current = pm ? rows.find((r) => r.session_id === decodeURIComponent(pm[1])) : null;

  const nav = [
    { href: '/clinician', label: 'Panel', icon: IC.panel, on: pathname === '/clinician' || pathname === '/clinician/review', badge: waiting, tour: 'nav-panel' },
    ...(current ? [{ href: `/clinician/patients/${current.session_id}`, label: current.name || 'Patient', icon: IC.person, on: true, sub: true, tour: undefined }] : []),
    { href: '/clinician/talk', label: 'Talk to MeO', icon: IC.mic, on: pathname.startsWith('/clinician/talk'), tour: 'nav-talk' },
    { href: '/clinician/bookings', label: 'Bookings', icon: IC.cal, on: pathname.startsWith('/clinician/bookings') },
    { href: '/clinician/listings', label: 'My listings', icon: IC.list, on: pathname.startsWith('/clinician/listings') },
    { href: '/clinician/settings', label: 'Settings', icon: IC.sliders, on: pathname.startsWith('/clinician/settings'), tour: 'nav-settings' },
  ] as { href: string; label: string; icon: string; on: boolean; badge?: number; sub?: boolean; tour?: string }[];

  const W = open ? 252 : 76;

  return (
    <div className="mc-portal" style={{ position: 'relative', width: '100%', height: '100dvh', overflow: 'clip', display: 'flex', color: T.text, fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', fontSize: 15, lineHeight: 1.5, WebkitFontSmoothing: 'antialiased', background: 'var(--pp-grad)' }}>
      <PortalStyles />
      <aside className="mc-sidebar" style={{ position: 'relative', width: W, flex: `0 0 ${W}px`, boxSizing: 'border-box', minHeight: 0, background: 'var(--pp-side)', borderRight: `1px solid ${T.line}`, display: 'flex', flexDirection: 'column', padding: '20px 12px 14px', zIndex: 5, transition: 'width .45s cubic-bezier(.3,1.2,.4,1), flex-basis .45s cubic-bezier(.3,1.2,.4,1)' }}>
        <button onClick={toggle} aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'} title={open ? 'Collapse sidebar' : 'Expand sidebar'} className="mc-press"
          style={{ position: 'absolute', right: -14, top: 30, width: 28, height: 28, borderRadius: '50%', border: `1px solid ${T.lineHi}`, background: 'var(--pp-side)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, zIndex: 3, color: T.text }}>
          {open ? <ChevronLeft size={14} strokeWidth={2.6} /> : <ChevronRight size={14} strokeWidth={2.6} />}
        </button>

        <Link href="/clinician" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 14px 24px', overflow: 'hidden', minHeight: 62, textDecoration: 'none', color: T.text }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/droplet-logo.png" alt="MeO" style={{ width: 24, height: 24, objectFit: 'contain', flex: 'none' }} />
          {open && <div style={{ whiteSpace: 'nowrap' }}><div style={{ fontWeight: 800, fontSize: 17, letterSpacing: '-0.01em' }}>Practitioner Portal</div><div style={{ fontSize: 12, color: T.dim }}>Powered by MeO</div></div>}
        </Link>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {nav.map((n) => (
            <Link key={n.href + n.label} href={n.href} title={n.label} data-tour={n.tour} aria-current={n.on ? 'page' : undefined} className="mc-press"
              style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12, borderRadius: 12, padding: '11px 13px', paddingLeft: n.sub && open ? 34 : 13, whiteSpace: 'nowrap', overflow: 'hidden', fontSize: n.sub ? 14 : 15, fontWeight: n.on ? 800 : 600, textDecoration: 'none', background: n.on && !n.sub ? T.limeSoft : 'transparent', color: n.on ? T.text : T.muted }}>
              <Icon d={n.icon} color={n.on ? T.lime : T.muted} />
              {open && <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.label}</span>}
              {!!n.badge && open && <span style={{ minWidth: 22, height: 22, borderRadius: 11, background: T.lime, color: T.ink, fontSize: 12, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 6px' }}>{n.badge}</span>}
              {!!n.badge && !open && <span style={{ position: 'absolute', top: 5, left: 28, minWidth: 17, height: 17, borderRadius: 9, background: T.lime, color: T.ink, fontSize: 10, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', border: '2px solid var(--pp-side)' }}>{n.badge}</span>}
            </Link>
          ))}
        </nav>

        {open && (
          <>
            <div style={{ height: 1, background: T.line, margin: '20px 10px' }} />
            <div data-tour="legend" style={{ padding: '0 12px', display: 'flex', flexDirection: 'column', gap: 10, whiteSpace: 'nowrap', overflowX: 'hidden', overflowY: 'auto', minHeight: 0, flex: '0 1 auto' }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.14em', color: T.dim }}>WHO&apos;S ON IT</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13, color: T.muted }}><Dot />Yours: waits for you</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13, color: T.muted }}><Diamond />MeO did it, with a receipt</div>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.14em', color: T.dim, marginTop: 14 }}>YOUR RULES</div>
              <div data-tour="rules" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {RULE_DEFS.filter((r) => settings?.rules[r.id]?.on).map((r) => (
                  <Link key={r.id} href={`/clinician/settings#rule-${r.id}`} style={{ fontSize: 13, color: T.muted, textDecoration: 'none', padding: '3px 0' }} className="mc-rulelink">
                    {r.side(settings!.rules[r.id])}
                  </Link>
                ))}
              </div>
              <Link href="/clinician/settings" style={{ color: T.lime, fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>Edit your rules →</Link>
            </div>
          </>
        )}

        <div style={{ flex: 1 }} />

        {menu && (
          <>
            <div onClick={() => setMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 1 }} />
            <div role="menu" className="mc-sheet" style={{ position: 'absolute', left: 12, bottom: 74, width: 252, zIndex: 2, background: 'var(--pp-side)', border: `1px solid ${T.lineHi}`, borderRadius: 16, padding: 8, boxShadow: 'var(--pp-shadow)', transformOrigin: 'bottom left', display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{ padding: '10px 12px 12px', borderBottom: `1px solid ${T.line}`, marginBottom: 4 }}>
                <div style={{ fontWeight: 800 }}>{name}</div>
                {profile.email && <div style={{ fontSize: 13, color: T.muted, overflow: 'hidden', textOverflow: 'ellipsis' }}>{profile.email}</div>}
              </div>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.14em', color: T.dim, padding: '6px 12px 2px' }}>YOUR VIEW</div>
              {PERSONAS.map((p) => (
                <button key={p.id} role="menuitemradio" aria-checked={p.id === persona} onClick={() => setPersona(p.id)} className="mc-menuitem"
                  style={{ display: 'flex', alignItems: 'center', gap: 10, border: 0, background: 'transparent', color: T.text, borderRadius: 10, padding: '8px 12px', fontSize: 14, fontWeight: p.id === persona ? 800 : 600, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: p.id === persona ? T.lime : 'transparent', border: `1px solid ${p.id === persona ? T.lime : T.lineHi}` }} />{p.label}
                </button>
              ))}
              <div style={{ height: 1, background: T.line, margin: '4px 0' }} />
              {tourFor(pathname) && (
                <button role="menuitem" className="mc-menuitem" onClick={() => { setMenu(false); askTour({ here: true }); }}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, border: 0, background: 'transparent', color: T.text, borderRadius: 10, padding: '10px 12px', fontSize: 14, fontWeight: 600, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                  <span aria-hidden style={{ width: 18, textAlign: 'center', fontWeight: 800, color: T.lime }}>?</span>Tour this screen
                </button>
              )}
              <Link href="/clinician/settings" onClick={() => setMenu(false)} role="menuitem" className="mc-menuitem" style={{ display: 'flex', alignItems: 'center', gap: 12, color: T.text, borderRadius: 10, padding: '10px 12px', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>
                <Icon d={IC.sliders} color={T.text} />Settings and rules
              </Link>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', fontSize: 14, fontWeight: 600 }}>
                <span style={{ flex: 1 }}>Theme</span>
                <span style={{ display: 'flex', gap: 3, padding: 3, border: `1px solid ${T.line}`, borderRadius: 999 }}>
                  {(['dark', 'light'] as const).map((m) => (
                    <button key={m} onClick={() => setColorMode(m)} aria-pressed={colorMode === m}
                      style={{ border: 0, borderRadius: 999, padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: colorMode === m ? T.limeSoft : 'transparent', color: colorMode === m ? T.text : T.muted }}>
                      {m === 'dark' ? 'Dark' : 'Light'}
                    </button>
                  ))}
                </span>
              </div>
              <div style={{ height: 1, background: T.line, margin: '4px 0' }} />
              <button role="menuitem" className="mc-menuitem" onClick={() => { void signOut(); }}
                style={{ display: 'flex', alignItems: 'center', gap: 12, border: 0, background: 'transparent', color: T.orange, borderRadius: 10, padding: '10px 12px', fontSize: 14, fontWeight: 700, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                <Icon d={IC.out} color={T.orange} />Log out
              </button>
            </div>
          </>
        )}

        <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu" title="Account" className="mc-press"
          style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', border: `1px solid ${menu ? T.lineHi : 'transparent'}`, background: menu ? T.cardHi : 'transparent', borderRadius: 14, padding: 8, cursor: 'pointer', color: T.text, textAlign: 'left', overflow: 'hidden', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>
          <span style={{ width: 36, height: 36, flex: 'none', borderRadius: '50%', background: T.limeSoft, color: T.lime, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>
            {(name.replace(/^(dr|prof|mr|mrs|ms|mx)\.?\s+/i, '') || name).slice(0, 1).toUpperCase()}
          </span>
          {open && (
            <>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
                <span style={{ display: 'block', fontSize: 12, color: T.dim }}>{lens.label} · {rows.length} patient{rows.length === 1 ? '' : 's'}</span>
              </span>
              <ChevronUp size={14} strokeWidth={2.4} color={T.muted} />
            </>
          )}
        </button>
      </aside>

      <main style={{ position: 'relative', flex: 1, minWidth: 0, minHeight: 0, display: 'flex', overflow: 'clip' }}>
        {children}
      </main>
    </div>
  );
}
