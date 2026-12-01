'use client';

/**
 * useVoiceInput: dictation that works in every browser.
 *
 * The browser records the microphone itself (Web Audio, no speech service),
 * stops on a pause, and sends 16 kHz mono PCM to /api/voice/transcribe, where
 * the backend transcribes it with AWS Transcribe (London). Browser speech
 * recognition was dropped (2026-11-28) because it sends audio to the browser
 * vendor's service, which Brave, Chromium and Firefox do not have.
 *
 * The transcript arrives once, as a final result, after the speaker stops:
 * `onResult(text, true)`. `transcribing` is true while it is on its way and
 * `level` (0 to 1) is the live microphone level for a meter.
 *
 * Errors are passed as translation keys (voice.*) so callers can localise them.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/app/lib/auth';

interface UseVoiceInputOptions {
  /** Fired with the transcript once the speaker stops (always final). */
  onResult: (transcript: string, isFinal: boolean) => void;
  /** Fired with a voice.* translation key or a message. */
  onError?: (message: string) => void;
  /** BCP-47 tag, e.g. "en-GB", "ar-SA". Default: the browser's language. */
  lang?: string;
  /** Kept for compatibility; recording always ends on a pause. */
  continuous?: boolean;
}

const RATE = 16000;
const SPEECH_RMS = 0.015;      // above this counts as speaking
const END_SILENCE_MS = 1400;   // a pause this long after speech ends the clip
const NO_SPEECH_MS = 8000;     // give up if nothing is said
const MAX_MS = 45000;          // hard cap per clip

/** Average-downsample to 16 kHz and convert to 16-bit little-endian PCM. */
function toPcm16(chunks: Float32Array[], from: number): ArrayBuffer {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const input = new Float32Array(total);
  let o = 0;
  for (const c of chunks) { input.set(c, o); o += c.length; }
  const ratio = from / RATE;
  const outLen = Math.floor(total / ratio);
  const out = new DataView(new ArrayBuffer(outLen * 2));
  for (let i = 0; i < outLen; i++) {
    const a = Math.floor(i * ratio), b = Math.min(total, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += input[j];
    const v = Math.max(-1, Math.min(1, sum / Math.max(1, b - a)));
    out.setInt16(i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return out.buffer;
}

export function useVoiceInput({ onResult, onError, lang }: UseVoiceInputOptions) {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [level, setLevel] = useState(0);
  const [isSupported, setIsSupported] = useState(false);

  const rec = useRef<{
    stream: MediaStream; ctx: AudioContext; proc: ScriptProcessorNode; chunks: Float32Array[];
    started: number; lastVoice: number; spoke: boolean; done: boolean;
  } | null>(null);
  const cb = useRef({ onResult, onError, lang });
  useEffect(() => { cb.current = { onResult, onError, lang }; }, [onResult, onError, lang]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    setIsSupported(typeof navigator.mediaDevices?.getUserMedia === 'function' && !!AC);
  }, []);

  const finish = useCallback(async () => {
    const r = rec.current;
    if (!r || r.done) return;
    r.done = true;
    rec.current = null;
    try { r.proc.disconnect(); } catch {}
    r.stream.getTracks().forEach((t) => t.stop());
    const rate = r.ctx.sampleRate;
    r.ctx.close().catch(() => {});
    setListening(false);
    setLevel(0);

    const samples = r.chunks.reduce((n, c) => n + c.length, 0);
    if (!r.spoke || samples < rate * 0.3) return;

    setTranscribing(true);
    try {
      const body = toPcm16(r.chunks, rate);
      const language = cb.current.lang || navigator.language || 'en-GB';
      const res = await apiFetch(`/api/voice/transcribe?lang=${encodeURIComponent(language)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body,
      });
      if (!res.ok) throw new Error(String(res.status));
      const { text } = await res.json();
      if (text && text.trim()) cb.current.onResult(text.trim(), true);
    } catch {
      cb.current.onError?.('voice.transcribe_failed');
    } finally {
      setTranscribing(false);
    }
  }, []);

  const start = useCallback(async () => {
    if (typeof window === 'undefined' || rec.current) return;
    if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') {
      cb.current.onError?.('voice.needs_https');
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function' || !AC) {
      cb.current.onError?.('voice.unsupported');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      const name = (e as { name?: string })?.name || '';
      cb.current.onError?.(name === 'NotFoundError' || name === 'DevicesNotFoundError' ? 'voice.no_mic' : 'voice.permission_denied');
      return;
    }

    const ctx = new AC();
    const source = ctx.createMediaStreamSource(stream);
    // ScriptProcessor is deprecated but runs everywhere without a separate
    // worklet file; a clip is seconds long, so its main-thread cost is fine.
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    const now = performance.now();
    const r = { stream, ctx, proc, chunks: [] as Float32Array[], started: now, lastVoice: now, spoke: false, done: false };
    rec.current = r;

    proc.onaudioprocess = (ev) => {
      if (r.done) return;
      const data = new Float32Array(ev.inputBuffer.getChannelData(0));
      r.chunks.push(data);
      let sq = 0;
      for (let i = 0; i < data.length; i++) sq += data[i] * data[i];
      const rms = Math.sqrt(sq / data.length);
      setLevel(Math.min(1, rms * 12));
      const t = performance.now();
      if (rms > SPEECH_RMS) { r.spoke = true; r.lastVoice = t; }
      if ((r.spoke && t - r.lastVoice > END_SILENCE_MS) || (!r.spoke && t - r.started > NO_SPEECH_MS) || t - r.started > MAX_MS) {
        finish();
      }
    };
    source.connect(proc);
    proc.connect(mute);
    mute.connect(ctx.destination);
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    setListening(true);
  }, [finish]);

  const stop = useCallback(() => { finish(); }, [finish]);
  const toggle = useCallback(() => { if (rec.current) finish(); else start(); }, [finish, start]);

  // Don't leave the mic hot when the screen goes away.
  useEffect(() => () => {
    const r = rec.current;
    if (!r) return;
    r.done = true;
    try { r.proc.disconnect(); } catch {}
    r.stream.getTracks().forEach((t) => t.stop());
    r.ctx.close().catch(() => {});
  }, []);

  return { listening, transcribing, level, start, stop, toggle, isSupported };
}

export default useVoiceInput;
