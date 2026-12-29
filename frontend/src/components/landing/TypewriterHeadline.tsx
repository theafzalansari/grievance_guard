import gsap from 'gsap'
import { useEffect, useMemo, useState } from 'react'
import { useLanguage } from '../../contexts/LanguageContext'
import type { UiLanguage } from '../../i18n/translations'

export interface TypewriterHeadlineProps {
  text?: string
  className?: string
  style?: React.CSSProperties
}

interface LocalizedHeadlineConfig {
  prefix: string
  suffixes: readonly [string, string, string, string]
}

// Keep vowel marks and conjuncts together when typing Devanagari.
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null
function characters(text: string) {
  return segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text)
}

const HEADLINE_BY_LANG: Record<UiLanguage, LocalizedHeadlineConfig> = {
  en: {
    prefix: 'Every Grievance Deserves',
    suffixes: [
      'To Be Heard.',
      'To Get Resolved.',
      'To Make a Difference.',
      'To Build Better Communities.',
    ],
  },
  hi: {
    prefix: 'हर शिकायत को हक है',
    suffixes: [
      'सुने जाने का।',
      'समाधान पाने का।',
      'बदलाव लाने का।',
      'बेहतर समाज बनाने का।',
    ],
  },
  mr: {
    prefix: 'प्रत्येक तक्रारीला हक्क आहे',
    suffixes: [
      'ऐकले जाण्याचा.',
      'निराकरणाचा.',
      'बदल घडवण्याचा.',
      'उत्तम समाज घडवण्याचा.',
    ],
  },
}

/**
 * Two-line GSAP typewriter headline supporting EN / HI / MR:
 * - Line 1 (prefix) is permanently static and never wraps with the cursor
 * - Line 2 animates through 4 localized purpose phrases with reserved height
 * - Cursor stays attached to the animated text on Line 2
 * - Rebuilds cleanly on language switches and respects prefers-reduced-motion
 */
export function TypewriterHeadline({ className = '', style }: TypewriterHeadlineProps) {
  const { language } = useLanguage()
  const config = HEADLINE_BY_LANG[language] ?? HEADLINE_BY_LANG.en

  const phrases = useMemo(() => config.suffixes.map(characters), [config])
  const [phraseIndex, setPhraseIndex] = useState(0)
  const [charCount, setCharCount] = useState<number>(config.suffixes[0].length)
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const isReduced = Boolean(mq?.matches)
    setReducedMotion(isReduced)

    setPhraseIndex(0)

    if (isReduced) {
      setCharCount(phrases[0].length)
      return
    }

    setCharCount(0)
    const tl = gsap.timeline({ repeat: -1 })

    phrases.forEach(({ length }, idx) => {
      const proxy = { count: 0 }
      tl.call(() => {
        setPhraseIndex(idx)
        setCharCount(0)
      })
      tl.to(proxy, {
        count: length,
        duration: Math.max(0.75, length * 0.05),
        ease: 'none',
        onUpdate: () => setCharCount(Math.round(proxy.count)),
      })
      tl.to({}, { duration: 1.8 })
      tl.to(proxy, {
        count: 0,
        duration: Math.max(0.45, length * 0.03),
        ease: 'none',
        onUpdate: () => setCharCount(Math.round(proxy.count)),
      })
      tl.to({}, { duration: 0.25 })
    })

    return () => {
      tl.kill()
    }
  }, [phrases])

  const activeSuffix = reducedMotion
    ? config.suffixes[0]
    : (phrases[phraseIndex] ?? phrases[0]).slice(0, charCount).join('')

  return (
    <h1 className={`flex flex-col items-center text-center ${className}`} style={style}>
      {/* Accessible static text for screen readers & SEO */}
      <span className="sr-only">{`${config.prefix} ${config.suffixes[0]}`}</span>

      {/* Line 1: Strictly static prefix */}
      <span aria-hidden="true" className="block w-full text-balance">
        {config.prefix}
      </span>

      <span
        aria-hidden="true"
        className="civic-phrase relative mt-1 grid w-full justify-items-center"
        data-testid="typewriter-animated-line"
      >
        {/* Size against each translation, including the cursor, before typing starts. */}
        {config.suffixes.map(phrase => (
          <span key={phrase} className="invisible col-start-1 row-start-1 select-none">
            {phrase}<span className="inline-block w-[7px]" />
          </span>
        ))}
        <span className="col-start-1 row-start-1">
          <span style={{ color: 'var(--color-link)' }}>{activeSuffix}</span>
          {!reducedMotion && (
            <span
              data-testid="typewriter-cursor"
              className="inline-block w-[3px] h-[0.82em] ml-1 align-baseline animate-pulse rounded-full"
              style={{ backgroundColor: 'currentColor', opacity: 0.65 }}
            />
          )}
        </span>
      </span>
    </h1>
  )
}
