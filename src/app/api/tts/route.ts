// src/app/api/tts/route.ts
//
// Text-to-speech endpoint: the server seam where MeO's spoken replies
// are synthesised. The frontend (useVoiceOutput, 'server' provider)
// POSTs { text, lang } and expects an audio stream back.
//
// Why this lives server-side: a cloned voice (Arup's) is a MODEL, not a
// browser capability. The browser can speak in a generic system voice
// with zero backend, but to speak in Arup's voice we have to run the
// synthesis somewhere with the model. This route is that somewhere, and
// it is provider-pluggable so the serving decision (self-hosted
// Chatterbox on a GPU vs a hosted cloning API) can be made without the
// frontend ever changing.
//
// Configured by env:
//   TTS_PROVIDER      'elevenlabs' | 'chatterbox' | unset
//   For elevenlabs:   ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID (Arup's)
//   For chatterbox:   CHATTERBOX_TTS_URL (a service that returns audio)
//
// Until a provider is configured this returns 501, and the frontend
// falls back to (or stays on) the browser voice. Nothing here is a stub
// that pretends to work — an unconfigured server honestly says so.

import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

interface TtsBody {
  text?: string;
  lang?: string;
}

const MAX_CHARS = 4000;

export async function POST(req: NextRequest) {
  let body: TtsBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const text = (body.text || '').trim();
  if (!text) {
    return NextResponse.json({ error: 'text is required' }, { status: 400 });
  }
  if (text.length > MAX_CHARS) {
    return NextResponse.json({ error: `text exceeds ${MAX_CHARS} characters` }, { status: 413 });
  }

  const provider = (process.env.TTS_PROVIDER || '').toLowerCase();

  try {
    if (provider === 'elevenlabs') {
      return await synthElevenLabs(text);
    }
    if (provider === 'chatterbox') {
      return await synthChatterbox(text, body.lang);
    }
  } catch (err) {
    console.error('[tts] synthesis failed:', err);
    return NextResponse.json({ error: 'Synthesis failed' }, { status: 502 });
  }

  // No provider wired yet. The client treats 501 as "use the browser
  // voice" rather than an error toast.
  return NextResponse.json(
    { error: 'No TTS provider configured. Set TTS_PROVIDER to enable spoken replies in a cloned voice.' },
    { status: 501 },
  );
}

/**
 * ElevenLabs — hosted voice cloning. ELEVENLABS_VOICE_ID is the id of
 * Arup's cloned voice in the account. No GPU to run; billed per
 * character. The likely production path.
 */
async function synthElevenLabs(text: string): Promise<Response> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  if (!apiKey || !voiceId) {
    return NextResponse.json({ error: 'ElevenLabs not fully configured' }, { status: 501 });
  }
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_turbo_v2_5',
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
    },
  );
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => '');
    console.error('[tts] elevenlabs error:', res.status, detail.slice(0, 300));
    return NextResponse.json({ error: 'Upstream TTS error' }, { status: 502 });
  }
  return new Response(res.body, {
    status: 200,
    headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' },
  });
}

/**
 * Chatterbox — the model that actually produced Arup's clone
 * (brag-output-v5). Self-hosted: needs a GPU service reachable at
 * CHATTERBOX_TTS_URL that accepts { text } and returns audio bytes.
 * Higher fidelity to the reference clip, heavier to operate.
 */
async function synthChatterbox(text: string, lang?: string): Promise<Response> {
  const url = process.env.CHATTERBOX_TTS_URL;
  if (!url) {
    return NextResponse.json({ error: 'Chatterbox service URL not set' }, { status: 501 });
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, lang }),
  });
  if (!res.ok || !res.body) {
    console.error('[tts] chatterbox error:', res.status);
    return NextResponse.json({ error: 'Upstream TTS error' }, { status: 502 });
  }
  const contentType = res.headers.get('content-type') || 'audio/wav';
  return new Response(res.body, {
    status: 200,
    headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store' },
  });
}
