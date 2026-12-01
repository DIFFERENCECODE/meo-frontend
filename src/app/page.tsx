'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { RecordV2 } from '@/components/v2/RecordV2';

/**
 * The app's home is the patient's record (patient v2, handoff screen 1).
 * Chat lives at /chat; the record is the room you stand in.
 */
export default function Home() {
  return (
    <AppShell askPlaceholder="Ask MeO about this reading…">
      <RecordV2 />
    </AppShell>
  );
}
