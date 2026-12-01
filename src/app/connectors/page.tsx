'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { ConnectorsV2 } from '@/components/v2/ConnectorsV2';

export default function Page() {
  return (
    <AppShell askPlaceholder="Ask MeO about your data…">
      <ConnectorsV2 />
    </AppShell>
  );
}
