import gsap from 'gsap'
import { useEffect, useState } from 'react'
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

  const [phraseIndex, setPhraseIndex] = useState(0)
  const [charCount, setCharCount] = useState<number>(config.suffixes[0].length)
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const isReduced = Boolean(mq?.matches)
    setReducedMotion(isReduced)

    const suffixes = HEADLINE_BY_LANG[language]?.suffixes ?? HEADLINE_BY_LANG.en.suffixes
    setPhraseIndex(0)

    if (isReduced) {
      setCharCount(suffixes[0].length)
      return
    }

    setCharCount(0)
    const tl = gsap.timeline({ repeat: -1 })

    suffixes.forEach((phrase, idx) => {
      const proxy = { count: 0 }
      tl.call(() => {
        setPhraseIndex(idx)
        setCharCount(0)
      })
      tl.to(proxy, {
        count: phrase.length,
        duration: Math.max(0.75, phrase.length * 0.05),
        ease: 'none',
        onUpdate: () => setCharCount(Math.round(proxy.count)),
      })
      tl.to({}, { duration: 1.8 })
      tl.to(proxy, {
        count: 0,
        duration: Math.max(0.45, phrase.length * 0.03),
        ease: 'none',
        onUpdate: () => setCharCount(Math.round(proxy.count)),
      })
      tl.to({}, { duration: 0.25 })
    })

    return () => {
      tl.kill()
    }
  }, [language])

  const longestSuffix = config.suffixes.reduce((a, b) => (a.length >= b.length ? a : b))
  const activeSuffix = reducedMotion
    ? config.suffixes[0]
    : (config.suffixes[phraseIndex] ?? config.suffixes[0]).slice(0, charCount)

  return (
    <h1 className={`flex flex-col items-center text-center ${className}`} style={style}>
      {/* Accessible static text for screen readers & SEO */}
      <span className="sr-only">{`${config.prefix} ${config.suffixes[0]}`}</span>

      {/* Line 1: Strictly static prefix */}
      <span aria-hidden="true" className="block w-full sm:whitespace-nowrap">
        {config.prefix}
      </span>

      {/* Line 2: Reserved-height animated line with cursor pinned inline (never wraps to 3rd line) */}
      <span
        aria-hidden="true"
        className="relative grid w-full justify-items-center mt-1 sm:mt-2 text-[26px] leading-[1.08] sm:text-[42px] md:text-[50px] lg:text-[58px] xl:text-[66px]"
        data-testid="typewriter-animated-line"
      >
        {/* Invisible sizer prevents vertical jumping during typing/deletion */}
        <span className="col-start-1 row-start-1 opacity-0 pointer-events-none select-none px-2 sm:whitespace-nowrap">
          {longestSuffix}
        </span>

        {/* Visible animated phrase + attached cursor */}
        <span className="col-start-1 row-start-1 px-2 sm:whitespace-nowrap">
          <span style={{ color: 'var(--color-link)' }}>{activeSuffix}</span>
          {!reducedMotion && (
            <span
              data-testid="typewriter-cursor"
              className="inline-block w-[3px] h-[0.82em] ml-1 align-baseline animate-pulse rounded-full"
              style={{ backgroundColor: 'var(--color-orange)' }}
            />
          )}
        </span>
      </span>
    </h1>
  )
}
