'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { TrendsV2 } from '@/components/v2/TrendsV2';

/** Trends (patient v2, handoff screen 3): small multiples on shared weeks. */
export default function TrendsPage() {
  return (
    <AppShell askPlaceholder="Ask MeO about any week…">
      <TrendsV2 />
    </AppShell>
  );
}
