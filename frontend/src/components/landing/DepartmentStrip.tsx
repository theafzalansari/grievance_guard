import { useLanguage } from '../../contexts/LanguageContext'

const METRICS = [
  { valueKey: 'landing.ml.metric1Value', labelKey: 'landing.ml.metric1Label' },
  { valueKey: 'landing.ml.metric2Value', labelKey: 'landing.ml.metric2Label' },
  { valueKey: 'landing.ml.metric3Value', labelKey: 'landing.ml.metric3Label' },
  {
    valueKey: 'landing.ml.metric4Value',
    labelKey: 'landing.ml.metric4Label',
    subKey: 'landing.ml.metric4Sub',
  },
] as const

const DEPARTMENTS = [
  'Water Supply',
  'Public Works',
  'Sanitation',
  'Streetlights',
  'Public Health',
  'Drainage & Sewage',
  'Roads & Footpaths',
  'Traffic & Transport',
  'Solid Waste',
  'Electricity',
  'Parks & Gardens',
  'Property Tax',
  'Education',
  'Town Planning',
  'Environment',
  'Fire Safety',
  'Licensing',
  'Revenue',
  'Social Welfare',
  'Grievance Cell',
] as const

export function DepartmentStrip() {
  const { t } = useLanguage()

  return (
    <section
      id="departments"
      aria-labelledby="departments-heading"
      className="py-16 sm:py-20 lg:py-24 overflow-hidden"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderTop: '1px solid var(--color-landing-border)',
        borderBottom: '1px solid var(--color-landing-border)',
        scrollMarginTop: '72px',
      }}
    >
      <div className="landing-container">
        <div className="mx-auto max-w-[680px] text-center">
          <h2
            id="departments-heading"
            className="text-[22px] leading-[1.28] font-semibold tracking-[-0.02em] sm:text-[28px] lg:text-[32px]"
            style={{ color: 'var(--color-ink)' }}
          >
            {t('landing.ml.stripHeading')}{' '}
            <span style={{ color: 'var(--color-muted)', fontWeight: 500 }}>
              {t('landing.ml.stripSubheading')}
            </span>
          </h2>
        </div>

        {/* 4 Key Civic Metrics Grid */}
        <div
          className="mt-10 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 rounded-2xl overflow-hidden"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-landing-border)',
          }}
        >
          {METRICS.map((metric, idx) => (
            <div
              key={metric.labelKey}
              className={`flex flex-col items-center justify-center px-4 py-7 text-center sm:px-6 sm:py-8 ${
                idx % 2 === 0 ? 'border-r' : ''
              } ${idx < 2 ? 'border-b lg:border-b-0' : ''} ${
                idx < 3 ? 'lg:border-r' : 'lg:border-r-0'
              }`}
              style={{ borderColor: 'var(--color-landing-border)' }}
            >
              <span
                className="landing-display text-[32px] font-semibold leading-none tracking-[-0.03em] sm:text-[40px]"
                style={{ color: 'var(--color-ink)' }}
              >
                {t(metric.valueKey)}
              </span>
              <span
                className="mt-2 text-[14px] font-medium"
                style={{ color: 'var(--color-body)' }}
              >
                {t(metric.labelKey)}
              </span>
              {'subKey' in metric && metric.subKey && (
                <span
                  className="mt-1 text-[12px]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {t(metric.subKey)}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Subtle Horizontal Department Marquee */}
      <div className="relative mt-10 sm:mt-12 landing-marquee-wrap">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 sm:w-28"
          style={{
            background: 'linear-gradient(90deg, var(--color-surface) 0%, transparent 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 sm:w-28"
          style={{
            background: 'linear-gradient(270deg, var(--color-surface) 0%, transparent 100%)',
          }}
        />

        <div className="landing-marquee-track" aria-label="Civic departments covered">
          {[...DEPARTMENTS, ...DEPARTMENTS].map((dept, index) => (
            <span
              key={`${dept}-${index}`}
              className="mx-2 inline-flex shrink-0 items-center rounded-lg px-4 py-2 text-[13px] font-medium whitespace-nowrap"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-muted)',
              }}
            >
              {dept}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
