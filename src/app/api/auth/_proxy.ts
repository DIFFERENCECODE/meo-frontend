import { NextRequest, NextResponse } from 'next/server';

const BACKEND_BASE = process.env.MEO_API_URL || 'http://127.0.0.1:8080/api';

/** Forward one auth call to the backend, which talks to the identity
 *  provider. Passes the visitor's IP on: without it every request reaches the
 *  backend from 127.0.0.1 and all visitors share one rate-limit allowance.
 *  Never logs the body (it carries passwords). */
export async function proxyAuth(req: NextRequest, path: string) {
  const body = await req.text();
  const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '';
  try {
    const resp = await fetch(`${BACKEND_BASE}/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(ip ? { 'X-Forwarded-For': ip } : {}) },
      body,
      cache: 'no-store',
    });
    const data = await resp.json().catch(() => ({}));
    return NextResponse.json(data, { status: resp.status });
  } catch {
    return NextResponse.json({ detail: { error: 'ServiceUnavailable', message: 'Sign-in is unavailable right now. Try again in a minute.' } }, { status: 503 });
  }
}
