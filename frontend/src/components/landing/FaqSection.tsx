import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../contexts/LanguageContext'

const FAQ_GROUPS = [
  {
    titleKey: 'landing.ml.faqCat1',
    items: [
      { id: 'languages', qKey: 'landing.ml.faqQ1', aKey: 'landing.ml.faqA1' },
      { id: 'photos', qKey: 'landing.ml.faqQ2', aKey: 'landing.ml.faqA2' },
    ],
  },
  {
    titleKey: 'landing.ml.faqCat2',
    items: [
      { id: 'tracking', qKey: 'landing.ml.faqQ3', aKey: 'landing.ml.faqA3' },
      { id: 'sla', qKey: 'landing.ml.faqQ4', aKey: 'landing.ml.faqA4' },
      { id: 'dispute', qKey: 'landing.ml.faqQ5', aKey: 'landing.ml.faqA5' },
      { id: 'ai-closure', qKey: 'landing.ml.faqQ6', aKey: 'landing.ml.faqA6' },
    ],
  },
] as const

export function FaqSection() {
  const { t } = useLanguage()
  const [openId, setOpenId] = useState<string>('languages')

  const toggle = (id: string) => {
    setOpenId((prev) => (prev === id ? '' : id))
  }

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="py-20 sm:py-24 lg:py-28"
      style={{ scrollMarginTop: '72px' }}
    >
      <div className="landing-container">
        <div className="mx-auto grid max-w-[1060px] gap-12 lg:grid-cols-12 lg:gap-16">
          {/* Left column: editorial heading */}
          <div className="lg:col-span-5">
            <h2
              id="faq-heading"
              className="text-[28px] leading-[1.15] font-semibold tracking-[-0.025em] sm:text-[38px] lg:text-[42px]"
              style={{ color: 'var(--color-ink)' }}
            >
              {t('landing.ml.faqHeading')}
            </h2>
            <p
              className="m-0 mt-4 text-[16px] leading-[1.6] max-w-[380px]"
              style={{ color: 'var(--color-muted)' }}
            >
              {t('landing.ml.faqSubheading')}
            </p>
            <p
              className="m-0 mt-5 text-[14px]"
              style={{ color: 'var(--color-muted)' }}
            >
              {t('landing.ml.faqCtaPrefix')}{' '}
              <Link
                to="/track-grievance"
                className="font-medium underline underline-offset-4 hover:no-underline"
                style={{ color: 'var(--color-primary)' }}
              >
                {t('landing.ml.faqCtaLink')}
              </Link>
              .
            </p>
          </div>

          {/* Right column: grouped hairline accordion */}
          <div className="lg:col-span-7 flex flex-col gap-8">
            {FAQ_GROUPS.map((group) => (
              <div key={group.titleKey} className="rounded-2xl border border-[var(--color-hairline)] bg-[var(--color-surface)] px-5 pt-5">
                <h3
                  className="text-[13px] font-medium pb-3"
                  style={{
                    color: 'var(--color-muted)',
                    borderBottom: '1px solid var(--color-landing-border)',
                  }}
                >
                  {t(group.titleKey)}
                </h3>

                <div>
                  {group.items.map((item) => {
                    const isOpen = openId === item.id
                    const panelId = `faq-panel-${item.id}`
                    const buttonId = `faq-btn-${item.id}`

                    return (
                      <div
                        key={item.id}
                        style={{ borderBottom: '1px solid var(--color-landing-border)' }}
                      >
                        <button
                          id={buttonId}
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => toggle(item.id)}
                          className="flex min-h-[56px] w-full items-center justify-between gap-4 py-4 text-left cursor-pointer bg-transparent border-0 transition-opacity hover:opacity-80"
                          style={{ color: 'var(--color-ink)' }}
                        >
                          <span className="text-[15px] font-medium leading-[1.45] sm:text-[16px]">
                            {t(item.qKey)}
                          </span>
                          <ChevronDown
                            size={18}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className={`shrink-0 transition-transform duration-200 ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                            style={{ color: 'var(--color-muted)' }}
                          />
                        </button>

                        <div
                          id={panelId}
                          role="region"
                          aria-labelledby={buttonId}
                          data-open={isOpen ? 'true' : 'false'}
                          className="landing-accordion-panel"
                        >
                          <div className="landing-accordion-inner">
                            <p
                              className="m-0 pb-5 pr-8 text-[14px] leading-[1.65] sm:text-[15px]"
                              style={{ color: 'var(--color-muted)' }}
                            >
                              {t(item.aKey)}
                            </p>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
