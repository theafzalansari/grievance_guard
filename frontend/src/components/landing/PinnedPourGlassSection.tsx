import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { CheckCircle2, Cpu, Mic, Scale } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../../contexts/LanguageContext'
import type { UiLanguage } from '../../i18n/translations'

interface PourStage {
  threshold: number
  step: string
  title: string
  desc: string
  icon: typeof Mic
}

interface LocalizedPourCopy {
  eyebrow: string
  heading: string
  subheading: string
  vesselLabel: string
  stages: readonly PourStage[]
}

const POUR_COPY: Record<UiLanguage, LocalizedPourCopy> = {
  en: {
    eyebrow: 'SCROLL-PINNED ACCOUNTABILITY PIPELINE',
    heading: 'Every complaint fills a transparent ledger.',
    subheading:
      'Scroll to watch a grievance move from multilingual intake through deterministic policy rules, SLA monitoring, and citizen-confirmed closure.',
    vesselLabel: 'Redressal Progress',
    stages: [
      {
        threshold: 0,
        step: '01',
        title: 'Multilingual Text & Voice Intake',
        desc: 'Citizens describe issues naturally in Marathi, Hindi, or English with optional photo evidence.',
        icon: Mic,
      },
      {
        threshold: 25,
        step: '02',
        title: 'Deterministic Policy & Historical RAG',
        desc: 'Authoritative category rules and 800-case precedents route cases while protecting sensitive complaints.',
        icon: Scale,
      },
      {
        threshold: 55,
        step: '03',
        title: 'SLA Countdown & Department Action',
        desc: 'Real-time ON_TRACK, AT_RISK, and BREACHED monitoring keeps departments accountable.',
        icon: Cpu,
      },
      {
        threshold: 80,
        step: '04',
        title: 'Citizen-Verified Closure',
        desc: 'Officers propose resolution with remarks; citizens confirm closure or dispute to auto-reopen.',
        icon: CheckCircle2,
      },
    ],
  },
  hi: {
    eyebrow: 'स्क्रॉल-पिन्ड जवाबदेही प्रक्रिया',
    heading: 'हर शिकायत एक पारदर्शी प्रक्रिया से गुजरती है।',
    subheading:
      'स्क्रॉल करें और देखें कि कैसे एक शिकायत बहुभाषी इनटेक से नीति जांच, SLA निगरानी और नागरिक-पुष्ट समाधान तक पहुंचती है।',
    vesselLabel: 'निराकरण प्रगति',
    stages: [
      {
        threshold: 0,
        step: '01',
        title: 'बहुभाषी टेक्स्ट और वॉइस इनटेक',
        desc: 'नागरिक मराठी, हिंदी या अंग्रेज़ी में वैकल्पिक फोटो साक्ष्य के साथ समस्या दर्ज करते हैं।',
        icon: Mic,
      },
      {
        threshold: 25,
        step: '02',
        title: 'निर्धारित नीति और ऐतिहासिक RAG',
        desc: 'अधिकृत श्रेणी नियम और 800 पुराने मामले संवेदनशील शिकायतों की सुरक्षा करते हुए राउटिंग करते हैं।',
        icon: Scale,
      },
      {
        threshold: 55,
        step: '03',
        title: 'SLA काउंटडाउन और विभाग कार्रवाई',
        desc: 'ON_TRACK, AT_RISK और BREACHED निगरानी विभागों को समयबद्ध और जवाबदेह रखती है।',
        icon: Cpu,
      },
      {
        threshold: 80,
        step: '04',
        title: 'नागरिक-सत्यापित समाधान',
        desc: 'अधिकारी टिप्पणियों सहित समाधान प्रस्तावित करते हैं; नागरिक पुष्टि या विवाद दर्ज कर सकते हैं।',
        icon: CheckCircle2,
      },
    ],
  },
  mr: {
    eyebrow: 'स्क्रोल-पिन्ड उत्तरदायित्व प्रक्रिया',
    heading: 'प्रत्येक तक्रार पारदर्शक प्रक्रियेतून पूर्ण होते.',
    subheading:
      'स्क्रोल करून पहा: बहुभाषिक तक्रार नोंदणीपासून धोरण तपासणी, SLA देखरेख आणि नागरिक-पुष्ट निराकरणापर्यंतचा प्रवास.',
    vesselLabel: 'निराकरण प्रगती',
    stages: [
      {
        threshold: 0,
        step: '01',
        title: 'बहुभाषिक मजकूर व व्हॉइस नोंदणी',
        desc: 'नागरिक मराठी, हिंदी किंवा इंग्रजीमध्ये ऐच्छिक फोटो पुराव्यांसह तक्रार मांडतात.',
        icon: Mic,
      },
      {
        threshold: 25,
        step: '02',
        title: 'निश्चित धोरण व ऐतिहासिक RAG',
        desc: 'अधिकृत श्रेणी नियम आणि 800 जुनी प्रकरणे संवेदनशील तक्रारींचे संरक्षण करत विभाग ठरवतात.',
        icon: Scale,
      },
      {
        threshold: 55,
        step: '03',
        title: 'SLA मोजणी व विभाग कार्यवाही',
        desc: 'ON_TRACK, AT_RISK आणि BREACHED देखरेख विभागांना वेळेत कार्यवाहीसाठी उत्तरदायी ठेवते.',
        icon: Cpu,
      },
      {
        threshold: 80,
        step: '04',
        title: 'नागरिक-पडताळलेले निराकरण',
        desc: 'अधिकारी शेऱ्यांसह निराकरण सादर करतात; नागरिक पुष्टी किंवा आक्षेप नोंदवू शकतात.',
        icon: CheckCircle2,
      },
    ],
  },
}

/**
 * GSAP ScrollTrigger pinned ("screen-stuck") section with a frosted pour-glass liquid fill effect.
 */
export function PinnedPourGlassSection() {
  const { language } = useLanguage()
  const copy = POUR_COPY[language] ?? POUR_COPY.en
  const sectionRef = useRef<HTMLElement | null>(null)
  const [fillPct, setFillPct] = useState(25)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function' || !sectionRef.current) {
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setFillPct(100)
      return
    }

    gsap.registerPlugin(ScrollTrigger)
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: sectionRef.current,
        start: 'top top',
        end: '+=110%',
        pin: true,
        scrub: 0.35,
        onUpdate: (self) => {
          setFillPct(Math.max(8, Math.min(100, Math.round(self.progress * 100))))
        },
      })
    }, sectionRef)

    return () => ctx.revert()
  }, [])

  return (
    <section
      ref={sectionRef}
      data-testid="pinned-pour-glass-section"
      aria-labelledby="pour-glass-heading"
      className="relative flex min-h-screen items-center py-20 overflow-hidden"
      style={{ backgroundColor: 'var(--color-canvas)' }}
    >
      <div className="landing-container relative z-10">
        <div className="mx-auto grid max-w-[1140px] items-center gap-10 lg:grid-cols-12 lg:gap-14">
          {/* Left: Frosted Pour-Glass Vessel */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div
              className="relative flex h-[340px] w-[240px] sm:h-[380px] sm:w-[270px] flex-col justify-end overflow-hidden rounded-[32px] p-5 backdrop-blur-xl"
              style={{
                backgroundColor: 'rgba(18, 61, 43, 0.22)',
                border: '1.5px solid rgba(53, 168, 91, 0.42)',
                boxShadow:
                  'inset 0 1px 0 rgba(255,255,255,0.22), 0 24px 60px -16px rgba(0,0,0,0.65)',
              }}
            >
              {/* Pouring stream from top */}
              <div
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-[5px] rounded-b-full transition-opacity duration-200"
                style={{
                  height: `${Math.max(24, 100 - fillPct)}%`,
                  background: 'linear-gradient(180deg, rgba(242,140,40,0.85), rgba(53,168,91,0.75))',
                  opacity: fillPct < 98 ? 0.85 : 0,
                }}
              />

              {/* Liquid Glass Fill */}
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 transition-transform duration-150 ease-out"
                style={{
                  height: '100%',
                  transform: `scaleY(${fillPct / 100})`,
                  transformOrigin: 'bottom',
                  background:
                    'linear-gradient(180deg, rgba(242, 140, 40, 0.35) 0%, rgba(53, 168, 91, 0.68) 45%, rgba(18, 61, 43, 0.94) 100%)',
                }}
              />

              {/* Glass Overlay Content */}
              <div className="relative z-10 flex flex-col items-center text-center">
                <span
                  className="font-mono text-[42px] font-bold leading-none tracking-[-0.04em] text-white"
                  data-testid="pour-glass-pct"
                >
                  {fillPct}%
                </span>
                <span className="mt-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-white/85">
                  {copy.vesselLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Synchronized 4 Stages */}
          <div className="lg:col-span-7">
            <span
              className="inline-block font-mono text-[11px] font-semibold uppercase tracking-[0.08em]"
              style={{ color: 'var(--color-orange)' }}
            >
              {copy.eyebrow}
            </span>
            <h2
              id="pour-glass-heading"
              className="mt-2 text-[28px] leading-[1.12] font-bold tracking-[-0.03em] sm:text-[38px]"
              style={{ color: 'var(--color-ink)' }}
            >
              {copy.heading}
            </h2>
            <p className="mt-3 text-[15px] leading-[1.6]" style={{ color: 'var(--color-muted)' }}>
              {copy.subheading}
            </p>

            <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {copy.stages.map((stage) => {
                const active = fillPct >= stage.threshold
                const Icon = stage.icon
                return (
                  <div
                    key={stage.step}
                    className="rounded-2xl p-4 transition-all duration-300"
                    style={{
                      backgroundColor: active ? 'rgba(18, 61, 43, 0.42)' : 'rgba(255, 255, 255, 0.03)',
                      border: active
                        ? '1px solid rgba(53, 168, 91, 0.55)'
                        : '1px solid rgba(255, 255, 255, 0.09)',
                      opacity: active ? 1 : 0.58,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full"
                        style={{
                          backgroundColor: active ? '#35A85B' : 'rgba(255,255,255,0.08)',
                          color: active ? '#080D0A' : '#9BB0A3',
                        }}
                      >
                        <Icon size={15} aria-hidden="true" />
                      </span>
                      <span className="font-mono text-[11px] font-semibold" style={{ color: active ? '#F28C28' : '#6D8477' }}>
                        {stage.step}
                      </span>
                    </div>
                    <h3 className="m-0 mt-3 text-[14.5px] font-semibold text-white">
                      {stage.title}
                    </h3>
                    <p className="m-0 mt-1.5 text-[12.5px] leading-[1.5]" style={{ color: '#9BB0A3' }}>
                      {stage.desc}
                    </p>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
