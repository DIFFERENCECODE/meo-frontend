'use client';

/**
 * useVoiceOutput — the spoken half of MeO's voice interface.
 *
 * useVoiceInput turns the user's speech into text. This turns MeO's
 * text replies back into speech, so the two together make voice a real
 * two-way interface rather than a one-way dictation box.
 *
 * Provider abstraction. The hook never cares HOW the audio is made:
 *
 *   'browser'  Speaks client-side via the Web Speech API
 *              (SpeechSynthesis). Free, instant, no backend, but a
 *              generic system voice. This is the default so the loop
 *              works everywhere today.
 *
 *   'server'   POSTs the text to /api/tts and plays the audio it
 *              returns. This is the seam Arup's cloned voice drops
 *              into: that voice is a MODEL, synthesised server-side,
 *              not a browser feature — the endpoint hands back an audio
 *              stream and nothing else in the UI changes.
 *
 * Chosen at build time via NEXT_PUBLIC_VOICE_PROVIDER ('browser' by
 * default). Everything the caller touches is identical either way:
 * speak(text), stop(), speaking, isSupported.
 *
 * Pattern: this mirrors useVoiceInput deliberately. One hook per
 * direction, both thin, both provider-agnostic at the call site.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type VoiceProvider = 'browser' | 'server';

interface UseVoiceOutputOptions {
  /** BCP-47 locale for the spoken voice. Defaults to the browser locale. */
  lang?: string;
  /** Fired with a translation-key or raw message if synthesis fails. */
  onError?: (message: string) => void;
}

interface UseVoiceOutput {
  /** Speak a block of text. Cancels anything already speaking. */
  speak: (text: string) => void;
  /** Stop immediately and clear the queue. */
  stop: () => void;
  /** True while audio is playing. */
  speaking: boolean;
  /** Whether spoken output is available in this environment. */
  isSupported: boolean;
  /** Which provider is active, for callers that want to label it. */
  provider: VoiceProvider;
}

const PROVIDER: VoiceProvider =
  (process.env.NEXT_PUBLIC_VOICE_PROVIDER as VoiceProvider) === 'server'
    ? 'server'
    : 'browser';

/**
 * Strip markdown and other noise so the voice reads prose, not syntax.
 * Without this the browser says "asterisk asterisk insulin asterisk
 * asterisk" and reads out raw URLs.
 */
function stripForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')            // fenced code blocks
    .replace(/`([^`]+)`/g, '$1')                // inline code
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')       // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')     // links -> link text
    .replace(/https?:\/\/\S+/g, ' ')             // bare URLs
    .replace(/[*_#>~|]/g, ' ')                   // md emphasis / headings / tables
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Split into sentence-sized chunks. Chrome's SpeechSynthesis silently
 * stops after ~15 seconds on a single long utterance; queueing short
 * utterances sidesteps that and keeps long clinical answers intact.
 */
function chunkForSpeech(text: string): string[] {
  const parts = text.match(/[^.!?。！？]+[.!?。！？]*/g) || [text];
  const chunks: string[] = [];
  let buf = '';
  for (const p of parts) {
    if ((buf + p).length > 200) {
      if (buf) chunks.push(buf.trim());
      buf = p;
    } else {
      buf += p;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.filter(Boolean);
}

export function useVoiceOutput({ lang, onError }: UseVoiceOutputOptions): UseVoiceOutput {
  const [speaking, setSpeaking] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const cachedLang = useRef<string | undefined>(lang);

  // Browser provider: a queue of pending utterances.
  const queueRef = useRef<string[]>([]);
  // Server provider: one audio element reused across calls.
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => { cachedLang.current = lang; }, [lang]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (PROVIDER === 'browser') {
      setIsSupported('speechSynthesis' in window);
      // Voices load async in Chrome; warm the list so we can match locale.
      try { window.speechSynthesis.getVoices(); } catch {}
    } else {
      // The server endpoint decides support at request time; assume
      // available and surface failures through onError.
      setIsSupported(true);
      audioRef.current = new Audio();
    }
  }, []);

  const pickVoice = useCallback((want?: string): SpeechSynthesisVoice | undefined => {
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return undefined;
      const target = (want || navigator.language || 'en').toLowerCase();
      return (
        voices.find((v) => v.lang?.toLowerCase() === target) ||
        voices.find((v) => v.lang?.toLowerCase().startsWith(target.split('-')[0])) ||
        undefined
      );
    } catch {
      return undefined;
    }
  }, []);

  // ── Browser provider ──────────────────────────────────────────────
  const speakNextBrowser = useCallback(() => {
    const next = queueRef.current.shift();
    if (!next) {
      setSpeaking(false);
      return;
    }
    const utter = new SpeechSynthesisUtterance(next);
    const lc = cachedLang.current;
    utter.lang = lc || navigator.language || 'en-US';
    const v = pickVoice(lc);
    if (v) utter.voice = v;
    utter.onend = () => speakNextBrowser();
    utter.onerror = (e: SpeechSynthesisErrorEvent) => {
      // 'interrupted'/'canceled' are our own stop(); not real failures.
      if (e?.error && e.error !== 'interrupted' && e.error !== 'canceled') {
        onError?.('voice.output_failed');
      }
      queueRef.current = [];
      setSpeaking(false);
    };
    window.speechSynthesis.speak(utter);
  }, [onError, pickVoice]);

  // ── Server provider ───────────────────────────────────────────────
  const speakServer = useCallback(async (text: string) => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      setSpeaking(true);
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: cachedLang.current }),
      });
      if (!res.ok) {
        setSpeaking(false);
        onError?.(res.status === 501 ? 'voice.output_unconfigured' : 'voice.output_failed');
        return;
      }
      const blob = await res.blob();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = URL.createObjectURL(blob);
      audio.src = objectUrlRef.current;
      audio.onended = () => setSpeaking(false);
      audio.onerror = () => { setSpeaking(false); onError?.('voice.output_failed'); };
      await audio.play();
    } catch {
      setSpeaking(false);
      onError?.('voice.output_failed');
    }
  }, [onError]);

  const stop = useCallback(() => {
    if (PROVIDER === 'browser') {
      queueRef.current = [];
      try { window.speechSynthesis.cancel(); } catch {}
    } else if (audioRef.current) {
      try { audioRef.current.pause(); audioRef.current.currentTime = 0; } catch {}
    }
    setSpeaking(false);
  }, []);

  const speak = useCallback((raw: string) => {
    if (typeof window === 'undefined') return;
    const text = stripForSpeech(raw || '');
    if (!text) return;
    stop();
    if (PROVIDER === 'browser') {
      queueRef.current = chunkForSpeech(text);
      setSpeaking(true);
      speakNextBrowser();
    } else {
      speakServer(text);
    }
  }, [speakNextBrowser, speakServer, stop]);

  // Never leave audio running after the component goes away.
  useEffect(() => {
    return () => {
      try {
        if (PROVIDER === 'browser') window.speechSynthesis.cancel();
        else audioRef.current?.pause();
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      } catch {}
    };
  }, []);

  return { speak, stop, speaking, isSupported, provider: PROVIDER };
}

export default useVoiceOutput;
