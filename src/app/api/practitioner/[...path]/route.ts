import { NextRequest, NextResponse } from 'next/server';

const BACKEND_BASE = process.env.MEO_API_URL || 'http://127.0.0.1:8080/api';

/** Practitioner portal API (settings, activity, Talk to MeO, decisions), passed through with the caller's token. */
async function proxy(request: NextRequest, path: string[]) {
  const auth = request.headers.get('authorization');
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const url = `${BACKEND_BASE}/practitioner/${path.map(encodeURIComponent).join('/')}`;
  const init: RequestInit = { method: request.method, headers: { Authorization: auth } };
  if (request.method !== 'GET') {
    const body = await request.text();
    if (body) init.headers = { Authorization: auth, 'Content-Type': 'application/json' };
    if (body) init.body = body;
  }
  try {
    const res = await fetch(url, init);
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (e) {
    console.error(`[Practitioner] ${request.method} ${path.join('/')}`, e);
    return NextResponse.json({ error: 'Backend unreachable' }, { status: 502 });
  }
}

type Ctx = { params: Promise<{ path: string[] }> };
export async function GET(r: NextRequest, { params }: Ctx) { return proxy(r, (await params).path); }
export async function PUT(r: NextRequest, { params }: Ctx) { return proxy(r, (await params).path); }
export async function POST(r: NextRequest, { params }: Ctx) { return proxy(r, (await params).path); }
