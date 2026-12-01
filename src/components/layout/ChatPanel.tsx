'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Send, Plus, SlidersHorizontal, FlaskConical, ChevronDown, Mic, BookOpen, PanelRight, Volume2, VolumeX } from 'lucide-react';
import { useTheme } from '@/theme/ThemeProvider';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { ThinkingTrace, type TraceStep } from '@/components/chat/ThinkingTrace';
import { LanguagePicker, type SupportedLang, getLangMeta } from '@/components/layout/LanguagePicker';
import useVoiceInput from '@/hooks/useVoiceInput';
import useVoiceOutput from '@/hooks/useVoiceOutput';
import { useTranslation } from '@/i18n/LanguageContext';
import { ProfileMenu } from '@/components/layout/ProfileMenu';
import SuggestionTicker from '@/components/layout/SuggestionTicker';
import LibraryPanel from '@/components/layout/LibraryPanel';
import { useMyPractitioner } from '@/components/record/PractitionerNotes';

// Types
export type Message = {
  role: 'user' | 'assistant';
  content: string;
  /** Optional agent trace — tool calls, retrievals, analysis steps that
      led to this response. Rendered as a Claude-style collapsible
      section above the markdown body. Populated by chatbot-rag's
      /api/chat response and carried through MeOApp state. */
  steps?: TraceStep[];
};

// ── Inline tooltip wrapper ────────────────────────────────────────────────────
// Appears below (header icons) or above (footer/toolbar icons) on hover.
// Pure CSS — no portal, no library.
function Tip({
  label,
  children,
  position = 'bottom',
}: {
  label: string;
  children: React.ReactNode;
  position?: 'bottom' | 'top';
}) {
  const { colors } = useTheme();
  const positionClasses =
    position === 'bottom'
      ? 'top-full mt-2 translate-y-1 group-hover:translate-y-0'
      : 'bottom-full mb-2 -translate-y-1 group-hover:translate-y-0';
  return (
    <div className="relative group flex items-center justify-center">
      {children}
      <span
        className={cn(
          'pointer-events-none absolute left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-[9px] whitespace-nowrap',
          'opacity-0 group-hover:opacity-100 transition-all duration-150 z-[9999]',
          positionClasses,
        )}
        style={{
          backgroundColor: colors.card,
          color: colors.foreground,
          border: `1px solid ${colors.cardBorder}`,
          boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
          fontSize: 13,
          fontWeight: 500,
          letterSpacing: '0.01em',
        }}
      >
        {label}
      </span>
    </div>
  );
}

// Blood Droplet SVG Component
function BloodDroplet({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" style={style}>
      <path d="M12 2C12 2 5 10 5 15C5 19.4183 8.13401 23 12 23C15.866 23 19 19.4183 19 15C19 10 12 2 12 2Z" />
    </svg>
  );
}

// Eos Logo - Dawn-inspired rising sun
function EosSunLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      <defs>
        <linearGradient id="dawnGradient" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#f472b6" />
          <stop offset="100%" stopColor="#fbbf24" />
        </linearGradient>
      </defs>
      {/* Semi-circle sun */}
      <path 
        d="M4 18 C4 12 8 6 12 6 C16 6 20 12 20 18" 
        stroke="url(#dawnGradient)" 
        strokeWidth="2" 
        fill="none"
      />
      {/* Sun rays */}
      <line x1="12" y1="2" x2="12" y2="4" stroke="url(#dawnGradient)" strokeWidth="2" strokeLinecap="round" />
      <line x1="5" y1="5" x2="6.5" y2="6.5" stroke="url(#dawnGradient)" strokeWidth="2" strokeLinecap="round" />
      <line x1="19" y1="5" x2="17.5" y2="6.5" stroke="url(#dawnGradient)" strokeWidth="2" strokeLinecap="round" />
      {/* Horizon line */}
      <line x1="2" y1="18" x2="22" y2="18" stroke="url(#dawnGradient)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Logo({ 
  size = 'large', 
  onClick,
  vendor = 'meterbolic'
}: { 
  size?: 'large' | 'small'; 
  onClick?: () => void;
  vendor?: 'meterbolic' | 'eos';
}) {
  const { theme, colors } = useTheme();
  
  const content = (
    <>
      <span 
        className={cn(
          "font-bold",
          size === 'large' ? "text-5xl" : "text-xl"
        )}
        style={{ color: colors.foreground }}
      >
        {vendor === 'eos' ? 'MeO for Eos' : 'MeO'}
      </span>
      {vendor === 'meterbolic' && (
        <BloodDroplet 
          className={cn(
            size === 'large' ? "w-10 h-10" : "w-5 h-5"
          )}
          style={{ color: colors.primary }}
        />
      )}
      {vendor === 'eos' && (
        <EosSunLogo 
          className={cn(
            size === 'large' ? "w-10 h-10 ml-2" : "w-5 h-5 ml-1"
          )}
        />
      )}
    </>
  );

  if (onClick) {
    return (
      <button onClick={onClick} className="flex items-center gap-0 hover:opacity-80 transition-opacity">
        {content}
      </button>
    );
  }

  return <div className="flex items-center gap-0">{content}</div>;
}

interface ChatPanelProps {
  messages: Message[];
  input: string;
  loading: boolean;
  isActive: boolean;
  onInputChange: (value: string) => void;
  onSendMessage: (e?: React.FormEvent, prefill?: string) => void;
  onRefresh?: () => void;
  /** Current chat language (BCP-47 short code). Drives voice-input
   *  locale and is sent to chatbot-rag so the LLM replies in the
   *  same language. */
  language: SupportedLang;
  onLanguageChange: (lang: SupportedLang) => void;
  className?: string;
  /** True on the user's very first session — used to show induction prompts. */
  isNewUser?: boolean;
  /** Externally controlled library open state (driven by LeftPanel Library button). */
  isLibraryOpen?: boolean;
  onLibraryOpen?: () => void;
  onLibraryClose?: () => void;
}

export function ChatPanel({
  messages,
  input,
  loading,
  isActive,
  onInputChange,
  onSendMessage,
  onRefresh,
  language,
  onLanguageChange,
  className,
  isNewUser = false,
  isLibraryOpen: externalLibraryOpen,
  onLibraryOpen: externalOpenLibrary,
  onLibraryClose: externalCloseLibrary,
}: ChatPanelProps) {
  const { theme, colors, vendor, isLeftPanelOpen, isRightPanelOpen, toggleRightPanel, userRole } = useTheme();
  const practitioner = useMyPractitioner();

  const stripPhaseTag = (s: string) => s.replace(/^\[[A-Z_]+\]\s*\n?/, '');

  // Show induction prompts for new users or those still in demo (pre-activation) mode
  const tickerPhase: 'induction' | 'general' =
    (userRole === 'demo' || isNewUser) ? 'induction' : 'general';
  const { t } = useTranslation();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [localLibraryOpen, setLocalLibraryOpen] = useState(false);

  // Merge external (LeftPanel) and local (header button) open state
  const isLibraryOpen = externalLibraryOpen ?? localLibraryOpen;
  const openLibrary = () => { externalOpenLibrary ? externalOpenLibrary() : setLocalLibraryOpen(true); };
  const closeLibrary = () => { externalCloseLibrary ? externalCloseLibrary() : setLocalLibraryOpen(false); };

  // Library panel resize — same pointer-capture pattern as ThreePanelLayout.
  const [libWidthPct, setLibWidthPct] = useState(28);
  const libContainerRef = useRef<HTMLDivElement>(null);
  const libDragRef = useRef<{ startX: number; startWidthPx: number } | null>(null);
  const [libIsDragging, setLibIsDragging] = useState(false);

  const onLibHandlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!libContainerRef.current) return;
    const w = libContainerRef.current.getBoundingClientRect().width;
    libDragRef.current = { startX: e.clientX, startWidthPx: (libWidthPct / 100) * w };
    setLibIsDragging(true);
  }, [libWidthPct]);

  const onLibHandlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!libDragRef.current || !libContainerRef.current) return;
    const w = libContainerRef.current.getBoundingClientRect().width;
    const dx = libDragRef.current.startX - e.clientX;
    const newPct = Math.min(45, Math.max(20, ((libDragRef.current.startWidthPx + dx) / w) * 100));
    setLibWidthPct(newPct);
  }, []);

  const onLibHandlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    libDragRef.current = null;
    setLibIsDragging(false);
  }, []);

  // Voice input — Web Speech API dictation. Each interim chunk overwrites
  // the "live transcript" portion of the input; each final chunk becomes
  // permanent and the next utterance appends to it. We track what was in
  // the input BEFORE dictation started so we can restore the caret when
  // the user cancels mid-stream.
  const baseInputRef = useRef<string>(input);
  const liveTranscriptRef = useRef<string>('');
  const langMeta = getLangMeta(language);
  const { listening, toggle: toggleVoice, isSupported: voiceSupported } = useVoiceInput({
    lang: langMeta.bcp47,
    onResult: (transcript, isFinal) => {
      if (isFinal) {
        baseInputRef.current = (baseInputRef.current + ' ' + transcript).trim() + ' ';
        liveTranscriptRef.current = '';
        onInputChange(baseInputRef.current);
      } else {
        liveTranscriptRef.current = transcript;
        onInputChange(baseInputRef.current + transcript);
      }
    },
    onError: (msg) => {
      // If the hook passes a translation key (voice.xxx), look it up;
      // otherwise surface the raw message as-is.
      const text = msg.startsWith('voice.') ? t(msg) : msg;
      toast.error(text);
    },
  });

  // Surface a transient toast when the mic turns on / off so the user
  // never has to guess whether their click registered. `id` is fixed
  // so successive toggles update the same toast instead of stacking.
  const prevListeningRef = useRef(false);
  useEffect(() => {
    if (listening && !prevListeningRef.current) {
      toast.info(t('voice.listening', { language: langMeta.nativeLabel }), {
        id: 'voice-status',
        duration: 2000,
      });
    } else if (!listening && prevListeningRef.current) {
      toast.dismiss('voice-status');
    }
    prevListeningRef.current = listening;
  }, [listening, langMeta.nativeLabel, t]);

  // Keep the voice base in sync when the user types or we reset the field.
  useEffect(() => {
    if (!listening) baseInputRef.current = input;
  }, [input, listening]);

  // Voice output — the spoken half of the interface. When enabled, each
  // completed assistant reply is read aloud. Provider-agnostic: the
  // browser's own voice today, Arup's cloned voice once /api/tts serves
  // it (see useVoiceOutput). Opt-in and remembered per browser.
  const SPEAK_KEY = 'meo_voice_output';
  const [speakReplies, setSpeakReplies] = useState(false);
  const lastSpokenRef = useRef<number>(-1);
  const { speak, stop: stopSpeaking, speaking, isSupported: speakSupported } = useVoiceOutput({
    lang: langMeta.bcp47,
    onError: (msg) => {
      // 'unconfigured' is expected until a cloned-voice provider is wired
      // and the browser voice covers it, so stay quiet on that one.
      if (msg === 'voice.output_unconfigured') return;
      toast.error(msg.startsWith('voice.') ? t(msg) : msg);
    },
  });

  // Restore the saved preference once on mount.
  useEffect(() => {
    try {
      if (window.localStorage.getItem(SPEAK_KEY) === '1') setSpeakReplies(true);
    } catch {}
  }, []);

  const toggleSpeakReplies = useCallback(() => {
    setSpeakReplies((on) => {
      const next = !on;
      try { window.localStorage.setItem(SPEAK_KEY, next ? '1' : '0'); } catch {}
      if (next) {
        // Don't retroactively read the existing conversation; start from
        // the next reply.
        lastSpokenRef.current = messages.length - 1;
      } else {
        stopSpeaking();
      }
      return next;
    });
  }, [messages.length, stopSpeaking]);

  // Speak a reply once it has finished streaming (loading back to false).
  useEffect(() => {
    if (!speakReplies || loading) return;
    const idx = messages.length - 1;
    const last = messages[idx];
    if (last && last.role === 'assistant' && idx > lastSpokenRef.current && last.content?.trim()) {
      lastSpokenRef.current = idx;
      speak(stripPhaseTag(last.content));
    }
  }, [messages, loading, speakReplies, speak]);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Auto-resize textarea
  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onInputChange(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px';
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSendMessage(e);
    }
  };

  const handleActionClick = (text: string) => {
    onSendMessage(undefined, text);
  };

  const handleToolClick = (tool: string) => {
    setIsToolsOpen(false);
    // Handle tool selection
    if (tool === 'protocol') {
      handleActionClick('Enter Protocol Mode');
    }
  };


  // Initial state - centered search view
  if (!isActive) {
    return (
      <div
        ref={libContainerRef}
        className={cn('flex-1 flex overflow-hidden', className)}
        style={{
          background: `linear-gradient(180deg, ${colors.backgroundGradientStart} 0%, ${colors.backgroundGradientMid} 40%, ${colors.backgroundGradientEnd} 100%)`,
        }}
      >
        <div className="flex-1 min-w-0 flex flex-col p-4 overflow-auto">
        {/* Centered main content */}
        <div className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-2xl mx-auto">
          {/* Logo & Title */}
          <div className="text-center mb-8">
            <div className="flex justify-center mb-3">
              <Logo size="large" onClick={onRefresh} vendor={vendor} />
            </div>
            <p style={{ color: colors.muted }} className="text-lg">
              {theme.tagline}
            </p>
          </div>

          {/* Search Input with Tools - Gemini style */}
          <div className="space-y-4">
            <div 
              className="relative rounded-2xl border shadow-lg"
              style={{
                backgroundColor: colors.card,
                borderColor: colors.cardBorder,
              }}
            >
              {/* Input area */}
              <form onSubmit={onSendMessage}>
                <input
                  type="text"
                  placeholder="Ask a question about metabolic health..."
                  className="w-full h-14 text-base px-5 bg-transparent focus:outline-none"
                  style={{ color: colors.foreground }}
                  value={input}
                  onChange={(e) => onInputChange(e.target.value)}
                />
              </form>

              {/* Bottom toolbar */}
              <div className="flex items-center justify-between px-3 py-2">
                <div className="flex items-center gap-1">
                  {/* Plus button */}
                  <Tip label="Not available yet" position="top">
                    <button
                      className="p-2 rounded-full transition-colors hover:bg-transparent/10"
                      style={{ color: colors.muted }}
                    >
                      <Plus className="h-5 w-5" />
                    </button>
                  </Tip>

                  {/* Tools dropdown */}
                  <div className="relative">
                    <Tip label="Start guided Kraft / BAS test" position="top">
                      <button
                        onClick={() => setIsToolsOpen(!isToolsOpen)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] transition-colors hover:bg-transparent/10"
                        style={{ color: colors.muted }}
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                        <span className="t-lead">Tools</span>
                      </button>
                    </Tip>
                    
                    <AnimatePresence>
                      {isToolsOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 10, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 10, scale: 0.95 }}
                          transition={{ duration: 0.15 }}
                          className="absolute top-full left-0 mt-2 w-64 rounded-[10px] border shadow-2xl overflow-hidden z-50"
                          style={{
                            backgroundColor: colors.cardHover,
                            borderColor: colors.cardBorder,
                          }}
                        >
                          <div className="p-2">
                            <p 
                              className="px-3 py-2 t-body2 font-medium uppercase tracking-wider"
                              style={{ color: colors.muted }}
                            >
                              Tools
                            </p>
                            <button
                              onClick={() => handleToolClick('protocol')}
                              className="w-full flex items-center gap-3 px-3 py-3 rounded-[9px] transition-colors hover:bg-transparent/10"
                              style={{ color: colors.foreground }}
                            >
                              <div 
                                className="p-2 rounded-[9px]"
                                style={{ backgroundColor: colors.primary + '20' }}
                              >
                                <FlaskConical className="h-5 w-5" style={{ color: colors.primary }} />
                              </div>
                              <div className="text-left">
                                <p className="font-medium t-lead">Protocol Mode</p>
                                <p className="t-body2" style={{ color: colors.muted }}>
                                  Run a guided test protocol
                                </p>
                              </div>
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Tip label="Language" position="top">
                    <LanguagePicker value={language} onChange={onLanguageChange} compact />
                  </Tip>

                  <Tip label={voiceSupported ? (listening ? 'Stop listening' : 'Voice input') : 'Not supported'} position="top">
                    <button
                      type="button"
                      onClick={voiceSupported ? toggleVoice : undefined}
                      aria-label={listening ? t('voice.stop') : t('voice.start')}
                      className="p-2 rounded-full transition-colors hover:bg-transparent/10"
                      style={{
                        color: listening ? colors.primary : colors.muted,
                        backgroundColor: listening ? `${colors.primary}20` : undefined,
                        opacity: voiceSupported ? 1 : 0.35,
                        cursor: voiceSupported ? 'pointer' : 'not-allowed',
                      }}
                    >
                      <Mic className={`h-5 w-5 ${listening ? 'animate-pulse' : ''}`} />
                    </button>
                  </Tip>
                </div>
              </div>
            </div>

            {/* Scrolling suggestion ticker — same phase logic as the active chat footer */}
            <SuggestionTicker onSelect={handleActionClick} phase={tickerPhase} />
          </div>
        </div>
        </div>{/* end centered main content */}

        {/* Lipid meter CTA card — pinned to bottom, induction phase only */}
        {tickerPhase === 'induction' && (
          <div className="w-full max-w-2xl mx-auto pb-4">
            <a
              href="https://www.meterbolic.com/pricing"
              target="_blank"
              rel="noopener noreferrer"
              className="no-underline block rounded-2xl border overflow-hidden transition-all hover:bg-transparent/5"
              style={{ borderColor: colors.cardBorder, backgroundColor: colors.card }}
            >
              <div className="flex items-stretch">
                {/* Left: text + CTA */}
                <div className="flex-1 p-5 flex flex-col gap-3">
                  <div>
                    <p className="font-semibold t-lead leading-snug" style={{ color: colors.foreground }}>
                      Measure what matters
                    </p>
                    <p className="t-body2 mt-1.5 leading-relaxed" style={{ color: colors.muted }}>
                      Lab-grade lipid meter. Biological Age Score at home. 10 test strips included — no clinic visit needed.
                    </p>
                  </div>
                  <div
                    className="self-start px-4 py-2 rounded-[9px] t-body2 font-medium"
                    style={{ backgroundColor: `${colors.primary}20`, color: colors.primary }}
                  >
                    Get the Meter →
                  </div>
                </div>

                {/* Right: abstract visual */}
                <div
                  className="w-32 flex-shrink-0 flex items-center justify-center relative overflow-hidden"
                  style={{ background: `linear-gradient(135deg, ${colors.primary}18 0%, ${colors.primary}08 100%)` }}
                >
                  <div
                    className="absolute w-20 h-20 rounded-full blur-2xl opacity-40"
                    style={{ backgroundColor: colors.primary }}
                  />
                  <svg viewBox="0 0 24 24" className="relative w-10 h-10 z-10" fill="currentColor" style={{ color: colors.primary }}>
                    <path d="M12 2C12 2 5 10 5 15C5 19.4183 8.13401 23 12 23C15.866 23 19 19.4183 19 15C19 10 12 2 12 2Z" />
                  </svg>
                </div>
              </div>
            </a>
          </div>
        )}
        </div>

        <AnimatePresence initial={false}>
          {isLibraryOpen && (
            <>
              <motion.div
                key="lib-sep-idle"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="w-4 h-full flex-shrink-0 flex items-center justify-center cursor-col-resize touch-none select-none group"
                onPointerDown={onLibHandlePointerDown}
                onPointerMove={onLibHandlePointerMove}
                onPointerUp={onLibHandlePointerUp}
              >
                <div
                  className="w-px h-full transition-colors group-hover:bg-transparent/30 group-active:bg-transparent/50"
                  style={{ backgroundColor: `${colors.cardBorder}80` }}
                />
              </motion.div>
              <motion.div
                key="lib-panel-idle"
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: `${libWidthPct}%`, opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                transition={libIsDragging
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 400, damping: 38, mass: 0.8 }
                }
                className="h-full flex-shrink-0 overflow-hidden"
                style={{ minWidth: 0 }}
              >
                <LibraryPanel
                  onClose={closeLibrary}
                  onAskMeO={(prompt) => { onSendMessage(undefined, prompt); }}
                />
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // Active state - chat interface
  return (
    <div
      ref={libContainerRef}
      className={cn('flex-1 h-full flex overflow-hidden', className)}
      style={{
        background: `linear-gradient(180deg, ${colors.backgroundGradientStart} 0%, ${colors.backgroundGradientMid} 40%, ${colors.backgroundGradientEnd} 100%)`,
      }}
    >
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">

      {/* Header — paddingTop pushes below the iOS status bar when installed as a PWA. */}
      <div
        className={cn(
          'py-4 px-4 border-b flex items-center gap-3',
          isLeftPanelOpen ? 'justify-between' : 'justify-end',
        )}
        style={{
          borderColor: colors.cardBorder,
          paddingTop: 'max(1rem, env(safe-area-inset-top))',
        }}
      >
        {isLeftPanelOpen && (
          <div className="flex items-center gap-3 min-w-0">
            <Logo size="small" onClick={onRefresh} vendor={vendor} />
            {practitioner && (
              <span
                title={`MeO works for ${practitioner.name || 'your practitioner'} between visits. Changes to your plan are theirs to make.`}
                className="t-body2 truncate"
                style={{
                  color: colors.muted, border: `1px solid ${colors.cardBorder}`,
                  borderRadius: 999, padding: '3px 10px',
                }}
              >
                {practitioner.name || 'Your practitioner'}&apos;s assistant
              </span>
            )}
          </div>
        )}
        <div className="flex items-center gap-2 flex-shrink-0">
          <Tip label="Library" position="bottom">
            <button
              onClick={openLibrary}
              className="p-2 rounded-full transition-colors hover:bg-transparent/10"
              style={{ color: isLibraryOpen ? colors.primary : colors.muted }}
              aria-label="Open MeO Library"
            >
              <BookOpen className="h-4 w-4" />
            </button>
          </Tip>
          <Tip label="Metabolic data" position="bottom">
            <button
              onClick={toggleRightPanel}
              className="p-2 rounded-full transition-colors hover:bg-transparent/10"
              style={{ color: isRightPanelOpen ? colors.primary : colors.muted }}
              aria-label={isRightPanelOpen ? 'Close data panel' : 'Open data panel'}
            >
              <PanelRight className="h-4 w-4" />
            </button>
          </Tip>
          <div
            className="px-3 py-1.5 rounded-full t-body2 font-medium border whitespace-nowrap"
            style={{
              backgroundColor: `${colors.primary}20`,
              borderColor: `${colors.primary}40`,
              color: colors.primary,
            }}
          >
            {t('chat.limited_preview')}
          </div>
          <ProfileMenu />
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
          {messages.map((msg, i) => (
            <div key={i} className={cn('w-full', msg.role === 'user' ? 'flex justify-end' : '')}>
              {msg.role === 'user' ? (
                <div
                  className="max-w-[85%] rounded-2xl px-4 py-3"
                  style={{ backgroundColor: colors.card }}
                >
                  <p className="t-lead leading-relaxed" style={{ color: colors.foreground }}>
                    {msg.content}
                  </p>
                </div>
              ) : (
                <div className="w-full">
                  {msg.steps && msg.steps.length > 0 && (
                    <ThinkingTrace
                      steps={msg.steps}
                      // A message is "live" while content is still
                      // streaming in — detected via the placeholder
                      // title we set in MeOApp before the first token
                      // arrives. Once the first content delta lands,
                      // MeOApp rewrites the title to "Reasoning
                      // complete", flipping this to false and the
                      // panel to its static "Thought for Ns" state.
                      live={msg.steps[0]?.title === 'Thinking…' || msg.steps[0]?.title === t('chat.thinking_live')}
                    />
                  )}
                  <div
                    className="prose prose-sm max-w-none t-lead leading-relaxed"
                    style={{ color: `${colors.foreground}e6` }}
                  >
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        p: ({ node, ...props }) => (
                          <p className="t-lead leading-relaxed" {...props} />
                        ),
                        table: ({ node, ...props }) => (
                          <div className="my-3 overflow-x-auto rounded-[9px] border" style={{ borderColor: colors.cardBorder }}>
                            <table className="min-w-full t-lead border-collapse" {...props} />
                          </div>
                        ),
                        thead: ({ node, ...props }) => (
                          <thead style={{ backgroundColor: `${colors.card}b0` }} {...props} />
                        ),
                        tr: ({ node, ...props }) => (
                          <tr className="border-t" style={{ borderColor: `${colors.cardBorder}80` }} {...props} />
                        ),
                        th: ({ node, ...props }) => (
                          <th
                            className="px-3 py-2 text-left font-semibold t-body2 uppercase tracking-wide"
                            style={{ color: colors.foreground }}
                            {...props}
                          />
                        ),
                        td: ({ node, ...props }) => (
                          <td className="px-3 py-2 align-top" style={{ color: colors.foreground }} {...props} />
                        ),
                        code: ({ node, className, ...props }) => (
                          // Inline code — the prose class gives it a
                          // background that clashes with the bubble; use
                          // a lighter chip tied to the theme instead.
                          <code
                            className={className || ''}
                            style={{
                              backgroundColor: `${colors.primary}20`,
                              color: colors.foreground,
                              padding: '0.1rem 0.35rem',
                              borderRadius: '0.25rem',
                              fontSize: '0.85em',
                            }}
                            {...props}
                          />
                        ),
                      }}
                    >
                      {stripPhaseTag(msg.content)}
                    </ReactMarkdown>
                  </div>
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="flex items-center gap-1">
                {[0, 150, 300].map((delay) => (
                  <span
                    key={delay}
                    className="w-2 h-2 rounded-full animate-bounce"
                    style={{
                      backgroundColor: colors.primary,
                      animationDelay: `${delay}ms`,
                    }}
                  />
                ))}
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Footer Input */}
      <div className="p-4 border-t" style={{ borderColor: colors.cardBorder }}>
        <div className="max-w-3xl mx-auto">
          <SuggestionTicker onSelect={(q) => onSendMessage(undefined, q)} phase={tickerPhase} />
          <form onSubmit={onSendMessage} className="relative">
            <textarea
              ref={textareaRef}
              data-tour="chat-input"
              placeholder={t('chat.placeholder_followup')}
              dir={language === 'ar' ? 'rtl' : 'ltr'}
              className="w-full py-3 pl-4 pr-28 rounded-[10px] backdrop-blur border focus:outline-none focus:ring-2 resize-none overflow-hidden min-h-[48px] max-h-[200px]"
              style={{
                backgroundColor: colors.card,
                borderColor: colors.cardBorder,
                color: colors.foreground,
              }}
              value={input}
              onChange={handleTextareaChange}
              onKeyDown={handleKeyDown}
              rows={1}
            />
            <div className="absolute right-2 bottom-2 flex items-center gap-1">
              <Tip label="Language" position="top">
                <LanguagePicker value={language} onChange={onLanguageChange} compact />
              </Tip>
              <Tip label={speakSupported ? (speakReplies ? t('voice.speak_off') : t('voice.speak_on')) : t('voice.output_unsupported')} position="top">
                <button
                  type="button"
                  onClick={speakSupported ? toggleSpeakReplies : undefined}
                  aria-label={speakReplies ? t('voice.speak_off') : t('voice.speak_on')}
                  aria-pressed={speakReplies}
                  className="h-10 w-10 flex items-center justify-center rounded-[9px] transition-colors hover:bg-transparent/10"
                  style={{
                    color: speakReplies ? colors.primary : colors.muted,
                    backgroundColor: speakReplies ? `${colors.primary}20` : undefined,
                    opacity: speakSupported ? 1 : 0.35,
                    cursor: speakSupported ? 'pointer' : 'not-allowed',
                  }}
                >
                  {speakReplies
                    ? <Volume2 className={`h-4 w-4 ${speaking ? 'animate-pulse' : ''}`} />
                    : <VolumeX className="h-4 w-4" />}
                </button>
              </Tip>
              <Tip label={voiceSupported ? (listening ? 'Stop listening' : 'Voice input') : 'Not supported'} position="top">
                <button
                  type="button"
                  onClick={voiceSupported ? toggleVoice : undefined}
                  aria-label={listening ? t('voice.stop') : t('voice.start')}
                  className="h-10 w-10 flex items-center justify-center rounded-[9px] transition-colors hover:bg-transparent/10"
                  style={{
                    color: listening ? colors.primary : colors.muted,
                    backgroundColor: listening ? `${colors.primary}20` : undefined,
                    opacity: voiceSupported ? 1 : 0.35,
                    cursor: voiceSupported ? 'pointer' : 'not-allowed',
                  }}
                >
                  <Mic className={`h-4 w-4 ${listening ? 'animate-pulse' : ''}`} />
                </button>
              </Tip>
              <button
                type="submit"
                className="h-10 w-10 flex items-center justify-center rounded-[9px] transition-colors"
                style={{
                  backgroundColor: colors.primary,
                  color: colors.primaryForeground,
                }}
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      </div>
      </div>

      <AnimatePresence initial={false}>
        {isLibraryOpen && (
          <>
            <motion.div
              key="lib-sep-active"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="w-4 h-full flex-shrink-0 flex items-center justify-center cursor-col-resize touch-none select-none group"
              onPointerDown={onLibHandlePointerDown}
              onPointerMove={onLibHandlePointerMove}
              onPointerUp={onLibHandlePointerUp}
            >
              <div
                className="w-px h-full transition-colors group-hover:bg-transparent/30 group-active:bg-transparent/50"
                style={{ backgroundColor: `${colors.cardBorder}80` }}
              />
            </motion.div>
            <motion.div
              key="lib-panel-active"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: `${libWidthPct}%`, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={libIsDragging
                ? { duration: 0 }
                : { type: 'spring', stiffness: 400, damping: 38, mass: 0.8 }
              }
              className="h-full flex-shrink-0 overflow-hidden"
              style={{ minWidth: 0 }}
            >
              <LibraryPanel
                onClose={closeLibrary}
                onAskMeO={(prompt) => { onSendMessage(undefined, prompt); }}
              />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export default ChatPanel;
