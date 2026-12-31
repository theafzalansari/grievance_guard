import { AlertCircle, Loader2, Mic, Square, X } from 'lucide-react'
import { useVoiceDictation } from '../hooks/useVoiceDictation'
import type { GrievanceLanguage } from '../services/grievanceService'
import type { TranscribeResponse } from '../services/transcriptionService'
import { Button } from './Button'
import { Soundwave } from './animated/Soundwave'

interface VoiceInputButtonProps {
  language?: GrievanceLanguage
  disabled?: boolean
  onTranscript: (result: TranscribeResponse) => void
}

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** Mic control that records speech and hands a reviewable transcript to the parent. */
export function VoiceInputButton({ language, disabled = false, onTranscript }: VoiceInputButtonProps) {
  const { status, error, elapsedSeconds, maxSeconds, lastTranscript, stream, isSupported, start, stop, cancel } =
    useVoiceDictation({ language, onTranscript })

  const busy = status === 'requesting' || status === 'processing'

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-3">
        {status === 'recording' ? (
          <>
            <Button variant="primary" onClick={stop} aria-label="Stop recording and transcribe">
              <Square size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Stop · {formatClock(elapsedSeconds)}</span>
            </Button>
            <Soundwave active stream={stream} className="px-1" />
            <Button variant="secondary" onClick={cancel}>
              <X size={14} strokeWidth={1.75} aria-hidden="true" />
              Cancel
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            onClick={start}
            disabled={disabled || busy || !isSupported}
            aria-label="Speak your complaint"
          >
            {busy ? (
              <Loader2 size={15} strokeWidth={1.75} aria-hidden="true" className="animate-spin" />
            ) : (
              <Mic size={15} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>
              {status === 'requesting'
                ? 'Waiting for microphone…'
                : status === 'processing'
                  ? 'Transcribing…'
                  : 'Speak your complaint'}
            </span>
          </Button>
        )}
      </div>

      <p role="status" aria-live="polite" className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
        {status === 'recording' &&
          `Recording… speak in Marathi, Hindi, or English (up to ${maxSeconds} seconds).`}
        {status === 'idle' &&
          lastTranscript &&
          'Transcript added above. Please review and edit it before continuing.'}
        {status === 'idle' &&
          !lastTranscript &&
          !error &&
          isSupported &&
          'Audio is converted to text and is not saved.'}
      </p>

      {!isSupported && (
        <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
          Voice input is not available in this browser. Please type your complaint above.
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            borderRadius: 'var(--radius-xs)',
          }}
        >
          <AlertCircle
            size={16}
            strokeWidth={1.75}
            aria-hidden="true"
            style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }}
          />
          <p className="type-body-xs m-0" style={{ color: 'var(--color-body)' }}>
            {error} You can also type your complaint above.
          </p>
        </div>
      )}
    </div>
  )
}
