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
