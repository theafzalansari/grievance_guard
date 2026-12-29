import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import {
  DepartmentStrip,
  FeaturesSection,
  HeroSection,
  LandingFooter,
  LandingNavbar,
  RoutingFlowSection,
} from '../components/landing'
import { ScrollProgressBar } from '../components/landing/ScrollProgressBar'
import { SectionTransitionDivider } from '../components/landing/SectionTransitionDivider'

const CivicComparisonShowcase = lazy(() =>
  import('../components/landing/CivicComparisonShowcase').then((m) => ({
    default: m.CivicComparisonShowcase,
  })),
)
const FaqSection = lazy(() =>
  import('../components/landing/FaqSection').then((m) => ({ default: m.FaqSection })),
)
const HomepageFaqAssistant = lazy(() =>
  import('../components/landing/HomepageFaqAssistant').then((m) => ({
    default: m.HomepageFaqAssistant,
  })),
)

function ScrollTriggerRefresh() {
  useEffect(() => {
    ScrollTrigger.refresh()
  }, [])
  return null
}

export function LandingPage() {
  const location = useLocation()
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!location.hash) return
    const id = location.hash.slice(1)
    if (!id) return

    const frameId = requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth' })
    })

    return () => cancelAnimationFrame(frameId)
  }, [location.hash])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function' || !rootRef.current) {
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let cancelled = false
    let ctx: gsap.Context | undefined
    const setup = () => {
      if (cancelled) return
      gsap.registerPlugin(ScrollTrigger)
      ctx = gsap.context(() => {
        gsap.utils.toArray<HTMLElement>('.gg-scroll-reveal').forEach((sectionEl) => {
          gsap.from(sectionEl, {
            y: 26,
            opacity: 0,
            duration: 0.65,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: sectionEl,
              start: 'top 86%',
              once: true,
            },
          })
        })

        gsap.utils.toArray<HTMLElement>('.gg-footer-wordmark-parallax').forEach((el) => {
          gsap.fromTo(
            el,
            { y: 18, opacity: 0.72 },
            {
              y: 0,
              opacity: 1,
              ease: 'none',
              scrollTrigger: {
                trigger: el,
                start: 'top 95%',
                end: 'bottom 90%',
                scrub: true,
              },
            },
          )
        })
      }, rootRef)
    }

    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    let idleId: number | undefined
    let timeoutId: number | undefined
    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(setup, { timeout: 1500 })
    } else {
      timeoutId = window.setTimeout(setup, 200)
    }

    return () => {
      cancelled = true
      if (idleId !== undefined) w.cancelIdleCallback?.(idleId)
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      ctx?.revert()
    }
  }, [])

  return (
    <div ref={rootRef} className="landing-root flex min-h-screen flex-col">
      <ScrollProgressBar />
      <LandingNavbar />

      <main className="flex-1">
        {/* 1. Dark Hero */}
        <div data-surface="dark">
          <HeroSection />
        </div>

        <SectionTransitionDivider from="dark" to="light" variant="steps" accent="green" />

        {/* 2. Light Cream: Civic Scale & Department Reach */}
        <div data-surface="light" className="gg-scroll-reveal">
          <DepartmentStrip />
        </div>

        <SectionTransitionDivider from="light" to="dark" variant="notch" accent="orange" />

        {/* 3. Dark: Core Platform Capabilities (Intake, AI Triage, SLA, Verification) */}
        <div data-surface="dark" className="gg-scroll-reveal">
          <FeaturesSection />
        </div>

        <SectionTransitionDivider from="dark" to="light" variant="jagged" accent="green" />

        {/* 4. Light Cream: 5-Stage Transparent Journey & Routing */}
        <div data-surface="light" className="gg-scroll-reveal">
          <RoutingFlowSection />
        </div>

        <SectionTransitionDivider from="light" to="dark" variant="steps" accent="orange" />

        {/* 5. Vision-by-Dandy-Inspired Interactive Glassmorphism Comparison */}
        <div data-surface="dark">
          <Suspense fallback={null}>
            <CivicComparisonShowcase />
            <ScrollTriggerRefresh />
          </Suspense>
        </div>

        <SectionTransitionDivider from="dark" to="light" variant="notch" accent="green" />

        {/* 6. Light: Public FAQ & Accountability */}
        <div data-surface="light" className="gg-scroll-reveal">
          <Suspense fallback={null}>
            <FaqSection />
            <ScrollTriggerRefresh />
          </Suspense>
        </div>
      </main>

      <SectionTransitionDivider from="light" to="dark" variant="steps" accent="orange" />

      {/* 7. Dark Forest Footer with Oversized GRIEVANCEGUARD Wordmark */}
      <div data-surface="dark">
        <LandingFooter />
      </div>

      <Suspense fallback={null}>
        <HomepageFaqAssistant />
      </Suspense>
    </div>
  )
}
