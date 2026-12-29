import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { CheckCircle2, Clock, Globe, ShieldCheck, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../../contexts/LanguageContext'
import type { UiLanguage } from '../../i18n/translations'

interface ComparisonMetric {
  id: string
  tabLabel: string
  legacyTitle: string
  legacyPoints: readonly string[]
  legacyScore: number
  legacyStat: string
  ggTitle: string
  ggPoints: readonly string[]
  ggScore: number
  ggStat: string
}

interface LocalizedComparisonCopy {
  eyebrow: string
  heading: string
  subheading: string
  legacyBadge: string
  ggBadge: string
  metrics: readonly ComparisonMetric[]
}

const COMPARISON_COPY: Record<UiLanguage, LocalizedComparisonCopy> = {
  en: {
    eyebrow: 'PLATFORM COMPARISON',
    heading: 'Why GrievanceGuard outperforms manual portals.',
    subheading:
      'Compare traditional paper and form-based complaint portals against GrievanceGuard’s multilingual AI, deterministic policy, and citizen-verified redressal architecture.',
    legacyBadge: 'Traditional Portals',
    ggBadge: 'GrievanceGuard',
    metrics: [
      {
        id: 'intake',
        tabLabel: 'Intake & Language',
        legacyTitle: 'Rigid English-only forms',
        legacyPoints: [
          'Citizens must know exact department names',
          'No voice input in Marathi or Hindi',
          'Missing structure delays initial triage',
        ],
        legacyScore: 28,
        legacyStat: '1 Language · Manual',
        ggTitle: 'Multilingual Text & Voice Companion',
        ggPoints: [
          'Natural Marathi, Hindi & English intake',
          'Voice transcription with citizen review',
          'AI structures category, location & priority',
        ],
        ggScore: 96,
        ggStat: '3 Languages · AI + Voice',
      },
      {
        id: 'routing',
        tabLabel: 'Policy & Routing',
        legacyTitle: 'Manual forwarding & misrouting',
        legacyPoints: [
          'Complaints bounce between departments',
          'No historical precedent lookup',
          'Sensitive cases lack automatic guardrails',
        ],
        legacyScore: 34,
        legacyStat: 'Ad-hoc Routing',
        ggTitle: 'Deterministic Policy + 800-Case RAG',
        ggPoints: [
          'Authoritative 30-category master routing',
          'Historical precedent retrieval via RAG',
          'Sensitive cases locked for human review',
        ],
        ggScore: 98,
        ggStat: 'Policy-Controlled',
      },
      {
        id: 'sla',
        tabLabel: 'SLA & Accountability',
        legacyTitle: 'Reactive breach discovery',
        legacyPoints: [
          'Deadlines checked only after complaints pile up',
          'No predictive breach alerts',
          'Fragmented audit trails',
        ],
        legacyScore: 30,
        legacyStat: 'Reactive Tracking',
        ggTitle: 'Predictive SLA & Glass-Box Audit',
        ggPoints: [
          'Real-time ON_TRACK, AT_RISK & BREACHED',
          'Early warning escalation before breach',
          'Immutable human & AI_SYSTEM audit log',
        ],
        ggScore: 95,
        ggStat: 'Proactive SLA',
      },
      {
        id: 'closure',
        tabLabel: 'Verified Closure',
        legacyTitle: 'Unilateral officer closure',
        legacyPoints: [
          'Tickets closed without citizen sign-off',
          'No structured dispute reopening flow',
          'Repeat complaints filed from scratch',
        ],
        legacyScore: 22,
        legacyStat: 'One-sided Closure',
        ggTitle: 'Citizen-Confirmed Resolution',
        ggPoints: [
          'Pending Citizen Confirmation before closure',
          'One-click Dispute auto-reopens case',
          'Direct staff notifications & remarks',
        ],
        ggScore: 99,
        ggStat: 'Citizen-Verified',
      },
    ],
  },
  hi: {
    eyebrow: 'प्लेटफ़ॉर्म तुलना',
    heading: 'GrievanceGuard पारंपरिक पोर्टल से बेहतर क्यों है।',
    subheading:
      'पारंपरिक फॉर्म-आधारित शिकायत पोर्टल की तुलना GrievanceGuard के बहुभाषी AI, निर्धारित नीति और नागरिक-सत्यापित समाधान से करें।',
    legacyBadge: 'पारंपरिक पोर्टल',
    ggBadge: 'GrievanceGuard',
    metrics: [
      {
        id: 'intake',
        tabLabel: 'इनटेक और भाषा',
        legacyTitle: 'कठिन अंग्रेज़ी-मात्र फ़ॉर्म',
        legacyPoints: [
          'नागरिकों को सही विभाग स्वयं चुनना पड़ता है',
          'मराठी या हिंदी में वॉइस सुविधा नहीं',
          'अव्यवस्थित विवरण से शुरुआती देरी',
        ],
        legacyScore: 28,
        legacyStat: '1 भाषा · मैनुअल',
        ggTitle: 'बहुभाषी टेक्स्ट और वॉइस कंपैनियन',
        ggPoints: [
          'मराठी, हिंदी और अंग्रेज़ी में सहज शिकायत',
          'नागरिक समीक्षा के साथ वॉइस ट्रांसक्रिप्शन',
          'AI श्रेणी, स्थान और प्राथमिकता तय करता है',
        ],
        ggScore: 96,
        ggStat: '3 भाषाएँ · AI + वॉइस',
      },
      {
        id: 'routing',
        tabLabel: 'नीति और राउटिंग',
        legacyTitle: 'मैनुअल फ़ॉरवर्डिंग और भटकाव',
        legacyPoints: [
          'शिकायतें विभागों के बीच घूमती रहती हैं',
          'पुराने मामलों का संदर्भ उपलब्ध नहीं',
          'संवेदनशील मामलों पर स्वचालित सुरक्षा नहीं',
        ],
        legacyScore: 34,
        legacyStat: 'अनिश्चित राउटिंग',
        ggTitle: 'निर्धारित नीति + 800-केस RAG',
        ggPoints: [
          'अधिकृत 30-श्रेणी मास्टर से राउटिंग',
          'RAG से मिलते-जुलते पुराने मामलों की खोज',
          'संवेदनशील मामले मानव समीक्षा के लिए सुरक्षित',
        ],
        ggScore: 98,
        ggStat: 'नीति-नियंत्रित',
      },
      {
        id: 'sla',
        tabLabel: 'SLA और जवाबदेही',
        legacyTitle: 'देरी के बाद की निगरानी',
        legacyPoints: [
          'समयसीमा चूकने के बाद ही पता चलता है',
          'अग्रिम जोखिम चेतावनी उपलब्ध नहीं',
          'अधूरा ऑडिट इतिहास',
        ],
        legacyScore: 30,
        legacyStat: 'प्रतिक्रियात्मक ट्रैकिंग',
        ggTitle: 'पूर्वानुमानित SLA और ग्लास-बॉक्स ऑडिट',
        ggPoints: [
          'रियल-टाइम ON_TRACK, AT_RISK और BREACHED',
          'समयसीमा चूकने से पहले एस्केलेशन अलर्ट',
          'मानव और AI_SYSTEM का अपरिवर्तनीय ऑडिट लॉग',
        ],
        ggScore: 95,
        ggStat: 'सक्रिय SLA',
      },
      {
        id: 'closure',
        tabLabel: 'सत्यापित समाधान',
        legacyTitle: 'एकतरफ़ा शिकायत बंद करना',
        legacyPoints: [
          'नागरिक की सहमति के बिना मामला बंद',
          'विवाद या पुनः खोलने की स्पष्ट प्रक्रिया नहीं',
          'असंतुष्ट नागरिक को नई शिकायत करनी पड़ती है',
        ],
        legacyScore: 22,
        legacyStat: 'एकतरफ़ा समापन',
        ggTitle: 'नागरिक-पुष्ट समाधान',
        ggPoints: [
          'अंतिम बंद होने से पहले नागरिक पुष्टि अनिवार्य',
          'विवाद दर्ज करने पर मामला स्वतः पुनः खुलता है',
          'संबंधित स्टाफ को तुरंत सूचना',
        ],
        ggScore: 99,
        ggStat: 'नागरिक-सत्यापित',
      },
    ],
  },
  mr: {
    eyebrow: 'प्लॅटफॉर्म तुलना',
    heading: 'GrievanceGuard पारंपारिक पोर्टलपेक्षा वेगळे का आहे.',
    subheading:
      'पारंपारिक तक्रार पोर्टलची तुलना GrievanceGuard च्या बहुभाषिक AI, निश्चित धोरण आणि नागरिक-पडताळलेल्या निवारणाशी करा.',
    legacyBadge: 'पारंपारिक पोर्टल',
    ggBadge: 'GrievanceGuard',
    metrics: [
      {
        id: 'intake',
        tabLabel: 'नोंदणी व भाषा',
        legacyTitle: 'केवळ इंग्रजीतील क्लिष्ट फॉर्म',
        legacyPoints: [
          'नागरिकांना नेमका विभाग माहित असावा लागतो',
          'मराठी किंवा हिंदी व्हॉइस सुविधा नाही',
          'अस्पष्ट माहितीमुळे प्राथमिक विलंब',
        ],
        legacyScore: 28,
        legacyStat: '1 भाषा · मॅन्युअल',
        ggTitle: 'बहुभाषिक मजकूर व व्हॉइस कंपॅनियन',
        ggPoints: [
          'मराठी, हिंदी आणि इंग्रजीमध्ये नैसर्गिक तक्रार',
          'नागरिक तपासणीसह व्हॉइस लिप्यंतरण',
          'AI श्रेणी, ठिकाण व प्राधान्य सुचवते',
        ],
        ggScore: 96,
        ggStat: '3 भाषा · AI + व्हॉइस',
      },
      {
        id: 'routing',
        tabLabel: 'धोरण व राउटिंग',
        legacyTitle: 'मॅन्युअल फॉरवर्डिंग व गोंधळ',
        legacyPoints: [
          'तक्रारी विभागांमध्ये अडकून राहतात',
          'जुन्या प्रकरणांचा संदर्भ मिळत नाही',
          'संवेदनशील प्रकरणांवर संरक्षक नियम नाहीत',
        ],
        legacyScore: 34,
        legacyStat: 'अनिश्चित राउटिंग',
        ggTitle: 'निश्चित धोरण + 800-प्रकरण RAG',
        ggPoints: [
          'अधिकृत 30-श्रेणी सूचीनुसार विभाग नेमणूक',
          'RAG द्वारे समान जुनी प्रकरणे शोधणे',
          'संवेदनशील तक्रारी मानवी पडताळणीसाठी लॉक',
        ],
        ggScore: 98,
        ggStat: 'धोरण-नियंत्रित',
      },
      {
        id: 'sla',
        tabLabel: 'SLA व उत्तरदायित्व',
        legacyTitle: 'उशीर झाल्यानंतरची नोंद',
        legacyPoints: [
          'मुदत संपल्यानंतरच विलंब लक्षात येतो',
          'धोक्याची आगाऊ सूचना नसते',
          'अपुरी ऑडिट नोंद',
        ],
        legacyScore: 30,
        legacyStat: 'प्रतिक्रियात्मक ट्रॅकिंग',
        ggTitle: 'पूर्वसूचक SLA व पारदर्शक ऑडिट',
        ggPoints: [
          'थेट ON_TRACK, AT_RISK व BREACHED स्थिती',
          'मुदतभंगापूर्वीच एस्केलेशन सूचना',
          'मानवी व AI_SYSTEM कृतींची अबाधित नोंद',
        ],
        ggScore: 95,
        ggStat: 'सक्रिय SLA',
      },
      {
        id: 'closure',
        tabLabel: 'पडताळलेले निवारण',
        legacyTitle: 'एकतर्फी प्रकरण बंद करणे',
        legacyPoints: [
          'नागरिकाच्या संमतीशिवाय तक्रार बंद',
          'आक्षेप नोंदवून पुन्हा उघडण्याची सोय नाही',
          'नागरिकाला नव्याने तक्रार द्यावी लागते',
        ],
        legacyScore: 22,
        legacyStat: 'एकतर्फी समाप्ती',
        ggTitle: 'नागरिक-पडताळलेले निराकरण',
        ggPoints: [
          'बंद करण्यापूर्वी नागरिकाची पुष्टी आवश्यक',
          'आक्षेप नोंदवताच प्रकरण आपोआप पुन्हा उघडते',
          'संबंधित अधिकाऱ्यांना त्वरित सूचना',
        ],
        ggScore: 99,
        ggStat: 'नागरिक-पडताळलेले',
      },
    ],
  },
}

/**
 * Vision-by-Dandy / Apple-inspired interactive Glassmorphism Product Comparison showcase.
 * Compares traditional manual portals vs. GrievanceGuard across 4 interactive pillars.
 */
export function CivicComparisonShowcase() {
  const { language } = useLanguage()
  const copy = COMPARISON_COPY[language] ?? COMPARISON_COPY.en
  const [activeTabId, setActiveTabId] = useState<string>(copy.metrics[0].id)
  const [inView, setInView] = useState(false)
  const sectionRef = useRef<HTMLElement | null>(null)

  const activeMetric =
    copy.metrics.find((m) => m.id === activeTabId) ?? copy.metrics[0]

  useEffect(() => {
    if (typeof window === 'undefined' || !sectionRef.current) return
    if (
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setInView(true)
      return
    }

    gsap.registerPlugin(ScrollTrigger)
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: sectionRef.current,
        start: 'top 78%',
        once: true,
        onEnter: () => setInView(true),
      })
    }, sectionRef)

    return () => ctx.revert()
  }, [])

  return (
    <section
      ref={sectionRef}
      data-testid="civic-comparison-showcase"
      aria-labelledby="comparison-heading"
      className="relative py-20 sm:py-24 lg:py-28 overflow-hidden"
      style={{ backgroundColor: 'var(--color-canvas)' }}
    >
      <div className="landing-container relative z-10">
        <div className="mx-auto max-w-[780px] text-center">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.08em]"
            style={{
              backgroundColor: 'var(--color-primary-soft)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-primary)',
            }}
          >
            <Globe size={12} aria-hidden="true" />
            <span>{copy.eyebrow}</span>
          </span>
          <h2
            id="comparison-heading"
            className="mt-4 text-[28px] leading-[1.12] font-bold tracking-[-0.03em] sm:text-[40px] lg:text-[46px]"
            style={{ color: 'var(--color-ink)' }}
          >
            {copy.heading}
          </h2>
          <p className="mt-3 text-[15px] leading-[1.6] sm:text-[17px]" style={{ color: 'var(--color-muted)' }}>
            {copy.subheading}
          </p>
        </div>

        {/* Interactive Pill Selector */}
        <div
          role="tablist"
          aria-label={copy.eyebrow}
          className="mt-9 flex flex-wrap items-center justify-center gap-2"
        >
          {copy.metrics.map((m) => {
            const selected = m.id === activeMetric.id
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTabId(m.id)}
                className="rounded-full px-4 py-2 text-[13px] font-semibold transition-all duration-200 cursor-pointer"
                style={
                  selected
                    ? {
                        backgroundColor: 'var(--color-primary)',
                        border: '1px solid var(--color-primary)',
                        color: 'white',
                      }
                    : {
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-hairline)',
                        color: 'var(--color-body)',
                      }
                }
              >
                {m.tabLabel}
              </button>
            )
          })}
        </div>

        {/* Side-by-Side Glassmorphism Comparison Cards */}
        <div className="mx-auto mt-10 grid max-w-[1060px] gap-6 md:grid-cols-2">
          {/* Traditional Portals */}
          <div
            className="flex flex-col justify-between rounded-2xl p-6 sm:p-8"
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <Clock size={13} aria-hidden="true" />
                  {copy.legacyBadge}
                </span>
                <span
                  className="rounded-full px-2.5 py-0.5 font-mono text-[11px]"
                  style={{
                    backgroundColor: 'var(--color-primary-soft)',
                    color: '#92400e',
                  }}
                >
                  {activeMetric.legacyStat}
                </span>
              </div>

              <h3 className="mt-4 text-[22px] font-bold tracking-[-0.02em] text-[var(--color-ink)]">
                {activeMetric.legacyTitle}
              </h3>

              <ul className="mt-5 space-y-3 list-none p-0 m-0">
                {activeMetric.legacyPoints.map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5 text-[14px]" style={{ color: 'var(--color-muted)' }}>
                    <XCircle size={16} className="mt-0.5 shrink-0 text-[#ae5418]" aria-hidden="true" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-7 pt-5" style={{ borderTop: '1px solid var(--color-hairline)' }}>
              <div className="flex items-center justify-between text-[12px] font-mono" style={{ color: 'var(--color-muted)' }}>
                <span>Capability Coverage</span>
                <span>{activeMetric.legacyScore}%</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-soft)]">
                <div
                  className="h-full rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: inView ? `${activeMetric.legacyScore}%` : '0%',
                    backgroundColor: '#ae5418',
                  }}
                />
              </div>
            </div>
          </div>

          {/* GrievanceGuard */}
          <div
            className="flex flex-col justify-between rounded-2xl p-6 sm:p-8"
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em]"
                  style={{ color: 'var(--color-primary)' }}
                >
                  <ShieldCheck size={14} aria-hidden="true" />
                  {copy.ggBadge}
                </span>
                <span
                  className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold"
                  style={{
                    backgroundColor: 'var(--color-primary-soft)',
                    color: 'var(--color-primary)',
                  }}
                >
                  {activeMetric.ggStat}
                </span>
              </div>

              <h3 className="mt-4 text-[22px] font-bold tracking-[-0.02em] text-[var(--color-ink)]">
                {activeMetric.ggTitle}
              </h3>

              <ul className="mt-5 space-y-3 list-none p-0 m-0">
                {activeMetric.ggPoints.map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5 text-[14px] text-[var(--color-body)]">
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--civic-trust)]" aria-hidden="true" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-7 pt-5" style={{ borderTop: '1px solid var(--color-hairline)' }}>
              <div className="flex items-center justify-between text-[12px] font-mono text-[var(--color-primary)]">
                <span>Capability Coverage</span>
                <span>{activeMetric.ggScore}%</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-soft)]">
                <div
                  className="h-full rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: inView ? `${activeMetric.ggScore}%` : '0%',
                    background: 'var(--color-primary)',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
