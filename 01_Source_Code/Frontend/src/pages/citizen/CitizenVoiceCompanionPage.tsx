import { ThemedSelect } from '../../components/ThemedSelect'
import {
  AlertCircle,
  CheckCircle2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Card } from '../../components'
import { Soundwave } from '../../components/animated/Soundwave'
import { useLanguage } from '../../contexts/LanguageContext'
import { convertToWav } from '../../services/audioEncoding'
import type { Grievance, GrievanceLanguage } from '../../services/grievanceService'
import {
  confirmVoiceCompanionSubmit,
  sendVoiceCompanionChat,
  synthesizeVoiceCompanionTts,
  transcribeVoiceCompanionAudio,
  type VoiceDraftSummary,
  type VoiceIntent,
} from '../../services/voiceCompanionService'

interface ChatMessage {
  id: string
  role: 'citizen' | 'assistant'
  text: string
  intent?: VoiceIntent
}

const VOICE_LANGUAGES: ReadonlyArray<{ value: GrievanceLanguage; label: string; bcp47: string }> = [
  { value: 'English', label: 'English', bcp47: 'en-IN' },
  { value: 'Hindi', label: 'हिन्दी (Hindi)', bcp47: 'hi-IN' },
  { value: 'Marathi', label: 'मराठी (Marathi)', bcp47: 'mr-IN' },
]

export function CitizenVoiceCompanionPage() {
  const { t } = useLanguage()
  const [language, setLanguage] = useState<GrievanceLanguage>('English')
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [transcriptDraft, setTranscriptDraft] = useState('')
  const [isRecording, setIsRecording] = useState(false)
  const [activeStream, setActiveStream] = useState<MediaStream | null>(null)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [failedMessage, setFailedMessage] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [isAudioLoading, setIsAudioLoading] = useState(false)
  const [ttsMode, setTtsMode] = useState<'edge' | 'browser' | 'text'>('edge')
  const [lastAssistantReply, setLastAssistantReply] = useState<string>('')
  const [error, setError] = useState<string | null>(null)

  const [draft, setDraft] = useState<VoiceDraftSummary | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editCategoryId, setEditCategoryId] = useState('')
  const [editSubcategory, setEditSubcategory] = useState('')
  const [editDistrict, setEditDistrict] = useState('')
  const [editTaluka, setEditTaluka] = useState('')
  const [editLocality, setEditLocality] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submittedRecord, setSubmittedRecord] = useState<Grievance | null>(null)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)

  const micSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'

  const stopSpeech = () => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      audioRef.current = null
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setIsSpeaking(false)
  }

  useEffect(() => {
    return () => {
      stopSpeech()
      streamRef.current?.getTracks().forEach((tr) => tr.stop())
    }
  }, [])

  const speakWithBrowserFallback = (text: string, lang: GrievanceLanguage) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setTtsMode('text')
      setIsSpeaking(false)
      return
    }
    try {
      const utterance = new SpeechSynthesisUtterance(text)
      const matched = VOICE_LANGUAGES.find((item) => item.value === lang)
      utterance.lang = matched?.bcp47 ?? 'en-IN'
      utterance.onend = () => setIsSpeaking(false)
      utterance.onerror = () => {
        setTtsMode('text')
        setIsSpeaking(false)
      }
      setTtsMode('browser')
      setIsSpeaking(true)
      window.speechSynthesis.cancel()
      window.speechSynthesis.speak(utterance)
    } catch {
      setTtsMode('text')
      setIsSpeaking(false)
    }
  }

  const playAssistantSpeech = async (text: string, lang: GrievanceLanguage) => {
    stopSpeech()
    if (!text.trim()) return
    setIsAudioLoading(true)
    try {
      const blob = await synthesizeVoiceCompanionTts({ text, language: lang })
      const url = URL.createObjectURL(blob)
      audioUrlRef.current = url
      const audio = new Audio(url)
      audioRef.current = audio
      audio.onended = () => setIsSpeaking(false)
      audio.onerror = () => {
        setIsSpeaking(false)
        speakWithBrowserFallback(text, lang)
      }
      setTtsMode('edge')
      setIsSpeaking(true)
      await audio.play()
    } catch {
      speakWithBrowserFallback(text, lang)
    } finally {
      setIsAudioLoading(false)
    }
  }

  const startRecording = async () => {
    setError(null)
    if (!micSupported) {
      setError('Microphone recording is not supported in this browser. Please type your message below.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      setActiveStream(stream)
      chunksRef.current = []
      const recorder = new MediaRecorder(stream)
      recorderRef.current = recorder

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data)
      }

      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop())
        streamRef.current = null
        setActiveStream(null)
        setIsRecording(false)
        const recordedBlob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        if (recordedBlob.size === 0) {
          setError('No audio was captured. Please try again or type your message.')
          return
        }
        setIsTranscribing(true)
        try {
          const wav = await convertToWav(recordedBlob)
          const res = await transcribeVoiceCompanionAudio(wav, language)
          setTranscriptDraft((prev) => (prev.trim() ? `${prev.trim()} ${res.transcript}` : res.transcript))
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : 'Unable to transcribe audio.')
        } finally {
          setIsTranscribing(false)
        }
      }

      recorder.start()
      setIsRecording(true)
    } catch {
      setError('Microphone permission was denied or unavailable. Please type your message below.')
      setIsRecording(false)
    }
  }

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    }
  }

  const syncDraftEditors = (nextDraft: VoiceDraftSummary | null | undefined) => {
    setDraft(nextDraft ?? null)
    if (!nextDraft) return
    if (nextDraft.title) setEditTitle(nextDraft.title)
    if (nextDraft.description) setEditDescription(nextDraft.description)
    if (nextDraft.category_id) setEditCategoryId(nextDraft.category_id)
    if (nextDraft.subcategory) setEditSubcategory(nextDraft.subcategory)
    if (nextDraft.district) setEditDistrict(nextDraft.district)
    if (nextDraft.taluka) setEditTaluka(nextDraft.taluka)
    if (nextDraft.village_or_city) setEditLocality(nextDraft.village_or_city)
  }

  const handleSendMessage = async () => {
    const cleaned = transcriptDraft.trim()
    if (!cleaned || isSending) return
    setError(null)
    setIsSending(true)
    setFailedMessage('')
    const messageId = 'u-' + Date.now()
    setMessages((prev) => [
      ...prev,
      { id: messageId, role: 'citizen', text: cleaned },
    ])
    setTranscriptDraft('')

    try {
      const res = await sendVoiceCompanionChat({
        session_id: sessionId,
        message: cleaned,
        language,
      })
      setSessionId(res.session_id)
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.assistant_reply,
          intent: res.intent,
        },
      ])
      setLastAssistantReply(res.assistant_reply)
      syncDraftEditors(res.draft)
      void playAssistantSpeech(res.assistant_reply, res.language)
    } catch (err: unknown) {
      setMessages(prev => prev.filter(message => message.id !== messageId))
      setFailedMessage(cleaned)
      setTranscriptDraft(current => current || cleaned)
      setError(err instanceof Error ? err.message : 'Unable to reach Voice Companion.')
    } finally {
      setIsSending(false)
    }
  }

  const handleConfirmSubmit = async () => {
    if (!sessionId || submitting) return
    setError(null)
    setSubmitting(true)
    try {
      const created = await confirmVoiceCompanionSubmit({
        session_id: sessionId,
        title: editTitle.trim(),
        description: editDescription.trim(),
        language,
        category_id: editCategoryId.trim(),
        subcategory: editSubcategory.trim() || null,
        district: editDistrict.trim(),
        taluka: editTaluka.trim(),
        village_or_city: editLocality.trim(),
        confirm_submission: true,
      })
      setSubmittedRecord(created)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to submit grievance.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card surface="canvas">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="type-heading-lg m-0">{t('voice.title')}</h2>
            <p className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
              {t('voice.subtitle')}
            </p>
          </div>

          <label className="flex flex-col gap-1 shrink-0">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              {t('voice.languageLabel')}
            </span>
            <ThemedSelect
              aria-label={t('voice.languageLabel')}
              value={language}
              onChange={(e) => setLanguage(e.target.value as GrievanceLanguage)}
              className="min-w-[130px] max-w-full px-3 type-body-sm"
              style={{
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
                color: 'var(--color-ink)',
              }}
            >
              {VOICE_LANGUAGES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </ThemedSelect>
          </label>
        </div>
      </Card>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 type-body-sm"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-hairline)',
            borderRadius: 'var(--radius-sm)',
            color: 'var(--color-primary)',
            fontWeight: 600,
          }}
        >
          <AlertCircle size={17} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Conversation History */}
      <Card surface="canvas">
        <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
          <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
            {ttsMode === 'text' ? 'Text reply' : 'Voice Assistant'}
          </span>

          <div className="flex items-center gap-2">
            {isAudioLoading && (
              <span className="type-body-xs" style={{ color: 'var(--color-primary)' }}>
                {t('voice.audioLoading')}
              </span>
            )}
            {isSpeaking && (
              <Button variant="secondary" onClick={stopSpeech}>
                <VolumeX size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>{t('voice.stopSpeakingBtn')}</span>
              </Button>
            )}
            {lastAssistantReply && !isSpeaking && (
              <Button
                variant="secondary"
                onClick={() => void playAssistantSpeech(lastAssistantReply, language)}
              >
                <RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>{t('voice.replayBtn')}</span>
              </Button>
            )}
          </div>
        </div>

        <div className="flex min-h-[140px] max-h-[360px] flex-col gap-2.5 overflow-y-auto mb-3 rounded-xl p-1">
          {messages.length === 0 ? (
            <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
              {t('voice.emptyChat')}
            </p>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className="p-3.5"
                style={{
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor:
                    msg.role === 'citizen' ? 'var(--color-surface)' : 'var(--color-canvas)',
                  alignSelf: msg.role === 'citizen' ? 'flex-end' : 'flex-start',
                  maxWidth: '88%',
                }}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                    {msg.role === 'citizen' ? 'You' : 'GrievanceGuard'}
                  </span>
                  {msg.intent && (
                    <span className="type-body-xs" style={{ color: 'var(--color-faint)' }}>
                      · {msg.intent}
                    </span>
                  )}
                  {msg.role === 'assistant' && (
                    <Volume2 size={13} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-muted)' }} />
                  )}
                </div>
                <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', whiteSpace: 'pre-wrap' }}>
                  {msg.text}
                </p>
              </div>
            ))
          )}
        </div>

        {/* Voice Recording + Editable Transcript Input */}
        <div className="flex flex-col gap-2.5 pt-3" style={{ borderTop: '1px solid var(--color-hairline)' }}>
          <div className="flex flex-wrap items-center gap-2.5">
            {!isRecording ? (
              <Button
                variant="primary"
                onClick={() => void startRecording()}
                disabled={!micSupported || isTranscribing}
              >
                {micSupported ? (
                  <Mic size={16} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <MicOff size={16} strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{t('voice.recordBtn')}</span>
              </Button>
            ) : (
              <Button variant="primary" onClick={stopRecording}>
                <Square size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>{t('voice.stopRecordBtn')}</span>
              </Button>
            )}

            {isRecording && (
              <span
                role="status"
                className="inline-flex items-center gap-2 px-3 py-1.5 type-body-xs"
                style={{
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'var(--color-surface)',
                  border: '1px solid var(--color-primary)',
                  color: 'var(--color-primary)',
                  fontWeight: 600,
                }}
              >
                <span
                  className="inline-flex items-center justify-center rounded-full animate-pulse"
                  style={{
                    width: '26px',
                    height: '26px',
                    backgroundColor: 'var(--color-primary)',
                    color: 'var(--color-on-primary)',
                  }}
                >
                  <Mic size={14} strokeWidth={2} aria-hidden="true" />
                </span>
                <Soundwave active={isRecording} stream={activeStream} barCount={7} />
                <span>{t('voice.listening')}</span>
              </span>
            )}
            {isTranscribing && (
              <span role="status" className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                {t('voice.transcribing')}
              </span>
            )}
            {isSending && (
              <span role="status" className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                {t('voice.thinking')}
              </span>
            )}
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              {t('voice.transcriptLabel')}
            </span>
            <textarea
              rows={3}
              value={transcriptDraft}
              onChange={(e) => setTranscriptDraft(e.target.value)}
              placeholder={t('voice.transcriptPlaceholder')}
              className="p-3 type-body-sm"
              style={{
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
                color: 'var(--color-ink)',
                resize: 'vertical',
              }}
            />
          </label>

          <div className="flex justify-end">
            <Button
              variant="primary"
              onClick={() => void handleSendMessage()}
              disabled={!transcriptDraft.trim() || isSending}
            >
              <span>{failedMessage && transcriptDraft.trim() === failedMessage ? 'Retry' : t('voice.sendBtn')}</span>
              <Send size={15} strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>

      {/* Structured Draft & Explicit Confirmation */}
      {draft && !submittedRecord && (
        <Card surface="surface">
          <h3 className="type-heading-md m-0 mb-2">{t('voice.draftHeading')}</h3>
          {draft.department_name && (
            <p className="type-body-xs m-0 mb-3" style={{ color: 'var(--color-muted)' }}>
              Department: {draft.department_name} ({draft.department_id})
            </p>
          )}
          {draft.policy_warnings.length > 0 && (
            <div
              className="mb-4 p-3 type-body-xs"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-xs)',
                color: 'var(--color-ink)',
              }}
            >
              {draft.policy_warnings.join(' ')}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Title
              </span>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Category ID
              </span>
              <input
                type="text"
                value={editCategoryId}
                onChange={(e) => setEditCategoryId(e.target.value)}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Description
              </span>
              <textarea
                rows={3}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="p-3 type-body-sm"
                style={{
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                District
              </span>
              <input
                type="text"
                value={editDistrict}
                onChange={(e) => setEditDistrict(e.target.value)}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Taluka
              </span>
              <input
                type="text"
                value={editTaluka}
                onChange={(e) => setEditTaluka(e.target.value)}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Village / City / Locality
              </span>
              <input
                type="text"
                value={editLocality}
                onChange={(e) => setEditLocality(e.target.value)}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                }}
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            {draft.missing_fields.length > 0 ? (
              <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Missing: {draft.missing_fields.join(', ')}
              </span>
            ) : (
              <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                Ready for your explicit confirmation
              </span>
            )}
            <Button
              variant="primary"
              disabled={
                submitting ||
                !editTitle.trim() ||
                !editDescription.trim() ||
                !editCategoryId.trim() ||
                !editDistrict.trim() ||
                !editTaluka.trim() ||
                !editLocality.trim()
              }
              onClick={() => void handleConfirmSubmit()}
            >
              <span>{submitting ? t('voice.submittingBtn') : t('voice.confirmSubmitBtn')}</span>
            </Button>
          </div>
        </Card>
      )}

      {submittedRecord && (
        <Card surface="canvas">
          <div className="flex items-start gap-3">
            <CheckCircle2 size={20} strokeWidth={1.75} style={{ color: 'var(--color-primary)', marginTop: '2px' }} />
            <div>
              <h3 className="type-heading-md m-0">Grievance Submitted</h3>
              <p className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                Tracking ID: <strong>{submittedRecord.grievance_id}</strong> · Status:{' '}
                {submittedRecord.status}
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Big Centered Active Microphone Popup while Speaking */}
      {isRecording && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('voice.listening')}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{
            backgroundColor: 'var(--color-overlay)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <div
            className="w-full max-w-sm max-h-[90dvh] overflow-y-auto flex flex-col items-center text-center p-6 sm:p-8 gap-5"
            style={{
              backgroundColor: 'var(--color-canvas)',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid var(--color-hairline)',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <span
              className="type-body-xs px-3 py-1"
              style={{
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-muted)',
                fontWeight: 600,
              }}
            >
              {language}
            </span>

            <div className="relative flex items-center justify-center my-2">
              <span
                aria-hidden="true"
                className="absolute rounded-full animate-ping"
                style={{
                  width: '108px',
                  height: '108px',
                  backgroundColor: 'var(--color-primary-soft)',
                }}
              />
              <span
                className="relative inline-flex items-center justify-center rounded-full"
                style={{
                  width: '88px',
                  height: '88px',
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-on-primary)',
                }}
              >
                <Mic size={38} strokeWidth={1.75} aria-hidden="true" />
              </span>
            </div>

            <div>
              <h3 className="type-heading-md m-0" style={{ color: 'var(--color-ink)' }}>
                {t('voice.listening')}
              </h3>
            </div>

            <Button variant="primary" onClick={stopRecording} className="w-full">
              <Square size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>{t('voice.stopRecordBtn')}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
