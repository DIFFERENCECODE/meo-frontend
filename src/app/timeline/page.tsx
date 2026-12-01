'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { TimelineV2 } from '@/components/v2/TimelineV2';

export default function Page() {
  return (
    <AppShell askPlaceholder="Ask MeO about any day…">
      <TimelineV2 />
    </AppShell>
  );
}
