const COGNITO_DOMAIN = process.env.NEXT_PUBLIC_COGNITO_DOMAIN!;
const CLIENT_ID = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID!;

// Always use the current origin so the bundle works on any domain without
// a per-environment build. Falls back to the env var for SSR/test contexts
// where window is unavailable.
function getRedirectUri(): string {
  if (typeof window !== 'undefined') return window.location.origin + '/';
  return process.env.NEXT_PUBLIC_COGNITO_REDIRECT_URI || 'http://localhost:3000/';
}
const REDIRECT_URI = getRedirectUri();

// Hosted-page URLs (the identity provider's own sign-in pages). Not linked
// from anywhere since white-labelled auth (2026-12); kept as the fallback
// while the in-app flow proves itself. Google and Apple still use
// oauth2/authorize below, which goes straight to the provider.
export function getLoginUrl(): string {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    scope: 'openid email profile',
    redirect_uri: REDIRECT_URI,
  });
  return `https://${COGNITO_DOMAIN}/login?${params.toString()}`;
}

export function getGoogleLoginUrl(): string {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    scope: 'openid email profile',
    redirect_uri: REDIRECT_URI,
    identity_provider: 'Google',
  });
  return `https://${COGNITO_DOMAIN}/oauth2/authorize?${params.toString()}`;
}

// Apple federation goes through Cognito's Hosted UI exactly like Google.
// `identity_provider=SignInWithApple` is the canonical name Cognito uses
// for an Apple IdP — this string matches the IdP name configured in the
// Cognito User Pool console (Apple Developer Services ID is wired up
// there, not here). Once Apple is enabled as a federated IdP at the
// Cognito layer, this URL just works.
export function getAppleLoginUrl(): string {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    scope: 'openid email profile',
    redirect_uri: REDIRECT_URI,
    identity_provider: 'SignInWithApple',
  });
  return `https://${COGNITO_DOMAIN}/oauth2/authorize?${params.toString()}`;
}

export async function exchangeCodeForTokens(code: string) {
  const res = await fetch('/api/auth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code }),
  });

  if (!res.ok) {
    throw new Error(`Token exchange failed: ${res.status}`);
  }

  return res.json() as Promise<{
    id_token: string;
    access_token: string;
    refresh_token?: string;
    token_type: string;
    expires_in: number;
  }>;
}

export function storeIdToken(token: string) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem('meo_id_token', token);
}

export function getIdToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('meo_id_token');
}

/** Cognito forgot-password URL (Hosted UI). */
/** Cognito Hosted UI sign-up (email and password, verified by emailed code). */
export function getSignupUrl(): string {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    scope: 'openid email profile',
    redirect_uri: REDIRECT_URI,
  });
  return `https://${COGNITO_DOMAIN}/signup?${params.toString()}`;
}

export function getForgotPasswordUrl(): string {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    scope: 'openid email profile',
    redirect_uri: REDIRECT_URI,
  });
  return `https://${COGNITO_DOMAIN}/forgotPassword?${params.toString()}`;
}

/** Cognito logout URL; redirects here to clear Cognito session, then back to app. */
export function getLogoutUrl(): string {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    logout_uri: REDIRECT_URI,
  });
  return `https://${COGNITO_DOMAIN}/logout?${params.toString()}`;
}

/** Clear stored tokens (local only). */
export function clearIdToken() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem('meo_id_token');
  window.localStorage.removeItem('meo_refresh_token');
}

/** Store refresh token separately. */
export function storeRefreshToken(token: string) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem('meo_refresh_token', token);
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('meo_refresh_token');
}

/** Check if JWT is expired (with 60s buffer). */
export function isIdTokenExpired(idToken: string): boolean {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return true;
    const payload = JSON.parse(atob(parts[1]));
    return Date.now() / 1000 > (payload.exp ?? 0) - 60;
  } catch {
    return true;
  }
}

/** Silently refresh tokens using stored refresh_token. Returns new id_token or null. */
let refreshPromise: Promise<string | null> | null = null;

export async function refreshIdToken(): Promise<string | null> {
  // Deduplicate concurrent refresh calls
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return null;

    try {
      const res = await fetch('/api/auth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data.id_token) {
        storeIdToken(data.id_token);
        if (data.refresh_token) storeRefreshToken(data.refresh_token);
        return data.id_token;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/** Get a valid id_token — auto-refreshes if expired. */
/** Finish a Cognito sign-in if this page load is the redirect back from it.
 *
 *  Cognito returns to `origin + "/"` with `?code=`. That exchange used to live
 *  only in MeOApp, which was the home page; when the record became the home and
 *  chat moved to /chat, sign-in started landing on a page that never exchanged
 *  the code. The person looked signed in (the sidebar said so) and held no
 *  token, so every screen said it couldn't load and sign-out had nothing to do.
 *
 *  Now any caller of getValidIdToken() completes it, wherever the redirect
 *  lands. The code is single-use, so one exchange per code is shared by every
 *  caller (React dev mode runs effects twice; a second exchange would fail). */
let exchange: { code: string; promise: Promise<string | null> } | null = null;

export function completeSignInFromUrl(): Promise<string | null> | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  if (!code) return exchange?.promise ?? null;
  if (exchange?.code === code) return exchange.promise;
  const promise = (async () => {
    try {
      const tokens = await exchangeCodeForTokens(code);
      storeIdToken(tokens.id_token);
      if (tokens.refresh_token) storeRefreshToken(tokens.refresh_token);
      return tokens.id_token;
    } catch (err) {
      console.error('Failed to exchange Cognito code for tokens', err);
      return null;
    } finally {
      url.searchParams.delete('code');
      url.searchParams.delete('state');
      window.history.replaceState({}, '', url.toString());
    }
  })();
  exchange = { code, promise };
  return promise;
}

export async function getValidIdToken(): Promise<string | null> {
  const pending = completeSignInFromUrl();
  if (pending) await pending;
  const token = getIdToken();
  if (!token) return null;
  if (!isIdTokenExpired(token)) return token;
  return refreshIdToken();
}

/** Send the current tab to our own sign-in (signInPath).
 *  Clears local tokens first so a stale refresh_token can't loop the
 *  user back into an unauthenticated session. No-op in SSR. */
export function redirectToLogin(reason?: string): void {
  if (typeof window === 'undefined') return;
  clearIdToken();
  if (reason) {
    // Surfaced in the login page as a small banner so users know why
    // they got kicked out instead of silently re-authing.
    try {
      window.sessionStorage.setItem('meo_auth_redirect_reason', reason);
    } catch {
      // sessionStorage can throw in Safari private mode — the redirect
      // itself is still the critical thing, so swallow and proceed.
    }
  }
  // Best-effort toast before the navigation — helps users who briefly
  // see the redirect flash understand what's happening. The import is
  // dynamic so the auth module stays usable from server components
  // that don't bundle sonner. Only when there was a session to expire:
  // a first visit being told its session expired is just confusing.
  if (reason && typeof window !== 'undefined') {
    // Read the user's preferred language straight from localStorage —
    // we can't call React hooks from this non-component path. Falls
    // back to English if no choice has been persisted yet.
    let msg = 'Session expired. Please sign in again.';
    try {
      const lang = window.localStorage.getItem('meo_chat_lang') || 'en';
      const translated: Record<string, string> = {
        en: 'Session expired. Please sign in again.',
        ar: 'انتهت الجلسة — جارٍ التحويل لتسجيل الدخول',
        hi: 'सत्र समाप्त हो गया — साइन इन के लिए रीडायरेक्ट हो रहा है',
        nl: 'Sessie verlopen — wordt doorgestuurd naar aanmelden',
      };
      msg = translated[lang] || msg;
    } catch {}
    import('sonner')
      .then(({ toast }) => {
        toast.info(msg, { duration: 2000 });
      })
      .catch(() => {});
  }
  window.location.assign(signInPath());
}


/** Fetch wrapper that handles the whole auth dance for client-side calls.
 *  - Attaches Authorization: Bearer <id_token> (refreshes if expired).
 *  - On 401, tries one refresh, retries, and if still 401 redirects to
 *    Cognito Hosted UI login. Callers never see a surviving 401 —
 *    either the call succeeds, or the tab navigates away.
 *  - Any non-401 failure returns the Response unchanged so the caller
 *    can handle status-specific logic (404, 500, etc.).
 *
 *  Use for every authenticated fetch in the web app — hand-rolling
 *  bearer headers at 15 call sites is how 401s end up dead-ending on
 *  broken pages instead of funneling back through login.
 */
export async function apiFetch(
  input: string | URL | Request,
  init: RequestInit = {},
): Promise<Response> {
  const tryOnce = async (): Promise<Response> => {
    const token = await getValidIdToken();
    if (!token) {
      redirectToLogin('session_expired');
      // Return a Response-ish shape so TS callers don't need to handle
      // undefined — the navigation has already started and this promise
      // never actually settles in practice.
      return new Response(null, { status: 401 });
    }
    const headers = new Headers(init.headers || {});
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type') && typeof init.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(input, { ...init, headers });
  };

  let resp = await tryOnce();
  if (resp.status !== 401) return resp;

  // First 401 — refresh token and retry once. Refresh can legitimately
  // fail (token revoked, rotated by another tab, network flake) in which
  // case we send the user to login rather than retry-storming.
  const refreshed = await refreshIdToken();
  if (!refreshed) {
    redirectToLogin('refresh_failed');
    return resp;
  }
  resp = await tryOnce();
  if (resp.status === 401) {
    redirectToLogin('still_unauthorized');
  }
  return resp;
}


/** Decode JWT payload without verification (client-side only). Returns sub (Cognito user id). */
export function getSubFromIdToken(idToken: string): string | null {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1]));
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

/** Decode JWT payload without verification (client-side only). Returns email claim. */
export function getEmailFromIdToken(idToken: string): string | null {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1]));
    return payload.email ?? null;
  } catch {
    return null;
  }
}

/** Decode JWT payload without verification (client-side only).
 *  Returns the user's display name from standard OIDC claims,
 *  falling back to email local-part if no name claims are present. */
export function getNameFromIdToken(idToken: string): string | null {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const p = JSON.parse(atob(parts[1]));
    if (p.name) return p.name;
    if (p.given_name || p.family_name) return [p.given_name, p.family_name].filter(Boolean).join(' ');
    if (p.email) return p.email.split('@')[0];
    return null;
  } catch {
    return null;
  }
}


// ── Email/password auth (native parity with meo-mobile's authService.ts) ──
// These POST to this app's own /api/auth/* routes (never directly to
// Cognito): this web app's Cognito client has a secret, so every raw
// Cognito call needs a server-computed SECRET_HASH -- see
// chatbot-rag/app/api/auth_password.py, which the /api/auth/* routes proxy
// to. Mobile's equivalents call Cognito directly since its client has no
// secret; the METHODS match (register/verify/login/forgot/reset), the
// transport differs for that one reason.

export interface PasswordAuthTokens {
  id_token: string;
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
}

/** Raised by postAuth() on a non-2xx response. `code` is the raw Cognito
 *  exception name (e.g. "NotAuthorizedException") when the backend supplied
 *  one -- see authErrorMessage() in SignInPanel.tsx for the mapping table. */
export class AuthRequestError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'AuthRequestError';
    this.code = code;
  }
}

async function postAuth<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({} as any));
  if (!res.ok) {
    const detail = data?.detail ?? data;
    throw new AuthRequestError(detail?.message || 'Request failed', detail?.error);
  }
  return data as T;
}

export function registerAccount(email: string, password: string, name?: string): Promise<{ ok: true }> {
  return postAuth('register', { email, password, name });
}

export function confirmSignup(email: string, code: string): Promise<{ ok: true }> {
  return postAuth('confirm-signup', { email, code });
}

export function resendConfirmationCode(email: string): Promise<{ ok: true }> {
  return postAuth('resend-code', { email });
}

/** An account someone else created (e.g. a demo or invited practitioner)
 *  must choose its own password before the first sign-in. */
export interface NewPasswordChallenge { challenge: 'NEW_PASSWORD_REQUIRED'; session: string }

export function loginWithPassword(email: string, password: string): Promise<PasswordAuthTokens | NewPasswordChallenge> {
  return postAuth('login', { email, password });
}

export function completeNewPassword(email: string, session: string, newPassword: string): Promise<PasswordAuthTokens> {
  return postAuth('new-password', { email, session, new_password: newPassword });
}

/** Store a signed-in session's tokens. */
export function storeTokens(t: PasswordAuthTokens): void {
  storeIdToken(t.id_token);
  if (t.refresh_token) storeRefreshToken(t.refresh_token);
}

/** Where a signed-out visitor signs in, on our own pages: the portal gates
 *  every portal path itself, the patient app signs in at its root. */
export function signInPath(): string {
  if (typeof window === 'undefined') return '/';
  const { hostname, pathname } = window.location;
  const portal = hostname.startsWith('clinician.') || pathname.startsWith('/clinician');
  return portal ? pathname + window.location.search : '/';
}

/** Sign out without leaving our domain: revoke the session on the server
 *  (so its refresh token can't be used again), clear this browser, then
 *  land on our own sign-in. Revocation is best effort and never blocks. */
export async function signOut(to?: string): Promise<void> {
  const refresh = getRefreshToken();
  const federated = isFederatedToken(getIdToken());
  clearIdToken();
  if (refresh) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 2500);
    await fetch('/api/auth/logout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }), signal: ctl.signal, keepalive: true,
    }).catch(() => {});
    clearTimeout(timer);
  }
  if (typeof window === 'undefined') return;
  // Google and Apple sign-ins leave a session cookie on our auth domain; if
  // it survived, the next person to tap "Continue with Google" on a shared
  // computer would be signed in as this one. Clear it with an invisible
  // bounce through auth.meterbolic.com/logout, which lands on this origin.
  if (federated) { window.location.replace(getLogoutUrl()); return; }
  window.location.replace(to ?? signInPath());
}

/** True when a token came from Google or Apple rather than a password. */
export function isFederatedToken(idToken: string | null): boolean {
  if (!idToken) return false;
  try {
    const claims = JSON.parse(atob(idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return Array.isArray(claims.identities) && claims.identities.length > 0;
  } catch {
    return false;
  }
}

export function requestPasswordReset(email: string): Promise<{ ok: true }> {
  return postAuth('forgot-password', { email });
}

export function confirmPasswordReset(email: string, code: string, newPassword: string): Promise<{ ok: true }> {
  return postAuth('confirm-forgot-password', { email, code, new_password: newPassword });
}
