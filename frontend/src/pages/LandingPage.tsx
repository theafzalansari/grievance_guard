import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import {
  DepartmentStrip,
  FaqSection,
  FeaturesSection,
  HeroSection,
  HomepageFaqAssistant,
  LandingFooter,
  LandingNavbar,
  RoutingFlowSection,
} from '../components/landing'
import { CivicComparisonShowcase } from '../components/landing/CivicComparisonShowcase'
import { ScrollProgressBar } from '../components/landing/ScrollProgressBar'
import { SectionTransitionDivider } from '../components/landing/SectionTransitionDivider'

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

    gsap.registerPlugin(ScrollTrigger)
    const ctx = gsap.context(() => {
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

    return () => ctx.revert()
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
          <CivicComparisonShowcase />
        </div>

        <SectionTransitionDivider from="dark" to="light" variant="notch" accent="green" />

        {/* 6. Light: Public FAQ & Accountability */}
        <div data-surface="light" className="gg-scroll-reveal">
          <FaqSection />
        </div>
      </main>

      <SectionTransitionDivider from="light" to="dark" variant="steps" accent="orange" />

      {/* 7. Dark Forest Footer with Oversized GRIEVANCEGUARD Wordmark */}
      <div data-surface="dark">
        <LandingFooter />
      </div>

      <HomepageFaqAssistant />
    </div>
  )
}
