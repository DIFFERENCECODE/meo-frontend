'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { LibraryV2 } from '@/components/v2/LibraryV2';

export default function Page() {
  return (
    <AppShell askPlaceholder="Ask MeO to explain something…">
      <LibraryV2 />
    </AppShell>
  );
}
