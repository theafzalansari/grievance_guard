import {
  AlertCircle,
  MessageCircleQuestion,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLanguage } from '../../contexts/LanguageContext'
import type { UiLanguage } from '../../i18n/translations'
import {
  askHomepageFaq,
  type FaqLanguageChoice,
  type FaqResolvedLanguage,
} from '../../services/faqService'

interface FaqMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  language: FaqResolvedLanguage
  source?: 'groq_grounded' | 'predefined_fallback' | 'out_of_scope'
  suggestions?: string[]
}

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike
  isFinal: boolean
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionErrorEventLike {
  error?: string
}

interface SpeechRecognitionInstanceLike {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike

interface CopyBundle {
  launcherLabel: string
  title: string
  subtitle: string
  placeholder: string
  sendLabel: string
  autoLabel: string
  emptyTitle: string
  emptyHint: string
  thinking: string
  micStart: string
  micStop: string
  micUnsupported: string
  micDenied: string
  micFailed: string
  readAloud: string
  stopAudio: string
  ttsUnsupported: string
  retry: string
  clear: string
  close: string
  sourceGroq: string
  sourceFallback: string
  sourceScope: string
  starters: readonly string[]
}

const COPY: Record<UiLanguage, CopyBundle> = {
  en: {
    launcherLabel: 'FAQ Assistant',
    title: 'GrievanceGuard FAQ Assistant',
    subtitle: 'Answers platform questions in English, Hindi & Marathi',
    placeholder: 'Ask about submitting, tracking, SLA, or privacy...',
    sendLabel: 'Send question',
    autoLabel: 'Auto Detect',
    emptyTitle: 'How can I help with GrievanceGuard?',
    emptyHint: 'Ask any question about how the platform works, or pick a topic below.',
    thinking: 'Checking FAQ knowledge base...',
    micStart: 'Speak question',
    micStop: 'Stop listening',
    micUnsupported: 'Voice input is not supported in this browser. You can still type your question.',
    micDenied: 'Microphone permission was denied. Please allow mic access or type your question.',
    micFailed: 'Could not capture speech clearly. Please try again or type your question.',
    readAloud: 'Read aloud',
    stopAudio: 'Stop reading',
    ttsUnsupported: 'Read-aloud speech synthesis is not supported in this browser.',
    retry: 'Retry',
    clear: 'Clear chat',
    close: 'Close FAQ Assistant',
    sourceGroq: 'AI Grounded FAQ',
    sourceFallback: 'Verified FAQ',
    sourceScope: 'FAQ Scope',
    starters: [
      'How does GrievanceGuard work?',
      'How can I track a submitted grievance?',
      'Can AI close sensitive grievances automatically?',
    ],
  },
  hi: {
    launcherLabel: 'FAQ सहायक',
    title: 'GrievanceGuard FAQ सहायक',
    subtitle: 'अंग्रेज़ी, हिंदी और मराठी में प्लेटफ़ॉर्म से जुड़े प्रश्नों के उत्तर',
    placeholder: 'शिकायत दर्ज करने, ट्रैकिंग, SLA या गोपनीयता के बारे में पूछें...',
    sendLabel: 'प्रश्न भेजें',
    autoLabel: 'स्वतः पहचान',
    emptyTitle: 'GrievanceGuard के बारे में क्या जानना चाहते हैं?',
    emptyHint: 'प्लेटफ़ॉर्म की प्रक्रिया से जुड़ा कोई भी प्रश्न पूछें या नीचे से चुनें।',
    thinking: 'FAQ जानकारी जांची जा रही है...',
    micStart: 'बोलकर पूछें',
    micStop: 'सुनना बंद करें',
    micUnsupported: 'इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है। आप टाइप करके पूछ सकते हैं।',
    micDenied: 'माइक्रोफ़ोन की अनुमति अस्वीकृत हुई। कृपया अनुमति दें या टाइप करें।',
    micFailed: 'आवाज़ स्पष्ट रूप से सुनाई नहीं दी। कृपया पुनः प्रयास करें या टाइप करें।',
    readAloud: 'सुनें',
    stopAudio: 'रोकें',
    ttsUnsupported: 'इस ब्राउज़र में ऑडियो रीड-अलाउड उपलब्ध नहीं है।',
    retry: 'पुनः प्रयास करें',
    clear: 'चैट साफ़ करें',
    close: 'FAQ सहायक बंद करें',
    sourceGroq: 'AI सत्यापित FAQ',
    sourceFallback: 'प्रमाणित FAQ',
    sourceScope: 'FAQ सीमा',
    starters: [
      'GrievanceGuard कैसे काम करता है?',
      'दर्ज की गई शिकायत को कैसे ट्रैक करें?',
      'क्या AI संवेदनशील शिकायतों को अपने आप बंद कर सकता है?',
    ],
  },
  mr: {
    launcherLabel: 'FAQ सहाय्यक',
    title: 'GrievanceGuard FAQ सहाय्यक',
    subtitle: 'इंग्रजी, हिंदी आणि मराठीमध्ये प्लॅटफॉर्मबद्दल प्रश्नांची उत्तरे',
    placeholder: 'तक्रार नोंदणी, ट्रॅकिंग, SLA किंवा गोपनीयतेबद्दल विचारा...',
    sendLabel: 'प्रश्न पाठवा',
    autoLabel: 'स्वयं ओळख',
    emptyTitle: 'GrievanceGuard बद्दल काय जाणून घ्यायचे आहे?',
    emptyHint: 'प्लॅटफॉर्मच्या कार्यपद्धतीबद्दल कोणताही प्रश्न विचारा किंवा खालील विषय निवडा.',
    thinking: 'FAQ माहिती तपासत आहे...',
    micStart: 'बोलून विचारा',
    micStop: 'ऐकणे थांबवा',
    micUnsupported: 'या ब्राउझरमध्ये व्हॉइस इनपुट उपलब्ध नाही. तुम्ही टाइप करून विचारू शकता.',
    micDenied: 'मायक्रोफोन परवानगी नाकारली गेली. कृपया परवानगी द्या किंवा टाइप करा.',
    micFailed: 'आवाज स्पष्ट ऐकू आला नाही. कृपया पुन्हा प्रयत्न करा किंवा टाइप करा.',
    readAloud: 'ऐका',
    stopAudio: 'थांबवा',
    ttsUnsupported: 'या ब्राउझरमध्ये आवाज वाचन उपलब्ध नाही.',
    retry: 'पुन्हा प्रयत्न करा',
    clear: 'संभाषण पुसा',
    close: 'FAQ सहाय्यक बंद करा',
    sourceGroq: 'AI आधारित FAQ',
    sourceFallback: 'प्रमाणित FAQ',
    sourceScope: 'FAQ मर्यादा',
    starters: [
      'GrievanceGuard कसे काम करते?',
      'नोंदवलेली तक्रार कशी ट्रॅक करावी?',
      'AI संवेदनशील तक्रारी आपोआप बंद करू शकते का?',
    ],
  },
}

const SPEECH_LOCALE: Record<FaqResolvedLanguage, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

/**
 * Floating multilingual FAQ Assistant strictly for the public homepage.
 * Uses the Groq-grounded FAQ endpoint with deterministic KB fallback,
 * browser SpeechRecognition mic input, and browser SpeechSynthesis read-aloud.
 */
export function HomepageFaqAssistant() {
  const { language: uiLanguage } = useLanguage()
  const copy = COPY[uiLanguage] ?? COPY.en

  const [isOpen, setIsOpen] = useState(false)
  const [selectedLang, setSelectedLang] = useState<FaqLanguageChoice>('auto')
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<FaqMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null)
  const [isListening, setIsListening] = useState(false)
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null)
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null)

  const listEndRef = useRef<HTMLDivElement | null>(null)
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const effectiveVoiceLang: FaqResolvedLanguage = useMemo(
    () => (selectedLang === 'auto' ? uiLanguage : selectedLang),
    [selectedLang, uiLanguage],
  )

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setSpeakingMessageId(null)
  }, [])

  useEffect(() => {
    listEndRef.current?.scrollIntoView?.({ behavior: 'smooth' })
  }, [messages, loading, isOpen])

  useEffect(() => {
    if (!isOpen) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isOpen])

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort()
      abortRef.current?.abort()
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  const submitQuestion = useCallback(
    async (rawQuestion: string) => {
      const trimmed = rawQuestion.trim()
      if (trimmed.length < 2 || loading) return

      setErrorMsg(null)
      setVoiceNotice(null)
      setLastFailedQuestion(null)
      stopSpeaking()

      const userMsg: FaqMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        language: effectiveVoiceLang,
      }
      setMessages((prev) => [...prev, userMsg])
      setInput('')
      setLoading(true)

      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      try {
        const res = await askHomepageFaq(
          { question: trimmed, language: selectedLang },
          controller.signal,
        )
        const assistantMsg: FaqMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          language: res.detected_language,
          source: res.source,
          suggestions: res.suggested_questions,
        }
        setMessages((prev) => [...prev, assistantMsg])
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return
        const msg = err instanceof Error ? err.message : 'Unable to reach FAQ service.'
        setErrorMsg(msg)
        setLastFailedQuestion(trimmed)
      } finally {
        setLoading(false)
      }
    },
    [effectiveVoiceLang, loading, selectedLang, stopSpeaking],
  )

  const handleToggleMic = () => {
    setVoiceNotice(null)
    if (isListening) {
      recognitionRef.current?.stop()
      setIsListening(false)
      return
    }

    const RecognitionCtor = getSpeechRecognitionCtor()
    if (!RecognitionCtor) {
      setVoiceNotice(copy.micUnsupported)
      return
    }

    try {
      const recognition = new RecognitionCtor()
      recognition.lang = SPEECH_LOCALE[effectiveVoiceLang]
      recognition.interimResults = false
      recognition.maxAlternatives = 1

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? ''
        if (transcript) {
          setInput(transcript)
        }
      }
      recognition.onerror = (event) => {
        const code = event?.error ?? ''
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceNotice(copy.micDenied)
        } else {
          setVoiceNotice(copy.micFailed)
        }
        setIsListening(false)
      }
      recognition.onend = () => {
        setIsListening(false)
      }

      recognitionRef.current = recognition
      recognition.start()
      setIsListening(true)
    } catch {
      setVoiceNotice(copy.micFailed)
      setIsListening(false)
    }
  }

  const handleSpeakMessage = (msg: FaqMessage) => {
    setVoiceNotice(null)
    if (speakingMessageId === msg.id) {
      stopSpeaking()
      return
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoiceNotice(copy.ttsUnsupported)
      return
    }

    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(msg.text)
    utterance.lang = SPEECH_LOCALE[msg.language] ?? 'en-IN'
    utterance.onend = () => setSpeakingMessageId(null)
    utterance.onerror = () => setSpeakingMessageId(null)

    setSpeakingMessageId(msg.id)
    window.speechSynthesis.speak(utterance)
  }

  return (
    <div className="fixed bottom-5 right-5 z-45 flex flex-col items-end gap-3">
      {isOpen && (
        <div
          role="dialog"
          aria-label={copy.title}
          className="flex w-[min(92vw,410px)] max-h-[78vh] flex-col overflow-hidden rounded-2xl shadow-2xl"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-hairline-strong)',
            color: 'var(--color-ink)',
            boxShadow: '0 24px 64px -16px rgba(0, 0, 0, 0.55)',
          }}
        >
          {/* Header */}
          <div
            className="flex items-start justify-between gap-3 px-4 py-3.5"
            style={{
              backgroundColor: 'var(--color-canvas)',
              borderBottom: '1px solid var(--color-hairline)',
            }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Sparkles size={15} style={{ color: 'var(--color-link)' }} aria-hidden="true" />
                <h2 className="m-0 text-[14px] font-semibold tracking-[-0.01em] truncate">
                  {copy.title}
                </h2>
              </div>
              <p className="m-0 mt-0.5 text-[11.5px]" style={{ color: 'var(--color-muted)' }}>
                {copy.subtitle}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <select
                aria-label="FAQ assistant language"
                value={selectedLang}
                onChange={(e) => setSelectedLang(e.target.value as FaqLanguageChoice)}
                className="rounded-lg px-2 py-1 text-[11.5px] font-medium outline-none"
                style={{
                  backgroundColor: 'var(--color-surface-soft)',
                  border: '1px solid var(--color-hairline)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="auto">{copy.autoLabel}</option>
                <option value="en">English</option>
                <option value="hi">हिंदी</option>
                <option value="mr">मराठी</option>
              </select>

              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking()
                    setMessages([])
                    setErrorMsg(null)
                    setLastFailedQuestion(null)
                  }}
                  aria-label={copy.clear}
                  title={copy.clear}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-transparent border-0 cursor-pointer hover:opacity-80"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <RotateCcw size={14} />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  stopSpeaking()
                  setIsOpen(false)
                }}
                aria-label={copy.close}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-transparent border-0 cursor-pointer hover:opacity-80"
                style={{ color: 'var(--color-muted)' }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 min-h-[240px]">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <div
                  className="rounded-xl p-3.5"
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                  }}
                >
                  <p className="m-0 text-[13px] font-semibold" style={{ color: 'var(--color-ink)' }}>
                    {copy.emptyTitle}
                  </p>
                  <p className="m-0 mt-1 text-[12px] leading-[1.5]" style={{ color: 'var(--color-muted)' }}>
                    {copy.emptyHint}
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  {copy.starters.map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      onClick={() => void submitQuestion(starter)}
                      className="text-left rounded-xl px-3 py-2 text-[12.5px] font-medium cursor-pointer transition-colors hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--color-surface-soft)',
                        border: '1px solid var(--color-hairline)',
                        color: 'var(--color-ink)',
                      }}
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user'
                const isSpeaking = speakingMessageId === msg.id
                const sourceLabel =
                  msg.source === 'groq_grounded'
                    ? copy.sourceGroq
                    : msg.source === 'out_of_scope'
                      ? copy.sourceScope
                      : copy.sourceFallback

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className="max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-[1.55]"
                      style={
                        isUser
                          ? {
                              backgroundColor: 'var(--color-link)',
                              color: '#0A0A0A',
                              fontWeight: 500,
                            }
                          : {
                              backgroundColor: 'var(--color-canvas)',
                              border: '1px solid var(--color-hairline)',
                              color: 'var(--color-body)',
                            }
                      }
                    >
                      <p className="m-0 whitespace-pre-wrap">{msg.text}</p>

                      {!isUser && (
                        <div className="mt-2.5 flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                          <span
                            className="font-mono text-[10px] uppercase tracking-[0.06em]"
                            style={{
                              color:
                                msg.source === 'out_of_scope'
                                  ? 'var(--color-orange)'
                                  : 'var(--color-link)',
                            }}
                          >
                            {sourceLabel}
                          </span>

                          <button
                            type="button"
                            onClick={() => handleSpeakMessage(msg)}
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                            style={{
                              backgroundColor: 'var(--color-surface-soft)',
                              border: '1px solid var(--color-hairline)',
                              color: 'var(--color-ink)',
                            }}
                          >
                            {isSpeaking ? (
                              <>
                                <Square size={11} aria-hidden="true" />
                                <span>{copy.stopAudio}</span>
                              </>
                            ) : (
                              <>
                                <Volume2 size={12} aria-hidden="true" />
                                <span>{copy.readAloud}</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>

                    {!isUser && msg.suggestions && msg.suggestions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5 max-w-[92%]">
                        {msg.suggestions.slice(0, 2).map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => void submitQuestion(suggestion)}
                            className="rounded-full px-2.5 py-1 text-[11px] cursor-pointer"
                            style={{
                              backgroundColor: 'var(--color-surface-soft)',
                              border: '1px solid var(--color-hairline)',
                              color: 'var(--color-muted)',
                            }}
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })
            )}

            {loading && (
              <div
                className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-[12px]"
                style={{
                  backgroundColor: 'var(--color-canvas)',
                  border: '1px solid var(--color-hairline)',
                  color: 'var(--color-muted)',
                }}
              >
                <span className="inline-block h-2 w-2 rounded-full animate-pulse" style={{ backgroundColor: 'var(--color-link)' }} />
                <span>{copy.thinking}</span>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[12px]"
                style={{
                  backgroundColor: 'var(--status-red-bg)',
                  border: '1px solid var(--status-red-border)',
                  color: 'var(--status-red-text)',
                }}
              >
                <span className="flex items-center gap-1.5">
                  <AlertCircle size={14} aria-hidden="true" />
                  <span>{errorMsg}</span>
                </span>
                {lastFailedQuestion && (
                  <button
                    type="button"
                    onClick={() => void submitQuestion(lastFailedQuestion)}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer bg-transparent border border-current"
                  >
                    {copy.retry}
                  </button>
                )}
              </div>
            )}

            {voiceNotice && (
              <div
                role="status"
                className="rounded-xl px-3 py-2 text-[11.5px]"
                style={{
                  backgroundColor: 'var(--status-amber-bg)',
                  border: '1px solid var(--status-amber-border)',
                  color: 'var(--status-amber-text)',
                }}
              >
                {voiceNotice}
              </div>
            )}

            <div ref={listEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submitQuestion(input)
            }}
            className="flex items-center gap-2 p-3"
            style={{
              backgroundColor: 'var(--color-canvas)',
              borderTop: '1px solid var(--color-hairline)',
            }}
          >
            <button
              type="button"
              onClick={handleToggleMic}
              aria-label={isListening ? copy.micStop : copy.micStart}
              title={isListening ? copy.micStop : copy.micStart}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full cursor-pointer transition-colors"
              style={{
                backgroundColor: isListening ? 'var(--color-orange)' : 'var(--color-surface-soft)',
                border: '1px solid var(--color-hairline)',
                color: isListening ? '#0A0A0A' : 'var(--color-ink)',
              }}
            >
              {isListening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={copy.placeholder}
              maxLength={500}
              className="min-w-0 flex-1 rounded-xl px-3 py-2 text-[13px] outline-none"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-ink)',
              }}
            />

            <button
              type="submit"
              disabled={loading || input.trim().length < 2}
              aria-label={copy.sendLabel}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full cursor-pointer disabled:opacity-45 btn-mainline-primary"
            >
              <Send size={15} />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={copy.launcherLabel}
        className="inline-flex min-h-[48px] items-center gap-2 rounded-full px-5 text-[14px] font-semibold cursor-pointer btn-mainline-primary"
      >
        <MessageCircleQuestion size={18} strokeWidth={2.1} aria-hidden="true" />
        <span>{copy.launcherLabel}</span>
      </button>
    </div>
  )
}
