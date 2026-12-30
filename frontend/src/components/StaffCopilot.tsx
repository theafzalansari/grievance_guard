import { createPortal } from 'react-dom'
import { ThemedSelect } from './ThemedSelect'
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError } from '../services/apiClient'
import { useOptionalAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import {
  deleteCopilotConversation,
  fetchCopilotSuggestions,
  sendCopilotMessage,
  type CopilotChatResponse,
  type CopilotLanguageOption,
  type CopilotReference,
  type CopilotSuggestionItem,
} from '../services/copilotService'
import { ChainOfThought } from './animated/ChainOfThought'

interface ChatMessage {
  id: string
  sender: 'user' | 'assistant'
  text: string
  language?: string
  references?: CopilotReference[]
  recommendations?: string[]
  draftResponse?: string | null
  toolCalls?: string[]
}

export interface StaffCopilotProps {
  activeGrievanceId?: string | null
}

const GRIEVANCE_ID_QUERY_RE = /\bGG-\d{4}-\d{4,8}\b/i

const FALLBACK_ROLE_SUGGESTIONS: Record<'admin' | 'officer' | 'department_user', CopilotSuggestionItem[]> = {
  admin: [
    {
      id: 'adm-overview',
      label: 'System workload',
      prompt: 'Summarize system-wide pending grievances, escalations, and urgent cases.',
      category: 'overview',
    },
    {
      id: 'adm-sla',
      label: 'SLA breaches',
      prompt: 'Show cases at risk of SLA breach or already breached across departments.',
      category: 'sla',
    },
    {
      id: 'adm-priority',
      label: 'Priority audit',
      prompt: 'Explain the priority score and policy factors of the current grievance.',
      category: 'priority',
    },
    {
      id: 'adm-rag',
      label: 'Similar precedents',
      prompt: 'Find similar historical cases and how they were resolved.',
      category: 'historical',
    },
  ],
  officer: [
    {
      id: 'off-workload',
      label: 'Pending workload',
      prompt: 'Summarize my pending grievances and urgent cases.',
      category: 'workload',
    },
    {
      id: 'off-sla',
      label: 'SLA at risk',
      prompt: 'Show cases at risk of SLA breach or already breached.',
      category: 'sla',
    },
    {
      id: 'off-priority',
      label: 'Explain priority',
      prompt: 'Explain the priority score and policy factors of the current grievance.',
      category: 'priority',
    },
  ],
  department_user: [
    {
      id: 'dept-overview',
      label: 'Department summary',
      prompt: "Summarize our department's grievance workload and resolution performance.",
      category: 'overview',
    },
    {
      id: 'dept-sla',
      label: 'Overdue & breached',
      prompt: 'Show our overdue grievances and categories with the most SLA breaches.',
      category: 'sla',
    },
    {
      id: 'dept-team',
      label: 'Officer workload',
      prompt: 'Analyze officer workload distribution and pending overdue cases.',
      category: 'team',
    },
  ],
}

export function StaffCopilot({ activeGrievanceId }: StaffCopilotProps) {
  const auth = useOptionalAuth()
  const user = auth?.user ?? null
  const { t } = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()

  const isAllowedRole =
    user?.role === 'officer' || user?.role === 'department_user' || user?.role === 'admin'

  const detectedContextGrievanceId = useMemo(() => {
    if (activeGrievanceId && GRIEVANCE_ID_QUERY_RE.test(activeGrievanceId)) {
      return activeGrievanceId.toUpperCase()
    }
    const qp = searchParams.get('grievance_id')
    if (qp && GRIEVANCE_ID_QUERY_RE.test(qp)) {
      return qp.toUpperCase()
    }
    const pathMatch = location.pathname.match(GRIEVANCE_ID_QUERY_RE)
    return pathMatch ? pathMatch[0].toUpperCase() : null
  }, [activeGrievanceId, location.pathname, searchParams])

  const [open, setOpen] = useState(false)
  const [showBubble, setShowBubble] = useState(true)
  const [language, setLanguage] = useState<CopilotLanguageOption>('auto')
  const [input, setInput] = useState('')
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [suggestions, setSuggestions] = useState<CopilotSuggestionItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const submittingRef = useRef(false)

  useEffect(() => {
    if (!open || !isAllowedRole || !user?.role) return
    const fallback =
      FALLBACK_ROLE_SUGGESTIONS[user.role as 'admin' | 'officer' | 'department_user'] ??
      FALLBACK_ROLE_SUGGESTIONS.officer
    if (suggestions.length === 0) {
      setSuggestions(fallback)
    }
    const controller = new AbortController()
    fetchCopilotSuggestions(controller.signal)
      .then((res) => {
        if (res.suggestions && res.suggestions.length > 0) {
          setSuggestions(res.suggestions)
        }
      })
      .catch(() => {
        // Fallback role suggestions remain active.
      })
    return () => controller.abort()
  }, [open, isAllowedRole, user?.role])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open])

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, loading])

  if (!isAllowedRole) {
    return null
  }

  const isOfficer = user.role === 'officer'
  const isAdmin = user.role === 'admin'
  const roleBadge = isAdmin
    ? 'Administrator'
    : isOfficer
      ? t('copilot.officerBadge')
      : t('copilot.departmentBadge')
  const greeting = isOfficer || isAdmin ? t('copilot.officerGreeting') : t('copilot.departmentGreeting')

  const submitMessage = async (rawPrompt: string, options?: { isRetry?: boolean }) => {
    const trimmed = rawPrompt.trim()
    if (!trimmed || loading || submittingRef.current) return

    submittingRef.current = true
    const isRetry = trimmed === lastFailedPrompt
    setError(null)
    setLastFailedPrompt(null)
    if (!options?.isRetry) {
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        sender: 'user',
        text: trimmed,
      }
      setMessages((prev) => [...prev, userMsg])
    }
    if (!isRetry) setMessages((prev) => [...prev, userMsg])
    setInput('')
    setLoading(true)

    try {
      const res: CopilotChatResponse = await sendCopilotMessage({
        message: trimmed,
        conversation_id: conversationId,
        language,
        grievance_id: detectedContextGrievanceId,
      })
      setConversationId(res.conversation_id)
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        sender: 'assistant',
        text: res.response,
        language: res.detected_language,
        references: res.references,
        recommendations: res.recommendations,
        draftResponse: res.draft_response,
        toolCalls: res.tool_calls,
      }
      setMessages((prev) => [...prev, assistantMsg])
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach AI Staff Copilot.'
      const isForbidden =
        (err instanceof ApiError && err.status === 403) ||
        message.includes('AI Staff Copilot is restricted')
      if (isForbidden) {
        await auth?.refreshUser?.()
        setLastFailedPrompt(null)
      } else {
        setLastFailedPrompt(trimmed)
      }
      setError(message)
    } finally {
      submittingRef.current = false
      setLoading(false)
    }
  }

  const handleClear = async () => {
    const oldId = conversationId
    setMessages([])
    setConversationId(null)
    setError(null)
    setLastFailedPrompt(null)
    if (oldId) {
      try {
        await deleteCopilotConversation(oldId)
      } catch {
        // Ignore cleanup errors for expired sessions.
      }
    }
  }

  const handleCopyDraft = async (msgId: string, draft: string) => {
    try {
      await navigator.clipboard.writeText(draft)
      setCopiedId(msgId)
      setTimeout(() => setCopiedId((prev) => (prev === msgId ? null : prev)), 2000)
    } catch {
      // Clipboard unavailable in test/restricted context.
    }
  }

  return (
    <>
      {/* Circular AI Copilot Launcher + Pop-out Greeting Bubble */}
      <div className="group/copilot fixed bottom-6 right-6 z-50 flex shrink-0">
        <button
          type="button"
          onClick={() => {
            setShowBubble(false)
            setOpen(true)
          }}
          aria-label={t('copilot.launcherLabel')}
          data-testid="staff-copilot-launcher"
          className="inline-flex size-12 items-center justify-center rounded-full cursor-pointer transition-transform duration-200 hover:scale-105"
          style={{
            backgroundColor: 'var(--color-primary)',
            border: '1px solid var(--color-primary)',
            color: 'var(--color-on-primary)',
          }}
        >
          <svg
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
            className="h-8 w-8"
          >
            <path d="M16 3L5.5 7.4V15.2C5.5 21.8 10 27.3 16 29C22 27.3 26.5 21.8 26.5 15.2V7.4L16 3Z" fill="#1C1917" />
            <path d="M16 3V29C22 27.3 26.5 21.8 26.5 15.2V7.4L16 3Z" fill="#2E2A27" />
            <path d="M11.2 16.4L14.4 19.6L21 13" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {!open && showBubble && (
          <div
            data-testid="staff-copilot-bubble"
            className="invisible group-hover/copilot:visible group-focus-within/copilot:visible absolute bottom-full right-0 z-40 mb-3 flex w-[min(260px,calc(100vw-64px))] items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[13px] leading-normal"
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-ink)',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setShowBubble(false)
                setOpen(true)
              }}
              className="bg-transparent border-0 p-0 text-left text-inherit cursor-pointer font-medium"
            >
              {greeting}
            </button>
            <button
              type="button"
              onClick={() => setShowBubble(false)}
              aria-label={t('common.close')}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-transparent border-0 text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Slide-over Copilot Drawer */}
      {open && createPortal(
        <div className="pointer-events-none fixed inset-0 z-50" role="presentation">
          <div
            className="pointer-events-auto fixed inset-0 bg-[var(--color-overlay)] backdrop-blur-[1px]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          <aside
            role="dialog"
            aria-modal="true"
            aria-label={t('copilot.title')}
            data-testid="staff-copilot-drawer"
            className="pointer-events-auto fixed bottom-24 right-6 z-10 flex h-[min(720px,calc(100dvh-8rem))] w-[min(420px,calc(100vw-3rem))] flex-col overflow-hidden rounded-2xl shadow-xl"
            style={{
              backgroundColor: 'var(--color-canvas)',
              borderLeft: '1px solid var(--color-hairline)',
            }}
          >
            {/* Header */}
            <header
              className="flex items-start justify-between gap-3 px-5 py-4"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderBottom: '1px solid var(--color-hairline)',
              }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Bot size={18} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                  <h2 className="type-heading-sm m-0 truncate">{t('copilot.title')}</h2>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span
                    className="inline-block rounded-full px-2.5 py-0.5 type-body-xs"
                    style={{
                      backgroundColor: 'var(--color-primary-soft)',
                      color: 'var(--color-primary)',
                      fontWeight: 600,
                    }}
                  >
                    {roleBadge}
                  </span>
                  {detectedContextGrievanceId && (
                    <span
                      className="inline-block rounded-full px-2.5 py-0.5 type-body-xs"
                      style={{
                        backgroundColor: 'var(--color-canvas)',
                        border: '1px solid var(--color-hairline)',
                        color: 'var(--color-body)',
                      }}
                    >
                      {t('copilot.contextLabel')}: {detectedContextGrievanceId}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClear}
                    title={t('copilot.clear')}
                    aria-label={t('copilot.clear')}
                    className="inline-flex items-center justify-center rounded-full p-2 cursor-pointer"
                    style={{
                      minHeight: '36px',
                      minWidth: '36px',
                      backgroundColor: 'var(--color-canvas)',
                      border: '1px solid var(--color-hairline)',
                      color: 'var(--color-muted)',
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={t('common.close')}
                  className="inline-flex items-center justify-center rounded-full p-2 cursor-pointer"
                  style={{
                    minHeight: '36px',
                    minWidth: '36px',
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                    color: 'var(--color-ink)',
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            </header>

            {/* Language Selector + Advisory Notice */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5"
              style={{ borderBottom: '1px solid var(--color-hairline)' }}
            >
              <label className="flex items-center gap-2 type-body-xs" style={{ color: 'var(--color-muted)' }}>
                <span>{t('copilot.languageLabel')}:</span>
                <ThemedSelect
                  aria-label={t('copilot.languageLabel')}
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as CopilotLanguageOption)}
                  className="px-2 py-1 type-body-xs"
                  style={{
                    borderRadius: 'var(--radius-xs)',
                    border: '1px solid var(--color-hairline)',
                    backgroundColor: 'var(--color-canvas)',
                    color: 'var(--color-ink)',
                  }}
                >
                  <option value="auto">{t('copilot.langAuto')}</option>
                  <option value="English">English</option>
                  <option value="Hindi">हिन्दी (Hindi)</option>
                  <option value="Marathi">मराठी (Marathi)</option>
                </ThemedSelect>
              </label>
              <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Groq Advisory
              </span>
            </div>

            {/* Messages & Suggestions */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-4">
              <div
                className="rounded-xl p-3.5"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  border: '1px solid var(--color-hairline)',
                }}
              >
                <p className="type-body-sm m-0" style={{ color: 'var(--color-body)' }}>
                  {greeting}
                </p>
                <p className="type-body-xs m-0 mt-1.5" style={{ color: 'var(--color-muted)' }}>
                  {t('copilot.advisoryNotice')}
                </p>
              </div>

              {messages.length === 0 && suggestions.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    {t('copilot.suggestedTitle')}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        disabled={loading}
                        onClick={() => submitMessage(s.prompt)}
                        className="rounded-full px-3 py-1.5 text-left type-body-xs cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          border: '1px solid var(--color-hairline)',
                          color: 'var(--color-primary)',
                          fontWeight: 500,
                        }}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-2 ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className="max-w-[92%] rounded-2xl px-4 py-3"
                    style={{
                      backgroundColor:
                        msg.sender === 'user' ? 'var(--color-primary)' : 'var(--color-surface)',
                      color: msg.sender === 'user' ? 'var(--color-on-primary)' : 'var(--color-ink)',
                      border:
                        msg.sender === 'user' ? 'none' : '1px solid var(--color-hairline)',
                    }}
                  >
                    <p className="type-body-sm m-0 whitespace-pre-wrap">{msg.text}</p>

                    {msg.sender === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0 && (
                      <div className="mt-3">
                        <ChainOfThought
                          title={`Reasoning steps (${msg.toolCalls.length})`}
                          defaultOpen={false}
                          steps={msg.toolCalls.map((toolName, idx) => ({
                            id: `${msg.id}-tool-${idx}`,
                            title: toolName.replace(/_/g, ' '),
                            status: 'complete',
                          }))}
                        />
                      </div>
                    )}

                    {msg.sender === 'assistant' && msg.recommendations && msg.recommendations.length > 0 && (
                      <div className="mt-3 pt-2.5" style={{ borderTop: '1px solid var(--color-hairline)' }}>
                        <p className="type-body-xs m-0 mb-1" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                          {t('copilot.recommendationsTitle')}
                        </p>
                        <ul className="m-0 pl-4 flex flex-col gap-1">
                          {msg.recommendations.map((rec, idx) => (
                            <li key={idx} className="type-body-xs" style={{ color: 'var(--color-body)' }}>
                              {rec}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {msg.sender === 'assistant' && msg.draftResponse && (
                      <div
                        className="mt-3 rounded-xl p-3"
                        style={{
                          backgroundColor: 'var(--color-canvas)',
                          border: '1px solid var(--color-hairline)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                            {t('copilot.draftTitle')}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyDraft(msg.id, msg.draftResponse || '')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded type-body-xs cursor-pointer"
                            style={{
                              backgroundColor: 'var(--color-surface)',
                              border: '1px solid var(--color-hairline)',
                              color: 'var(--color-ink)',
                            }}
                          >
                            {copiedId === msg.id ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedId === msg.id ? t('copilot.copiedDraft') : t('copilot.copyDraft')}</span>
                          </button>
                        </div>
                        <p className="type-body-xs m-0 whitespace-pre-wrap" style={{ color: 'var(--color-body)' }}>
                          {msg.draftResponse}
                        </p>
                      </div>
                    )}

                    {msg.sender === 'assistant' && msg.references && msg.references.length > 0 && (
                      <div className="mt-3 pt-2.5" style={{ borderTop: '1px solid var(--color-hairline)' }}>
                        <p className="type-body-xs m-0 mb-1.5" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                          {t('copilot.referencesTitle')}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.references.map((ref) => (
                            <button
                              key={`${ref.type}-${ref.id}`}
                              type="button"
                              disabled={!ref.route}
                              onClick={() => {
                                if (ref.route) {
                                  navigate(ref.route)
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 type-body-xs cursor-pointer disabled:cursor-default"
                              style={{
                                backgroundColor: 'var(--color-canvas)',
                                border: '1px solid var(--color-hairline)',
                                color: ref.route ? 'var(--color-primary)' : 'var(--color-body)',
                              }}
                            >
                              <span>{ref.id}</span>
                              {ref.route && <ExternalLink size={11} aria-hidden="true" />}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {loading && (
                <div
                  className="self-start rounded-2xl px-4 py-3 type-body-xs"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-hairline)',
                    color: 'var(--color-muted)',
                  }}
                >
                  {t('copilot.thinking')}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl p-3 flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--status-red-bg)',
                    border: '1px solid var(--status-red-border)',
                  }}
                >
                  <span className="type-body-xs" style={{ color: 'var(--status-red-text)' }}>
                    {error}
                  </span>
                  {lastFailedPrompt && (
                    <button
                      type="button"
                      onClick={() => submitMessage(lastFailedPrompt)}
                      className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full px-3 py-1 type-body-xs cursor-pointer"
                      onClick={() => submitMessage(lastFailedPrompt, { isRetry: true })}
                      className="inline-flex items-center gap-1 rounded-full px-3 py-1 type-body-xs cursor-pointer"
                      style={{
                        backgroundColor: 'var(--color-canvas)',
                        border: '1px solid var(--color-hairline)',
                        color: 'var(--color-ink)',
                        fontWeight: 600,
                      }}
                    >
                      <RotateCcw size={12} />
                      <span>{t('common.retry')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Input Footer */}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void submitMessage(input)
              }}
              className="flex items-center gap-2 px-4 py-3"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderTop: '1px solid var(--color-hairline)',
              }}
            >
              <input
                type="text"
                aria-label={t('copilot.placeholder')}
                placeholder={t('copilot.placeholder')}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={loading}
                maxLength={2000}
                className="min-w-0 flex-1 px-3.5 py-2 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-full)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label={t('copilot.send')}
                className="inline-flex items-center justify-center rounded-lg px-4 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed btn-mainline-primary"
                style={{
                  minHeight: 'var(--target-min-height)',
                }}
              >
                <Send size={16} />
              </button>
            </form>
          </aside>
        </div>,
        document.body,
      )}
    </>
  )
}
