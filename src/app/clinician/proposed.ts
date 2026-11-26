/** Plan lines proposed by voice, waiting in a patient's After-the-session draft.
 *  Held in this browser until accepted or discarded; only accepted lines are sent. */
export interface Proposed { key: number; body: string; target: string | null; source: string; at: string }

const key = (pid: string) => `meo.proposed.${pid}`;

export function readProposed(pid: string): Proposed[] {
  try { return JSON.parse(localStorage.getItem(key(pid)) || '[]'); } catch { return []; }
}

export function writeProposed(pid: string, lines: Proposed[]): void {
  try { localStorage.setItem(key(pid), JSON.stringify(lines)); } catch { /* storage blocked: the line stays on the receipt */ }
}

export function addProposed(pid: string, line: Omit<Proposed, 'key' | 'at'>): void {
  writeProposed(pid, [...readProposed(pid), { ...line, key: Date.now(), at: new Date().toISOString() }]);
}
