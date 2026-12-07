'use client';

/**
 * Change password from inside the app (Profile), using the same steps as the
 * sign-in screen's reset: email a code, then code and new password. The
 * person stays signed in and on our page throughout.
 *
 * Accounts that sign in with Google or Apple have no password with us, so
 * they get a sentence instead of a form.
 */

import React from 'react';
import { Loader2 } from 'lucide-react';
import { getIdToken, storeTokens } from '@/app/lib/auth';
import { PASSWORD_RULE, useAuthFlow } from '@/app/lib/useAuthFlow';

function provider(): string | null {
  try {
    const t = getIdToken();
    if (!t) return null;
    const claims = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    const ids = claims.identities as { providerName?: string }[] | undefined;
    const name = ids?.[0]?.providerName;
    return name ? (name === 'SignInWithApple' ? 'Apple' : name) : null;
  } catch {
    return null;
  }
}

export default function ResetPasswordInline({ email, color, muted, border }: { email: string; color: string; muted: string; border: string }) {
  const [done, setDone] = React.useState(false);
  const f = useAuthFlow((t) => { storeTokens(t); setDone(true); }, 'forgot', email);
  const via = provider();
  const input: React.CSSProperties = { border: `1px solid ${border}`, borderRadius: 8, padding: '8px 12px', fontSize: 16, background: 'transparent', color: 'inherit', width: '100%', maxWidth: 320 };

  if (via) return <p className="t-lead" style={{ color: muted }}>You sign in with {via}, so there is no MeO password to change.</p>;
  if (done) return <p className="t-lead" style={{ color }}>Password changed.</p>;

  if (f.mode === 'forgot') {
    return (
      <div className="flex flex-col gap-2">
        <p className="t-lead" style={{ color: muted }}>We&apos;ll email a 6-digit code to {email}.</p>
        <button type="button" onClick={() => f.forgot()} disabled={f.loading} className="t-lead underline self-start" style={{ color }}>
          {f.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Change password'}
        </button>
        {f.error && <p className="text-xs" style={{ color: '#ef4444' }}>{f.error}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={f.confirmReset} className="flex flex-col gap-2">
      <p className="t-lead" style={{ color: muted }}>Enter the code we sent to {email}, and your new password.</p>
      <input inputMode="numeric" maxLength={6} value={f.code} onChange={(e) => f.setCode(e.target.value)} placeholder="6-digit code" autoComplete="one-time-code" style={input} />
      <input type="password" value={f.newPassword} onChange={(e) => f.setNewPassword(e.target.value)} placeholder="New password" autoComplete="new-password" style={input} />
      <p className="text-xs" style={{ color: muted }}>{PASSWORD_RULE}</p>
      {f.error && <p className="text-xs" style={{ color: '#ef4444' }}>{f.error}</p>}
      <div className="flex gap-4 items-center">
        <button type="submit" disabled={f.loading} className="t-lead underline" style={{ color }}>
          {f.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save new password'}
        </button>
        <button type="button" onClick={f.resend} className="text-xs underline" style={{ color: muted }}>Resend code</button>
      </div>
    </form>
  );
}
