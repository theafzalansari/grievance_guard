import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  FileSearch,
  GitBranch,
  Languages,
  Layers,
  Lock,
  MessageSquarePlus,
  Scale,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { useLanguage } from '../contexts/LanguageContext'

const TRUST_CAPABILITIES = [
  {
    icon: Languages,
    labelKey: 'landing.trust1Label',
    detailKey: 'landing.trust1Detail',
  },
  {
    icon: UserCheck,
    labelKey: 'landing.trust2Label',
    detailKey: 'landing.trust2Detail',
  },
  {
    icon: Eye,
    labelKey: 'landing.trust3Label',
    detailKey: 'landing.trust3Detail',
  },
  {
    icon: Scale,
    labelKey: 'landing.trust4Label',
    detailKey: 'landing.trust4Detail',
  },
] as const

const WORKFLOW_STEPS = [
  {
    step: '01',
    icon: MessageSquarePlus,
    titleKey: 'landing.step1Title',
    descKey: 'landing.step1Desc',
  },
  {
    step: '02',
    icon: Cpu,
    titleKey: 'landing.step2Title',
    descKey: 'landing.step2Desc',
  },
  {
    step: '03',
    icon: Scale,
    titleKey: 'landing.step3Title',
    descKey: 'landing.step3Desc',
  },
  {
    step: '04',
    icon: Building2,
    titleKey: 'landing.step4Title',
    descKey: 'landing.step4Desc',
  },
  {
    step: '05',
    icon: CheckCircle2,
    titleKey: 'landing.step5Title',
    descKey: 'landing.step5Desc',
  },
] as const

const CORE_FEATURES = [
  {
    icon: Languages,
    titleKey: 'landing.feature1Title',
    descKey: 'landing.feature1Desc',
  },
  {
    icon: FileSearch,
    titleKey: 'landing.feature2Title',
    descKey: 'landing.feature2Desc',
  },
  {
    icon: Scale,
    titleKey: 'landing.feature3Title',
    descKey: 'landing.feature3Desc',
  },
  {
    icon: UserCheck,
    titleKey: 'landing.feature4Title',
    descKey: 'landing.feature4Desc',
  },
  {
    icon: Clock,
    titleKey: 'landing.feature5Title',
    descKey: 'landing.feature5Desc',
  },
  {
    icon: Layers,
    titleKey: 'landing.feature6Title',
    descKey: 'landing.feature6Desc',
  },
  {
    icon: GitBranch,
    titleKey: 'landing.feature7Title',
    descKey: 'landing.feature7Desc',
  },
  {
    icon: Lock,
    titleKey: 'landing.feature8Title',
    descKey: 'landing.feature8Desc',
  },
] as const

export function LandingPage() {
  const navigate = useNavigate()
  const { t } = useLanguage()

  return (
    <div
      className="flex min-h-screen flex-col"
      style={{ backgroundColor: 'var(--color-canvas)' }}
    >
      <Navbar fixed />

      <main className="flex-1">
        {/* 1. Full-Bleed Background Hero Section */}
        <section
          id="overview"
          className="relative flex min-h-[100svh] w-full items-center hero-fullbleed"
          style={{
            paddingTop: '104px',
            paddingBottom: 'var(--space-band)',
            scrollMarginTop: '96px',
          }}
        >
          {/* Subtle White-to-Transparent Readability Overlay */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hero-readability-overlay"
          />

          <Container className="relative z-10">
            <div style={{ maxWidth: '650px' }}>
              <p
                className="type-body-sm m-0"
                style={{
                  color: 'var(--color-primary)',
                  fontWeight: 600,
                  marginBottom: 'var(--space-xs)',
                }}
              >
                {t('landing.heroEyebrow')}
              </p>

              <h1
                className="type-display-md"
                style={{ marginBottom: 'var(--space-sm)' }}
              >
                {t('landing.heroTitle')}
              </h1>

              <p
                className="type-body-md m-0"
                style={{
                  color: 'var(--color-body)',
                  marginBottom: 'var(--space-lg)',
                  maxWidth: '580px',
                }}
              >
                {t('landing.heroSubtitle')}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" onClick={() => navigate('/submit-grievance')}>
                  <span>{t('landing.ctaSubmit')}</span>
                  <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Button>

                <Button variant="secondary" onClick={() => navigate('/login')}>
                  <span>{t('landing.ctaPortals')}</span>
                </Button>

                <a
                  href="#how-it-works"
                  className="inline-flex items-center justify-center rounded-full px-5 no-underline hover:underline"
                  style={{
                    minHeight: 'var(--target-min-height)',
                    fontSize: 'var(--text-body-sm-size)',
                    color: 'var(--color-primary)',
                    fontWeight: 500,
                  }}
                >
                  {t('landing.ctaHowItWorks')}
                </a>
              </div>
            </div>
          </Container>
        </section>

        {/* 2. Trust / Capabilities Strip */}
        <section
          aria-label="Core platform capabilities"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderTop: '1px solid var(--color-hairline)',
            borderBottom: '1px solid var(--color-hairline)',
            paddingTop: 'var(--space-xl)',
            paddingBottom: 'var(--space-xl)',
          }}
        >
          <Container>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {TRUST_CAPABILITIES.map((item) => {
                const Icon = item.icon
                return (
                  <div key={item.labelKey} className="flex items-start gap-3">
                    <Icon
                      size={20}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }}
                    />
                    <div>
                      <p
                        className="type-body-sm m-0"
                        style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                      >
                        {t(item.labelKey)}
                      </p>
                      <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                        {t(item.detailKey)}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </Container>
        </section>

        {/* 3. How It Works */}
        <section
          id="how-it-works"
          aria-labelledby="how-it-works-heading"
          style={{
            paddingTop: 'var(--space-band)',
            paddingBottom: 'var(--space-band)',
            scrollMarginTop: '96px',
          }}
        >
          <Container>
            <div style={{ maxWidth: '640px', marginBottom: 'var(--space-xxl)' }}>
              <p
                className="type-body-xs m-0 mb-2"
                style={{ color: 'var(--color-primary)', fontWeight: 600, letterSpacing: '0.04em' }}
              >
                {t('landing.howItWorksEyebrow')}
              </p>
              <h2 id="how-it-works-heading" className="type-heading-xl">
                {t('landing.howItWorksHeading')}
              </h2>
              <p className="type-body-md m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
                {t('landing.howItWorksSubtitle')}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
              {WORKFLOW_STEPS.map((item, index) => {
                const Icon = item.icon
                return (
                  <Card key={item.step} className="flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <span
                          className="type-body-xs"
                          style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                        >
                          {item.step}
                        </span>
                        {index < WORKFLOW_STEPS.length - 1 && (
                          <ArrowRight
                            size={14}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className="hidden md:block"
                            style={{ color: 'var(--color-faint)' }}
                          />
                        )}
                      </div>
                      <Icon
                        size={20}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        style={{ color: 'var(--color-ink)', marginBottom: 'var(--space-xs)' }}
                      />
                      <h3 className="type-heading-sm" style={{ marginBottom: 'var(--space-xxs)' }}>
                        {t(item.titleKey)}
                      </h3>
                      <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                        {t(item.descKey)}
                      </p>
                    </div>
                  </Card>
                )
              })}
            </div>
          </Container>
        </section>

        {/* 4. Core Features */}
        <section
          id="features"
          aria-labelledby="features-heading"
          style={{
            paddingTop: 'var(--space-section)',
            paddingBottom: 'var(--space-band)',
            borderTop: '1px solid var(--color-hairline)',
            scrollMarginTop: '96px',
          }}
        >
          <Container>
            <div style={{ maxWidth: '640px', marginBottom: 'var(--space-xxl)' }}>
              <p
                className="type-body-xs m-0 mb-2"
                style={{ color: 'var(--color-primary)', fontWeight: 600, letterSpacing: '0.04em' }}
              >
                {t('landing.featuresEyebrow')}
              </p>
              <h2 id="features-heading" className="type-heading-xl">
                {t('landing.featuresHeading')}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {CORE_FEATURES.map((feature) => {
                const Icon = feature.icon
                return (
                  <Card key={feature.titleKey}>
                    <Icon
                      size={20}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      style={{ color: 'var(--color-primary)', marginBottom: 'var(--space-xs)' }}
                    />
                    <h3 className="type-heading-sm" style={{ marginBottom: 'var(--space-xxs)' }}>
                      {t(feature.titleKey)}
                    </h3>
                    <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
                      {t(feature.descKey)}
                    </p>
                  </Card>
                )
              })}
            </div>
          </Container>
        </section>

        {/* 5. Responsible AI Section */}
        <section
          id="responsible-ai"
          aria-labelledby="responsible-ai-heading"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderTop: '1px solid var(--color-hairline)',
            borderBottom: '1px solid var(--color-hairline)',
            paddingTop: 'var(--space-band)',
            paddingBottom: 'var(--space-band)',
            scrollMarginTop: '96px',
          }}
        >
          <Container>
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-5">
                <div className="flex items-center gap-2 mb-3">
                  <ShieldCheck
                    size={20}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    style={{ color: 'var(--color-primary)' }}
                  />
                  <span
                    className="type-body-xs"
                    style={{ color: 'var(--color-primary)', fontWeight: 600, letterSpacing: '0.04em' }}
                  >
                    {t('landing.responsibleEyebrow')}
                  </span>
                </div>
                <h2 id="responsible-ai-heading" className="type-heading-xl">
                  {t('landing.responsibleHeading')}
                </h2>
                <p className="type-body-md m-0 mt-3" style={{ color: 'var(--color-muted)' }}>
                  {t('landing.responsibleSubtitle')}
                </p>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Card surface="canvas">
                  <h3 className="type-heading-sm mb-2">{t('landing.resp1Title')}</h3>
                  <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
                    {t('landing.resp1Desc')}
                  </p>
                </Card>

                <Card surface="canvas">
                  <h3 className="type-heading-sm mb-2">{t('landing.resp2Title')}</h3>
                  <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
                    {t('landing.resp2Desc')}
                  </p>
                </Card>

                <Card surface="canvas">
                  <h3 className="type-heading-sm mb-2">{t('landing.resp3Title')}</h3>
                  <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
                    {t('landing.resp3Desc')}
                  </p>
                </Card>
              </div>
            </div>
          </Container>
        </section>

        {/* 6. Final CTA */}
        <section
          aria-labelledby="final-cta-heading"
          style={{
            paddingTop: 'var(--space-band)',
            paddingBottom: 'var(--space-band)',
          }}
        >
          <Container>
            <div
              className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-md)',
                padding: 'var(--space-xxl)',
              }}
            >
              <div style={{ maxWidth: '580px' }}>
                <h2 id="final-cta-heading" className="type-heading-xl">
                  {t('landing.finalCtaTitle')}
                </h2>
                <p className="type-body-md m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
                  {t('landing.finalCtaDesc')}
                </p>
              </div>

              <Button variant="primary" onClick={() => navigate('/login')}>
                <span>{t('landing.finalCtaBtn')}</span>
                <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>
          </Container>
        </section>
      </main>

      <Footer />
    </div>
  )
}
