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
  suffixes: readonly [string, string, string]
}

const HEADLINE_BY_LANG: Record<UiLanguage, LocalizedHeadlineConfig> = {
  en: {
    prefix: 'Every Grievance Deserves',
    suffixes: ['to Be Heard.', 'to Get Resolved.', 'to Drive Change.'],
  },
  hi: {
    prefix: 'हर शिकायत को हक है',
    suffixes: ['सुने जाने का।', 'समाधान पाने का।', 'बदलाव लाने का।'],
  },
  mr: {
    prefix: 'प्रत्येक तक्रारीला हक्क आहे',
    suffixes: ['ऐकले जाण्याचा.', 'निराकरणाचा.', 'बदल घडवण्याचा.'],
  },
}

/**
 * GSAP-driven fixed-prefix, animated-suffix typewriter headline supporting EN/HI/MR:
 * - Prefix remains permanently visible across all language switches
 * - Only the suffix cycles through 3 localized phrases
 * - Rebuilds cleanly on language change without stale closures or duplicate timelines
 * - Respects prefers-reduced-motion and provides accessible static text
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
        duration: Math.max(0.8, phrase.length * 0.055),
        ease: 'none',
        onUpdate: () => setCharCount(Math.round(proxy.count)),
      })
      tl.to({}, { duration: 2.0 })
      tl.to(proxy, {
        count: 0,
        duration: Math.max(0.45, phrase.length * 0.032),
        ease: 'none',
        onUpdate: () => setCharCount(Math.round(proxy.count)),
      })
      tl.to({}, { duration: 0.28 })
    })

    return () => {
      tl.kill()
    }
  }, [language])

  const longestSuffix = config.suffixes.reduce((a, b) => (a.length >= b.length ? a : b))
  const longestFullText = `${config.prefix} ${longestSuffix}`
  const activeSuffix = reducedMotion
    ? config.suffixes[0]
    : (config.suffixes[phraseIndex] ?? config.suffixes[0]).slice(0, charCount)

  return (
    <h1 className={`relative grid ${className}`} style={style}>
      {/* Accessible static text for screen readers & SEO */}
      <span className="sr-only">{`${config.prefix} ${config.suffixes[0]}`}</span>

      {/* Invisible static sizer to prevent layout shifts */}
      <span
        aria-hidden="true"
        className="col-start-1 row-start-1 opacity-0 pointer-events-none select-none"
      >
        {longestFullText}
      </span>

      {/* Visible fixed prefix + animated DESIGN.md emerald-green suffix */}
      <span aria-hidden="true" className="col-start-1 row-start-1">
        <span>{config.prefix} </span>
        <span style={{ color: 'var(--color-link)' }}>{activeSuffix}</span>
        {!reducedMotion && (
          <span
            className="inline-block w-[3px] h-[0.82em] ml-1.5 align-middle animate-pulse"
            style={{ backgroundColor: 'var(--color-link)' }}
          />
        )}
      </span>
    </h1>
  )
}
