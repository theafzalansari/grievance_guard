import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Lock, RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLanguage } from '../../contexts/LanguageContext'

export type ShieldJourneyStage =
  | 'hero'
  | 'voice'
  | 'sensitive'
  | 'fair-redress'
  | 'resolution'
  | 'pipeline'
  | 'footer'

const STAGE_LABEL_KEYS: Record<ShieldJourneyStage, 'shield.stage.hero' | 'shield.stage.voice' | 'shield.stage.sensitive' | 'shield.stage.fairRedress' | 'shield.stage.resolution' | 'shield.stage.pipeline' | 'shield.stage.footer'> = {
  hero: 'shield.stage.hero',
  voice: 'shield.stage.voice',
  sensitive: 'shield.stage.sensitive',
  'fair-redress': 'shield.stage.fairRedress',
  resolution: 'shield.stage.resolution',
  pipeline: 'shield.stage.pipeline',
  footer: 'shield.stage.footer',
}

// 5 SVG arc segments around circumference 2*PI*42 (~263.9)
const RING_SEGMENTS = [
  { id: 1, rotate: -90 },
  { id: 2, rotate: -18 },
  { id: 3, rotate: 54 },
  { id: 4, rotate: 126 },
  { id: 5, rotate: 198 },
] as const

/**
 * Persistent scroll-driven "Shield Journey" companion on the public homepage.
 * Uses layered SVG + CSS 3D transforms + GSAP ScrollTrigger (transform & opacity only).
 * Decorative (aria-hidden="true", pointer-events: none), pauses when tab is hidden,
 * and renders static when prefers-reduced-motion is enabled.
 */
export function ShieldStoryCompanion() {
  const { t } = useLanguage()
  const [stage, setStage] = useState<ShieldJourneyStage>('hero')
  const [pipelineStep, setPipelineStep] = useState<number>(1)
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 })
  const [reducedMotion, setReducedMotion] = useState(false)
  const [tabHidden, setTabHidden] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return

    const updateEnv = () => {
      setIsMobile(window.innerWidth < 768)
      setReducedMotion(Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
    }
    updateEnv()

    const handleVisibility = () => {
      setTabHidden(document.hidden)
    }

    window.addEventListener('resize', updateEnv, { passive: true })
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('resize', updateEnv)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  // Subtle mouse-tilt (max ~8deg) + cursor glow on desktop hero
  useEffect(() => {
    if (typeof window === 'undefined' || reducedMotion || isMobile || tabHidden) {
      return
    }
    const handlePointerMove = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(1, window.innerWidth) - 0.5
      const ny = e.clientY / Math.max(1, window.innerHeight) - 0.5
      setTilt({
        rx: Number((-ny * 8).toFixed(2)),
        ry: Number((nx * 8).toFixed(2)),
        gx: Math.round((nx + 0.5) * 100),
        gy: Math.round((ny + 0.5) * 100),
      })
    }
    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    return () => window.removeEventListener('pointermove', handlePointerMove)
  }, [reducedMotion, isMobile, tabHidden])

  // GSAP ScrollTrigger story state tracking across homepage sections
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return

    gsap.registerPlugin(ScrollTrigger)
    const ctx = gsap.context(() => {
      const bindSection = (
        selector: string,
        onEnterStage: ShieldJourneyStage,
        onProgress?: (progress: number) => void,
      ) => {
        const el = document.querySelector(selector)
        if (!el) return
        ScrollTrigger.create({
          trigger: el,
          start: 'top 55%',
          end: 'bottom 45%',
          onEnter: () => setStage(onEnterStage),
          onEnterBack: () => setStage(onEnterStage),
          onUpdate: onProgress ? (self) => onProgress(self.progress) : undefined,
        })
      }

      bindSection('#overview', 'hero')
      bindSection('#features', 'voice', (p) => {
        setStage(p > 0.55 ? 'sensitive' : 'voice')
      })
      bindSection('#how-it-works', 'fair-redress', (p) => {
        setStage(p > 0.62 ? 'resolution' : 'fair-redress')
      })
      bindSection('[data-testid="pinned-pour-glass-section"]', 'pipeline', (p) => {
        setStage('pipeline')
        const step = Math.min(5, Math.max(1, Math.floor(p * 5) + 1))
        setPipelineStep(step)
      })
      bindSection('footer', 'footer')
    })

    return () => ctx.revert()
  }, [])

  const isPaused = reducedMotion || tabHidden
  const scale = stage === 'fair-redress' ? 0.86 : stage === 'footer' ? 0.88 : 1
  const driftX = stage === 'fair-redress' && !isMobile ? -8 : 0
  const glowOpacity = stage === 'footer' ? 0.16 : stage === 'hero' ? 0.52 : 0.36
  const ringClass =
    isPaused || stage === 'footer' || stage === 'pipeline'
      ? ''
      : stage === 'fair-redress'
        ? 'gg-shield-ring-fast'
        : 'gg-shield-ring-slow'

  const showWaves = stage === 'voice' && !isPaused
  const showLock = stage === 'sensitive'
  const showReopen = stage === 'resolution'
  const isStage5Stamp = stage === 'pipeline' && pipelineStep === 5

  return (
    <div
      aria-hidden="true"
      data-testid="shield-story-companion"
      data-shield-stage={stage}
      data-pipeline-step={pipelineStep}
      className={`pointer-events-none fixed left-4 bottom-5 md:left-6 md:bottom-6 xl:top-1/2 xl:bottom-auto xl:-translate-y-1/2 z-30 flex flex-col items-center gap-1.5 select-none ${
        isPaused ? 'gg-shield-paused' : ''
      }`}
      style={{
        transform: isMobile
          ? undefined
          : `translate3d(${driftX}px, 0, 0) scale(${scale})`,
        transition: reducedMotion ? 'none' : 'transform 350ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      <div
        className={`relative flex h-[56px] w-[56px] md:h-[82px] md:w-[82px] items-center justify-center ${
          !isPaused && stage === 'hero' ? 'gg-shield-float' : ''
        }`}
        style={{
          perspective: '700px',
          transform:
            !isMobile && !reducedMotion && stage === 'hero'
              ? `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`
              : undefined,
          transition: 'transform 160ms ease-out',
        }}
      >
        {/* Cursor / Ambient Emerald Glow */}
        <div
          className="absolute -inset-2 rounded-full blur-lg transition-opacity duration-300"
          style={{
            opacity: glowOpacity,
            background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(34, 197, 94, 0.72), transparent 70%)`,
          }}
        />

        {/* Voice Companion Concentric Sound Waves (CSS only, no audio) */}
        {showWaves && (
          <>
            <span
              className="gg-shield-wave absolute inset-0 rounded-full"
              style={{ border: '1.5px solid rgba(34, 197, 94, 0.65)' }}
            />
            <span
              className="gg-shield-wave absolute inset-0 rounded-full"
              style={{ border: '1.5px solid rgba(34, 197, 94, 0.45)', animationDelay: '0.9s' }}
            />
          </>
        )}

        {/* Stage 5 Verified Closure Pulse Ring */}
        {isStage5Stamp && !isPaused && (
          <span
            className="gg-shield-wave absolute inset-0 rounded-full"
            style={{ border: '2px solid #22c55e' }}
          />
        )}

        {/* Separate Orbit Ring Layer (5 segments for pipeline, continuous orbit otherwise) */}
        <svg
          viewBox="0 0 100 100"
          className={`absolute inset-0 h-full w-full ${ringClass}`}
        >
          {stage === 'pipeline' ? (
            RING_SEGMENTS.map((seg) => {
              const active = seg.id <= pipelineStep
              return (
                <circle
                  key={seg.id}
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  stroke={active ? '#22c55e' : 'rgba(255, 255, 255, 0.16)'}
                  strokeWidth={active ? '3.5' : '2'}
                  strokeDasharray="42 234"
                  strokeLinecap="round"
                  transform={`rotate(${seg.rotate} 50 50)`}
                  style={{ transition: 'stroke 250ms ease, stroke-width 250ms ease' }}
                />
              )
            })
          ) : (
            <circle
              cx="50"
              cy="50"
              r="44"
              fill="none"
              stroke="rgba(34, 197, 94, 0.45)"
              strokeWidth="2"
              strokeDasharray="16 10 48 10"
              strokeLinecap="round"
            />
          )}
        </svg>

        {/* Core Shield Layer */}
        <div
          className={`relative flex h-[40px] w-[40px] md:h-[56px] md:w-[56px] items-center justify-center rounded-full ${
            isStage5Stamp && !isPaused ? 'gg-shield-pulse-stamp' : ''
          }`}
          style={{
            background: 'linear-gradient(145deg, #123D2B 0%, #080D0A 100%)',
            border: '1.5px solid rgba(34, 197, 94, 0.55)',
            boxShadow: '0 8px 22px -6px rgba(0, 0, 0, 0.7)',
          }}
        >
          <svg viewBox="0 0 64 64" className="h-6 w-6 md:h-8 md:w-8" fill="none">
            <path
              d="M32 6L11 15V30.5C11 44.5 20 55.8 32 59C44 55.8 53 44.5 53 30.5V15L32 6Z"
              fill="#174C3C"
              stroke="#22c55e"
              strokeWidth="2.5"
            />
            {!showLock && (
              <path
                d="M23 32.5L29.2 38.7L42 25.5"
                stroke="#6EE7B7"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>

          {/* Sensitive Cases Padlock Morph */}
          {showLock && (
            <span
              className="absolute inset-0 flex items-center justify-center rounded-full"
              style={{ backgroundColor: 'rgba(8, 13, 10, 0.55)' }}
            >
              <Lock size={16} className="text-[#F28C28]" strokeWidth={2.4} />
            </span>
          )}

          {/* Citizen Resolution Confirm/Reopen Sweep Badge */}
          {showReopen && (
            <span
              className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full"
              style={{
                backgroundColor: '#123D2B',
                border: '1px solid #22c55e',
                color: '#6EE7B7',
              }}
            >
              <RotateCcw size={11} strokeWidth={2.4} />
            </span>
          )}
        </div>
      </div>

      {/* Desktop Stage Pill (EN/HI/MR translated) */}
      <span
        className="hidden lg:inline-block rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.04em]"
        style={{
          backgroundColor: 'rgba(8, 13, 10, 0.78)',
          border: '1px solid rgba(34, 197, 94, 0.28)',
          color: '#DCE7E0',
        }}
      >
        {t(STAGE_LABEL_KEYS[stage])}
      </span>
    </div>
  )
}
