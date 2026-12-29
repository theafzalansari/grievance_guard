import '../styles/landing.css'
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
        <HeroSection />

        <SectionTransitionDivider variant="steps" />

        <div className="gg-scroll-reveal">
          <DepartmentStrip />
        </div>

        <SectionTransitionDivider variant="notch" />

        <div className="gg-scroll-reveal">
          <FeaturesSection />
        </div>

        <SectionTransitionDivider variant="jagged" />

        <div className="gg-scroll-reveal">
          <RoutingFlowSection />
        </div>

        <SectionTransitionDivider variant="steps" />

        <div>
          <Suspense fallback={<div className="min-h-[680px]" aria-hidden="true" />}>
            <CivicComparisonShowcase />
            <ScrollTriggerRefresh />
          </Suspense>
        </div>

        <SectionTransitionDivider variant="notch" />

        <div className="gg-scroll-reveal">
          <Suspense fallback={<div className="min-h-[600px]" aria-hidden="true" />}>
            <FaqSection />
            <ScrollTriggerRefresh />
          </Suspense>
        </div>
      </main>

      <SectionTransitionDivider variant="steps" />

      <LandingFooter />

      <Suspense fallback={null}>
        <HomepageFaqAssistant />
      </Suspense>
    </div>
  )
}
