'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { DrSenV2 } from '@/components/v2/DrSenV2';

export default function Page() {
  return (
    <AppShell askPlaceholder="Ask MeO before you message your practitioner…">
      <DrSenV2 />
    </AppShell>
  );
}
