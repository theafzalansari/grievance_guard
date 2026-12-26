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
          y: 24,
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
    }, rootRef)

    return () => ctx.revert()
  }, [])

  return (
    <div ref={rootRef} className="landing-root flex min-h-screen flex-col">
      <LandingNavbar />

      <main className="flex-1">
        <HeroSection />
        <SectionTransitionDivider accent="green" />
        <div className="gg-scroll-reveal">
          <DepartmentStrip />
        </div>
        <SectionTransitionDivider accent="orange" />
        <div className="gg-scroll-reveal">
          <FeaturesSection />
        </div>
        <SectionTransitionDivider accent="green" />
        <div className="gg-scroll-reveal">
          <RoutingFlowSection />
        </div>
        <SectionTransitionDivider accent="orange" />
        <div className="gg-scroll-reveal">
          <FaqSection />
        </div>
      </main>

      <LandingFooter />
      <HomepageFaqAssistant />
    </div>
  )
}
