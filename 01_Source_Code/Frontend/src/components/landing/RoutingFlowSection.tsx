import {
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  MessageSquarePlus,
  RotateCcw,
  Scale,
} from 'lucide-react'
import { useRef } from 'react'
import { useLanguage } from '../../contexts/LanguageContext'
import { AnimatedBeam } from '../animated/AnimatedBeam'
import { DashedLine } from './DashedLine'

const BRAND_WATERMARK_TEXT = 'fair redress'

export function RoutingFlowSection() {
  const { t } = useLanguage()
  const flowContainerRef = useRef<HTMLDivElement>(null)
  const intakeNodeRef = useRef<HTMLDivElement>(null)
  const classifyNodeRef = useRef<HTMLDivElement>(null)
  const routeNodeRef = useRef<HTMLDivElement>(null)
  const slaNodeRef = useRef<HTMLDivElement>(null)
  const resolveNodeRef = useRef<HTMLDivElement>(null)

  const pipelineNodes = [
    { ref: intakeNodeRef, step: '01', label: 'Intake', Icon: MessageSquarePlus },
    { ref: classifyNodeRef, step: '02', label: 'AI Classification', Icon: Cpu },
    { ref: routeNodeRef, step: '03', label: 'Department Routing', Icon: Scale },
    { ref: slaNodeRef, step: '04', label: 'SLA Countdown', Icon: Clock },
    { ref: resolveNodeRef, step: '05', label: 'Verified Resolution', Icon: CheckCircle2 },
  ]

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-heading"
      className="py-16 sm:py-20 lg:py-24 overflow-hidden"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderTop: '1px solid var(--color-hairline)',
        borderBottom: '1px solid var(--color-hairline)',
        scrollMarginTop: '68px',
      }}
    >
      <div className="landing-container">
        <div className="mx-auto max-w-[700px] text-center">
          <h2
            id="how-it-works-heading"
            className="text-[28px] leading-[1.14] font-semibold tracking-[-0.025em] sm:text-[36px] lg:text-[42px]"
            style={{ color: 'var(--color-ink)' }}
          >
            {t('landing.howItWorksHeading')}
          </h2>
          <p
            className="m-0 mt-3 text-[15px] leading-[1.6] sm:text-[16px]"
            style={{ color: 'var(--color-muted)' }}
          >
            {t('landing.ml.flowSubtitle')}
          </p>
        </div>

        {/* Animated 5-stage signal pipeline: horizontal equal-width grid on desktop, vertical stack on mobile (<= 768px) */}
        <div
          ref={flowContainerRef}
          className="relative mt-10 grid grid-cols-1 gap-4 rounded-xl px-4 py-5 md:grid-cols-5 md:gap-4 lg:mt-12 lg:px-6"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
          }}
        >
          <AnimatedBeam
            containerRef={flowContainerRef}
            fromRef={intakeNodeRef}
            toRef={resolveNodeRef}
            duration={4}
          />

          {pipelineNodes.map(({ ref, step, label, Icon }) => (
            <div
              key={step}
              ref={ref}
              className="relative z-10 flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 md:flex-col md:justify-center md:text-center md:px-3 md:py-3.5"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
              }}
            >
              <span
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--color-champagne)',
                  border: '1px solid var(--color-champagne-border)',
                  color: 'var(--color-champagne-ink)',
                }}
              >
                <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <span
                  className="block font-mono text-[10px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {step}
                </span>
                <span
                  className="block text-[12px] font-semibold leading-tight"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {label}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Mainline Resource-Allocation Style Dashed Bento Grid */}
        <div className="mt-8 lg:mt-10">
          <DashedLine orientation="horizontal" fade />

          {/* Top Row: 2 columns (01 Intake | 02 AI Classification) */}
          <div className="grid grid-cols-1 md:grid-cols-2">
            {/* Step 01 */}
            <div className="relative flex flex-col py-8 md:pr-8 lg:py-9 lg:pr-10">
              <div>
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <MessageSquarePlus size={13} strokeWidth={2} aria-hidden="true" />
                  {t('landing.ml.flow1Badge')}
                </span>
                <h3
                  className="mt-2 text-[20px] font-semibold tracking-[-0.02em]"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {t('landing.step1Title')}
                </h3>
                <p
                  className="m-0 mt-2 text-[14px] leading-[1.55] max-w-[460px] sm:text-[15px]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {t('landing.ml.flow1Desc')}
                </p>
              </div>

              <div
                className="mt-auto pt-6"
              >
                <div
                  className="rounded-xl p-4"
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                  }}
                >
                  <div className="flex flex-wrap gap-2">
                    {['Text Input', 'Voice Note', 'Up to 3 Photos', 'GPS Pin'].map((chip) => (
                      <span
                        key={chip}
                        className="rounded-md px-2.5 py-1 text-[12px] font-medium"
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          color: 'var(--color-body)',
                          border: '1px solid var(--color-hairline)',
                        }}
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                  <div
                    className="mt-3 flex items-center justify-between text-[12px]"
                    style={{ color: 'var(--color-muted)' }}
                  >
                    <span>मराठी · हिंदी · English</span>
                    <span className="font-mono font-medium" style={{ color: 'var(--color-ink)' }}>
                      ~60 sec
                    </span>
                  </div>
                </div>
              </div>

              <div className="hidden md:block absolute top-0 bottom-0 right-0">
                <DashedLine orientation="vertical" fade={false} />
              </div>
              <div className="md:hidden absolute bottom-0 left-0 right-0">
                <DashedLine orientation="horizontal" fade={false} />
              </div>
            </div>

            {/* Step 02 */}
            <div className="relative flex flex-col py-8 md:pl-8 lg:py-9 lg:pl-10">
              <div>
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <Cpu size={13} strokeWidth={2} aria-hidden="true" />
                  {t('landing.ml.flow2Badge')}
                </span>
                <h3
                  className="mt-2 text-[20px] font-semibold tracking-[-0.02em]"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {t('landing.step2Title')}
                </h3>
                <p
                  className="m-0 mt-2 text-[14px] leading-[1.55] max-w-[460px] sm:text-[15px]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {t('landing.ml.flow2Desc')}
                </p>
              </div>

              <div className="mt-auto pt-6">
                <div
                  className="rounded-xl p-4"
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                  }}
                >
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {[
                      { k: 'Category', v: 'Water' },
                      { k: 'Urgency', v: 'High' },
                      { k: 'Similar', v: '3 cases' },
                    ].map((item) => (
                      <div
                        key={item.k}
                        className="rounded-lg px-2 py-2.5"
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          border: '1px solid var(--color-hairline)',
                        }}
                      >
                        <span
                          className="block text-[10px] uppercase tracking-[0.05em]"
                          style={{ color: 'var(--color-muted)' }}
                        >
                          {item.k}
                        </span>
                        <span
                          className="mt-0.5 block text-[13px] font-semibold"
                          style={{ color: 'var(--color-ink)' }}
                        >
                          {item.v}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <DashedLine orientation="horizontal" fade />

          {/* Bottom Row: 3 columns — all bottom mini-previews aligned to one horizontal baseline via flex-col + mt-auto */}
          <div className="grid grid-cols-1 md:grid-cols-3">
            {/* Step 03 */}
            <div className="relative flex flex-col py-8 md:pr-6 lg:py-9 lg:pr-8">
              <div>
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <Scale size={13} strokeWidth={2} aria-hidden="true" />
                  {t('landing.ml.flow3Badge')}
                </span>
                <h3
                  className="mt-2 text-[19px] font-semibold tracking-[-0.02em]"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {t('landing.ml.flow3Heading')}
                </h3>
                <p
                  className="m-0 mt-1 text-[12px] font-medium"
                  style={{ color: 'var(--color-faint)' }}
                >
                  {t('landing.step3Title')}
                </p>
                <p
                  className="m-0 mt-2 text-[14px] leading-[1.55]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {t('landing.ml.flow3Desc')}
                </p>
              </div>

              <div className="mt-auto pt-5">
                <div
                  className="flex min-h-[68px] flex-wrap items-center gap-1.5 rounded-xl p-3"
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                  }}
                >
                  {['Water Supply', 'Public Works', 'Sanitation'].map((dept) => (
                    <span
                      key={dept}
                      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-hairline)',
                        color: 'var(--color-body)',
                      }}
                    >
                      <Building2 size={12} strokeWidth={1.8} aria-hidden="true" style={{ color: 'var(--color-ink)' }} />
                      {dept}
                    </span>
                  ))}
                </div>
              </div>

              <div className="hidden md:block absolute top-0 bottom-0 right-0">
                <DashedLine orientation="vertical" fade={false} />
              </div>
              <div className="md:hidden absolute bottom-0 left-0 right-0">
                <DashedLine orientation="horizontal" fade={false} />
              </div>
            </div>

            {/* Step 04 */}
            <div className="relative flex flex-col py-8 md:px-6 lg:py-9 lg:px-8">
              <div>
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <Clock size={13} strokeWidth={2} aria-hidden="true" />
                  {t('landing.ml.flow4Badge')}
                </span>
                <h3
                  className="mt-2 text-[19px] font-semibold tracking-[-0.02em]"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {t('landing.ml.flow4Heading')}
                </h3>
                <p
                  className="m-0 mt-1 text-[12px] font-medium"
                  style={{ color: 'var(--color-faint)' }}
                >
                  {t('landing.step4Title')}
                </p>
                <p
                  className="m-0 mt-2 text-[14px] leading-[1.55]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {t('landing.ml.flow4Desc')}
                </p>
              </div>

              <div className="mt-auto pt-5">
                <div
                  className="flex min-h-[68px] flex-col justify-center rounded-xl p-3.5"
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                  }}
                >
                  <div className="flex items-center justify-between text-[12px]">
                    <span style={{ color: 'var(--color-muted)' }}>SLA Window</span>
                    <span className="font-mono font-semibold" style={{ color: 'var(--color-ink)' }}>
                      36h remaining
                    </span>
                  </div>
                  <div
                    className="mt-2 h-1.5 w-full rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--color-surface)' }}
                  >
                    <div
                      className="h-full w-3/4 rounded-full"
                      style={{ backgroundColor: 'var(--color-primary)' }}
                    />
                  </div>
                </div>
              </div>

              <div className="hidden md:block absolute top-0 bottom-0 right-0">
                <DashedLine orientation="vertical" fade={false} />
              </div>
              <div className="md:hidden absolute bottom-0 left-0 right-0">
                <DashedLine orientation="horizontal" fade={false} />
              </div>
            </div>

            {/* Step 05 */}
            <div className="relative flex flex-col py-8 md:pl-6 lg:py-9 lg:pl-8">
              <div>
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <CheckCircle2 size={13} strokeWidth={2} aria-hidden="true" />
                  {t('landing.ml.flow5Badge')}
                </span>
                <h3
                  className="mt-2 text-[19px] font-semibold tracking-[-0.02em]"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {t('landing.ml.flow5Heading')}
                </h3>
                <p
                  className="m-0 mt-1 text-[12px] font-medium"
                  style={{ color: 'var(--color-faint)' }}
                >
                  {t('landing.step5Title')}
                </p>
                <p
                  className="m-0 mt-2 text-[14px] leading-[1.55]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {t('landing.ml.flow5Desc')}
                </p>
              </div>

              <div className="mt-auto pt-5">
                <div
                  className="flex min-h-[68px] flex-wrap items-center gap-2 rounded-xl p-3"
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                  }}
                >
                  <span
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold"
                    style={{
                      backgroundColor: 'var(--color-champagne)',
                      border: '1px solid var(--color-champagne-border)',
                      color: 'var(--color-champagne-ink)',
                    }}
                  >
                    <CheckCircle2 size={12} strokeWidth={2.2} aria-hidden="true" />
                    Verified Closed
                  </span>
                  <span
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      border: '1px solid var(--color-hairline)',
                      color: 'var(--color-body)',
                    }}
                  >
                    <RotateCcw size={12} strokeWidth={2} aria-hidden="true" />
                    Dispute
                  </span>
                </div>
              </div>
            </div>
          </div>

          <DashedLine orientation="horizontal" fade />
        </div>

        {/* Expanded fading brand watermark band */}
        <div
          aria-hidden="true"
          className="relative w-full overflow-hidden pt-8 pb-2 md:pt-12 md:pb-4 flex items-center justify-center"
        >
          <span
            className="font-semibold tracking-[-0.045em] whitespace-nowrap select-none pointer-events-none text-[clamp(4.2rem,17vw,18rem)] leading-[0.85] bg-gradient-to-b bg-clip-text text-transparent from-[#bfa065]/85 via-[#d6be8c]/45 to-transparent dark:from-[#f0e2c8]/42 dark:via-[#d9c39b]/20 dark:to-transparent"
            style={{ fontFamily: "'DM Sans', sans-serif" }}
          >
            {BRAND_WATERMARK_TEXT}
          </span>
        </div>
      </div>
    </section>
  )
}
