import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import {
  DepartmentStrip,
  FaqSection,
  FeaturesSection,
  HeroSection,
  LandingFooter,
  LandingNavbar,
  RoutingFlowSection,
} from '../components/landing'

export function LandingPage() {
  const location = useLocation()

  useEffect(() => {
    if (!location.hash) return
    const id = location.hash.slice(1)
    if (!id) return

    const frameId = requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth' })
    })

    return () => cancelAnimationFrame(frameId)
  }, [location.hash])

  return (
    <div className="landing-root flex min-h-screen flex-col">
      <LandingNavbar />

      <main className="flex-1">
        <HeroSection />
        <DepartmentStrip />
        <FeaturesSection />
        <RoutingFlowSection />
        <FaqSection />
      </main>

      <LandingFooter />
    </div>
  )
}
