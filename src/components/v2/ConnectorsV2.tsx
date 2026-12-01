'use client';

/**
 * Connectors, patient v2 (handoff screen 8). One row per source: what it
 * sends and what has actually arrived. A browser can't hold a phone's health
 * permissions, so phone sources point to the MeO app instead of offering a
 * switch that would do nothing.
 */

import React from 'react';
import { C, Label, Page, Row, drName, useJSON, usePractitioner } from './kit';

interface Source { id: string; label: string; detail: string; status: string; status_text: string; connect_on: string; connect_note?: string }
interface Payload { sources: Source[]; note: string; sharing_note: string }

const STATE: Record<string, { t: string; c: string }> = {
  connected: { t: 'Connected', c: C.lime }, available: { t: 'Not connected', c: C.faint }, planned: { t: 'Coming', c: C.faint },
};

export function ConnectorsV2() {
  const { data, loading } = useJSON<Payload>('/api/me/connectors');
  const pr = usePractitioner();
  const dr = drName(pr.data?.practitioner?.name);
  const sources = data?.sources ?? [];
  const live = sources.filter((s) => s.status === 'connected').length;

  return (
    <Page title="Connectors" sub={`Where your data comes from. ${live ? `${live} source${live === 1 ? ' is' : 's are'} sending data.` : 'Nothing has arrived yet.'} Turning a source off stops new data only; what’s already on your record stays.`}>
      <section data-tour="connectors-list">
        {loading && !data && <p style={{ color: C.mut }}>Checking your sources…</p>}
        {sources.map((s) => {
          const st = STATE[s.status] ?? STATE.available;
          return (
            <Row key={s.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr) auto', gap: 18, alignItems: 'center', padding: '18px 0' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                <span style={{ fontSize: 17, fontWeight: 600 }}>{s.label}</span>
                <span style={{ fontSize: 14, color: C.mut }}>{s.detail}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: st.c }}>{st.t}</span>
                <span style={{ fontSize: 13, color: C.faint }}>{s.status_text}</span>
              </div>
              <span style={{ fontSize: 13, color: s.connect_on === 'phone' ? C.device : C.mut, border: `1px solid ${s.connect_on === 'phone' ? '#3d7c84' : C.ctl}`, borderRadius: 999, padding: '6px 12px', whiteSpace: 'nowrap' }}>
                {s.connect_on === 'phone' ? 'In the MeO phone app' : s.connect_on === 'clinic' ? 'Through your clinic' : 'On web and phone'}
              </span>
            </Row>
          );
        })}
      </section>
      <section data-tour="connectors-sharing" className="v2-2col">
        <div>
          <Label>Who sees this</Label>
          <p style={{ fontSize: 15, lineHeight: 1.55, color: C.body, marginTop: 10 }}>{data?.sharing_note || `Your readings are shared with ${dr}. Sleep, steps and meals are separate, and off until you turn sharing on in the phone app.`}</p>
        </div>
        <div>
          <Label>When a source goes quiet</Label>
          <p style={{ fontSize: 15, lineHeight: 1.55, color: C.body, marginTop: 10 }}>Nothing is filled in for you. A week with no data shows as “nothing recorded”, never as zero and never as something you didn’t do.</p>
        </div>
      </section>
    </Page>
  );
}

export default ConnectorsV2;
