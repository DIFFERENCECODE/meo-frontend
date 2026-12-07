'use client';

/**
 * Practitioner sign-up happens on the portal's own screens (Gate.tsx, Entry):
 * this path opens the portal with the create-account form already open.
 * On clinician.<env>.meterbolic.com this page is served at /register, and the
 * portal at /; on any other host the portal lives at /clinician.
 */

import { useEffect } from 'react';

export default function ClinicianRegisterRedirect() {
  useEffect(() => {
    const portal = window.location.pathname.startsWith('/register/clinician') ? '/clinician' : '/';
    window.location.replace(`${portal}?start=register`);
  }, []);
  return null;
}
