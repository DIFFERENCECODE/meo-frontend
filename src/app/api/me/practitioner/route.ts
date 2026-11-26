import { NextRequest, NextResponse } from 'next/server';

const BACKEND_BASE = process.env.MEO_API_URL || 'http://127.0.0.1:8080/api';

/** Who the patient's assistant works for: a name, or null for a D2C user. */
export async function GET(request: NextRequest) {
  const auth = request.headers.get('authorization');
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const res = await fetch(`${BACKEND_BASE}/me/practitioner`, {
      headers: { Authorization: auth },
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (e) {
    console.error('[My Practitioner] GET', e);
    return NextResponse.json({ error: 'Backend unreachable' }, { status: 502 });
  }
}

/** Self-serve practitioner signup: grants the practitioner role to the caller. */
export async function POST(request: NextRequest) {
  const auth = request.headers.get('authorization');
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const res = await fetch(`${BACKEND_BASE}/me/practitioner`, {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: await request.text(),
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (e) {
    console.error('[Become practitioner] POST', e);
    return NextResponse.json({ error: 'Backend unreachable' }, { status: 502 });
  }
}
