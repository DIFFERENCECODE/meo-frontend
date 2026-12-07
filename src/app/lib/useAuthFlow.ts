'use client';

/**
 * The sign-in state machine, shared by the patient app (SignInPanel) and the
 * practitioner portal (PortalSignIn). Headless: it owns the steps, the
 * calls and the wording of every error; each surface draws it in its own
 * design. Nobody leaves our domain: every call goes to /api/auth/*, which
 * our backend turns into identity-provider calls (white-labelled auth).
 *
 *   login ──ok──────────────────────────────► signed in
 *     │ └─ account we created ─► newPassword ─► signed in
 *     │ └─ email not verified ─► verify ──────► signed in (password still held)
 *     ├─► register ─► verify ─► signed in
 *     └─► forgot ─► confirmReset ─► signed in
 *
 * After a verify or a reset the person is signed straight in with the
 * password they just typed, instead of being asked to type it again.
 */

import { FormEvent, useState } from 'react';
import {
  AuthRequestError,
  completeNewPassword,
  confirmPasswordReset,
  confirmSignup,
  loginWithPassword,
  registerAccount,
  requestPasswordReset,
  resendConfirmationCode,
  type PasswordAuthTokens,
} from './auth';

export type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'confirmReset' | 'newPassword';

export const PASSWORD_RULE = 'At least 8 characters, with upper and lower case letters, a number and a symbol.';

/** Plain words for each identity-provider error name. Never echoes the
 *  provider's own message, which can name the provider. */
export function authErrorMessage(err: unknown): string {
  const code = err instanceof AuthRequestError ? err.code : undefined;
  switch (code) {
    case 'NotAuthorizedException':
    case 'UserNotFoundException':
      return 'Incorrect email or password.';
    case 'UserNotConfirmedException':
      return 'Please verify your email first. We just sent you a new code.';
    case 'UsernameExistsException':
      return 'An account with that email already exists. Sign in instead.';
    case 'InvalidPasswordException':
      return `That password is too weak. ${PASSWORD_RULE}`;
    case 'CodeMismatchException':
      return 'That code is incorrect.';
    case 'ExpiredCodeException':
      return 'That code has expired. Request a new one.';
    case 'LimitExceededException':
    case 'TooManyRequestsException':
    case 'TooManyFailedAttemptsException':
      return 'Too many attempts. Wait a few minutes and try again.';
    case 'InvalidParameterException':
      return 'Please check the details you entered.';
    case 'UnexpectedChallenge':
      return 'This account can’t sign in with a password. Try Google or Apple, or contact support.';
    case 'ServiceUnavailable':
      return 'Sign-in is unavailable right now. Try again in a minute.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

/** Mirrors the user pool's password policy, so most mistakes are caught
 *  before a round trip. The server still enforces it. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 8 || !/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) {
    return `Password needs more. ${PASSWORD_RULE}`;
  }
  return null;
}

export function useAuthFlow(onAuthenticated: (t: PasswordAuthTokens) => void, initial: AuthMode = 'login', initialEmail = '') {
  const [mode, setMode] = useState<AuthMode>(initial);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [session, setSession] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const clean = () => email.trim().toLowerCase();

  const go = (next: AuthMode) => {
    setMode(next);
    setError('');
    setInfo('');
    setCode('');
    setNewPassword('');
  };

  /** Run one step: guard, spinner, and the error wording in one place. */
  const step = async (fn: () => Promise<void>) => {
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      await fn();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const signIn = async (e: string, pw: string) => {
    const r = await loginWithPassword(e, pw);
    if ('challenge' in r) {
      setSession(r.session);
      setPassword('');
      go('newPassword');
      setInfo('Choose your own password to finish setting up your account.');
      return;
    }
    onAuthenticated(r);
  };

  const login = (ev?: FormEvent) => {
    ev?.preventDefault();
    const e = clean();
    if (!e) return setError('Please enter your email.');
    if (!password) return setError('Please enter your password.');
    return step(async () => {
      try {
        await signIn(e, password);
      } catch (err) {
        if (err instanceof AuthRequestError && err.code === 'UserNotConfirmedException') {
          await resendConfirmationCode(e).catch(() => {});
          go('verify');
          setInfo('Please verify your email first. We just sent you a new code.');
          return;
        }
        throw err;
      }
    });
  };

  const register = (ev?: FormEvent) => {
    ev?.preventDefault();
    const e = clean();
    if (!e) return setError('Please enter your email.');
    const bad = passwordProblem(password);
    if (bad) return setError(bad);
    return step(async () => {
      await registerAccount(e, password, name.trim() || undefined);
      go('verify');
      setInfo('Check your email for a 6-digit code.');
    });
  };

  const verify = (ev?: FormEvent) => {
    ev?.preventDefault();
    if (code.trim().length !== 6) return setError('Please enter the 6-digit code.');
    return step(async () => {
      const e = clean();
      await confirmSignup(e, code.trim());
      if (password) {
        await signIn(e, password);
        return;
      }
      go('login');
      setInfo('Your email is verified. Sign in to continue.');
    });
  };

  const resend = () =>
    step(async () => {
      await resendConfirmationCode(clean());
      setInfo('A new code is on its way.');
    });

  const forgot = (ev?: FormEvent) => {
    ev?.preventDefault();
    const e = clean();
    if (!e) return setError('Please enter your email.');
    return step(async () => {
      await requestPasswordReset(e);
      go('confirmReset');
      setInfo('If an account exists for that email, a reset code is on its way.');
    });
  };

  const confirmReset = (ev?: FormEvent) => {
    ev?.preventDefault();
    if (code.trim().length !== 6) return setError('Please enter the 6-digit code.');
    const bad = passwordProblem(newPassword);
    if (bad) return setError(bad);
    return step(async () => {
      const e = clean();
      await confirmPasswordReset(e, code.trim(), newPassword);
      await signIn(e, newPassword);
    });
  };

  const setFirstPassword = (ev?: FormEvent) => {
    ev?.preventDefault();
    const bad = passwordProblem(newPassword);
    if (bad) return setError(bad);
    return step(async () => {
      try {
        onAuthenticated(await completeNewPassword(clean(), session, newPassword));
      } catch (err) {
        // The challenge session lasts minutes; past that, start again.
        if (err instanceof AuthRequestError && err.code === 'NotAuthorizedException') {
          go('login');
          setError('That took too long. Sign in again with your temporary password.');
          return;
        }
        throw err;
      }
    });
  };

  return {
    mode, go, loading, error, info,
    email, setEmail, password, setPassword, name, setName,
    code, setCode: (v: string) => setCode(v.replace(/\D/g, '').slice(0, 6)),
    newPassword, setNewPassword,
    login, register, verify, resend, forgot, confirmReset, setFirstPassword,
  };
}
