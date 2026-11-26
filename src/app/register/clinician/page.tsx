'use client';

/**
 * Practitioner sign-up now happens in the portal itself: Cognito email and
 * password, then a one-screen setup (src/app/clinician/Gate.tsx). The old
 * five-step form and its Stripe checkout are in git history (before
 * 2026-11-26) for when paid tiers return.
 */

import { useEffect } from 'react';
import { getSignupUrl } from '@/app/lib/auth';

export default function ClinicianRegisterRedirect() {
  useEffect(() => { window.location.replace(getSignupUrl()); }, []);
  return null;
}
