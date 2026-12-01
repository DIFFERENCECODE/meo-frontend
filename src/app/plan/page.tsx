'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { PlanV2 } from '@/components/v2/PlanV2';

export default function Page() {
  return (
    <AppShell askPlaceholder="Ask MeO about your plan…">
      <PlanV2 />
    </AppShell>
  );
}
