import { NextRequest, NextResponse } from 'next/server';

const BACKEND_BASE = process.env.MEO_API_URL || 'http://127.0.0.1:8080/api';

/** Dictation: raw 16 kHz PCM from the browser, transcribed by AWS Transcribe on the backend. */
export async function POST(request: NextRequest) {
  const auth = request.headers.get('authorization');
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const lang = request.nextUrl.searchParams.get('lang') || 'en-GB';
  try {
    const res = await fetch(`${BACKEND_BASE}/voice/transcribe?lang=${encodeURIComponent(lang)}`, {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/octet-stream' },
      body: await request.arrayBuffer(),
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (e) {
    console.error('[Transcribe] POST', e);
    return NextResponse.json({ error: 'Backend unreachable' }, { status: 502 });
  }
}
