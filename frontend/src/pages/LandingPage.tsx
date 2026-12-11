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

const TRUST_CAPABILITIES = [
  {
    icon: Languages,
    label: 'Marathi, Hindi & English',
    detail: 'Native text and voice intake',
  },
  {
    icon: UserCheck,
    label: 'Human-in-the-Loop',
    detail: 'Officers oversee sensitive cases',
  },
  {
    icon: Eye,
    label: 'Explainable Decisions',
    detail: 'Transparent reasoning & precedents',
  },
  {
    icon: Scale,
    label: 'Policy-Controlled Automation',
    detail: 'Deterministic rules govern routing',
  },
] as const

const WORKFLOW_STEPS = [
  {
    step: '01',
    icon: MessageSquarePlus,
    title: 'Citizen Submission',
    description: 'Citizens submit complaints in Marathi, Hindi, or English via text or voice.',
  },
  {
    step: '02',
    icon: Cpu,
    title: 'AI Intake',
    description: 'AI structures the complaint, detects urgency, and retrieves similar historical cases.',
  },
  {
    step: '03',
    icon: Scale,
    title: 'Policy Validation',
    description: 'Deterministic policy rules check eligibility, risk thresholds, and escalation gates.',
  },
  {
    step: '04',
    icon: Building2,
    title: 'Department Routing',
    description: 'Permitted actions route cleanly to the responsible municipal or civic department.',
  },
  {
    step: '05',
    icon: CheckCircle2,
    title: 'Officer Resolution',
    description: 'Human officers review escalated cases, verify outcomes, and close with an audit trail.',
  },
] as const

const CORE_FEATURES = [
  {
    icon: Languages,
    title: 'Multilingual Complaint Intake',
    description:
      'Accepts citizen grievances in Marathi, Hindi, and English through structured text or voice.',
  },
  {
    icon: FileSearch,
    title: 'Similar-Case Retrieval',
    description:
      'Finds relevant historical precedents using multilingual semantic search to inform classification.',
  },
  {
    icon: Scale,
    title: 'Deterministic Policy Engine',
    description:
      'Evaluates explicit, auditable rules before any automated routing action is permitted.',
  },
  {
    icon: UserCheck,
    title: 'Human Officer Escalation',
    description:
      'Routes sensitive, ambiguous, or high-impact grievances directly to authorized officers.',
  },
  {
    icon: Clock,
    title: 'SLA Risk Intelligence',
    description:
      'Monitors resolution windows to surface cases approaching escalation deadlines.',
  },
  {
    icon: Layers,
    title: 'Incident Clustering',
    description:
      'Groups recurring locality or infrastructure complaints to help departments spot systemic issues.',
  },
  {
    icon: GitBranch,
    title: 'Explainable Decision Cards',
    description:
      'Presents classification rationale, matched precedents, and triggered policy rules clearly.',
  },
  {
    icon: Lock,
    title: 'Privacy by Design',
    description:
      'Separates citizen-facing intake from internal officer tooling with strict server-side boundaries.',
  },
] as const

export function LandingPage() {
  const navigate = useNavigate()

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
                Multilingual Civic Grievance Redressal
              </p>

              <h1
                className="type-display-md"
                style={{ marginBottom: 'var(--space-sm)' }}
              >
                Every Grievance Deserves to Be Heard.
              </h1>

              <p
                className="type-body-md m-0"
                style={{
                  color: 'var(--color-body)',
                  marginBottom: 'var(--space-lg)',
                  maxWidth: '580px',
                }}
              >
                GrievanceGuard empowers citizens to submit complaints in Marathi, Hindi, and
                English. AI structures intake and retrieves historical precedents, while
                deterministic policy rules and human officers retain full control over
                sensitive decisions.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" onClick={() => navigate('/submit-grievance')}>
                  <span>Submit a Grievance</span>
                  <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Button>

                <Button variant="secondary" onClick={() => navigate('/app/overview')}>
                  <span>Explore the Platform</span>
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
                  How It Works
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
                  <div key={item.label} className="flex items-start gap-3">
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
                        {item.label}
                      </p>
                      <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                        {item.detail}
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
                HOW IT WORKS
              </p>
              <h2 id="how-it-works-heading" className="type-heading-xl">
                From citizen voice to accountable resolution.
              </h2>
              <p className="type-body-md m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
                Every submission moves through a transparent five-stage pipeline combining
                multilingual AI assistance with deterministic policy verification.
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
                        {item.title}
                      </h3>
                      <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                        {item.description}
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
                CORE FEATURES
              </p>
              <h2 id="features-heading" className="type-heading-xl">
                Built for civic scale and institutional trust.
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {CORE_FEATURES.map((feature) => {
                const Icon = feature.icon
                return (
                  <Card key={feature.title}>
                    <Icon
                      size={20}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      style={{ color: 'var(--color-primary)', marginBottom: 'var(--space-xs)' }}
                    />
                    <h3 className="type-heading-sm" style={{ marginBottom: 'var(--space-xxs)' }}>
                      {feature.title}
                    </h3>
                    <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
                      {feature.description}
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
                    RESPONSIBLE AI
                  </span>
                </div>
                <h2 id="responsible-ai-heading" className="type-heading-xl">
                  AI assists. Policy and officers decide.
                </h2>
                <p className="type-body-md m-0 mt-3" style={{ color: 'var(--color-muted)' }}>
                  Public grievance redressal demands accountability. GrievanceGuard strictly
                  separates probabilistic AI suggestions from deterministic governance rules.
                </p>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Card surface="canvas">
                  <h3 className="type-heading-sm mb-2">Policy Precedence</h3>
                  <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
                    AI classifications never override deterministic policy rules or statutory
                    routing constraints.
                  </p>
                </Card>

                <Card surface="canvas">
                  <h3 className="type-heading-sm mb-2">No Sensitive Auto-Closure</h3>
                  <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
                    Sensitive, high-risk, or policy-flagged grievances are never automatically
                    closed without human officer sign-off.
                  </p>
                </Card>

                <Card surface="canvas">
                  <h3 className="type-heading-sm mb-2">Full Auditability</h3>
                  <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
                    Every retrieved precedent, policy check, and officer intervention is recorded
                    for transparent review.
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
                  Ready to inspect the officer workspace?
                </h2>
                <p className="type-body-md m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
                  Explore the GrievanceGuard operations shell, department routing views, and live
                  service health diagnostics.
                </p>
              </div>

              <Button variant="primary" onClick={() => navigate('/app/overview')}>
                <span>Open Officer Workspace</span>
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
