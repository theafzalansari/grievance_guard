import { useLanguage } from '../contexts/LanguageContext'
import type { GlassBoxCaseCard } from '../services/explainabilityService'

type Events = GlassBoxCaseCard['observability']['audit_timeline']
const labels = {
  en: ['AI Decision Timeline', 'Recorded events · oldest first', 'No audit events recorded', 'Model', 'Confidence', 'Policy rule', 'Time unavailable', 'Review required'],
  hi: ['AI निर्णय क्रम', 'दर्ज घटनाएँ · पुरानी पहले', 'कोई घटना दर्ज नहीं है', 'मॉडल', 'विश्वास स्तर', 'नीति नियम', 'समय उपलब्ध नहीं', 'समीक्षा आवश्यक'],
  mr: ['AI निर्णय क्रम', 'नोंदवलेल्या घटना · जुन्या आधी', 'घटनांची नोंद नाही', 'मॉडेल', 'विश्वास पातळी', 'धोरण नियम', 'वेळ उपलब्ध नाही', 'पुनरावलोकन आवश्यक'],
}

export function DecisionTimeline({ events = [], restricted, review }: {
  events?: Events
  restricted: boolean
  review: boolean
}) {
  const { language } = useLanguage()
  const [title, caption, empty, model, confidence, rule, unknown, reviewLabel] =
    labels[language as keyof typeof labels] ?? labels.en
  const rows = events.map(event => ({ event, time: Date.parse(event.timestamp) }))
    .sort((a, b) => (Number.isFinite(a.time) ? a.time : Infinity) - (Number.isFinite(b.time) ? b.time : Infinity))
  const formatter = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'long', timeZone: 'Asia/Kolkata' })
  return (
    <section aria-label={title} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="type-heading-sm m-0">{title} ({rows.length})</h4>
        {review && <strong className="type-body-xs" style={{ color: 'var(--color-primary)' }}>{reviewLabel}</strong>}
      </div>
      <p className="type-body-xs mt-1" style={{ color: 'var(--color-muted)' }}>{rows.length ? caption : empty}</p>
      {rows.length > 0 && (
        <ol className="list-none pl-3 max-h-80 overflow-auto">
          {rows.map(({ event: e, time }) => (
            <li key={e.event_id} className="relative pl-4 py-2" style={{ borderLeft: '2px solid var(--color-hairline)', overflowWrap: 'anywhere' }}>
              <span aria-hidden="true" className="absolute top-4 -left-1.5 size-2.5 rounded-full"
                style={{ background: e.actor_type === 'AI_SYSTEM' ? 'var(--color-primary)' : 'var(--color-muted)' }} />
              <details>
                <summary className="cursor-pointer type-body-xs">
                  <strong>{e.event_type.replaceAll('_', ' ')}</strong> · {e.actor_type}
                  <span className="block mt-1" style={{ color: 'var(--color-muted)' }}>
                    {Number.isFinite(time) ? <time dateTime={e.timestamp}>{formatter.format(time)}</time> : unknown}
                  </span>
                </summary>
                <div className="type-body-xs mt-2 grid gap-1">
                  {e.model_name && <span>{model} · {e.model_name}</span>}
                  {e.confidence != null && <span>{confidence} · {e.confidence}</span>}
                  {e.policy_rule_id && <strong>{rule} · {e.policy_rule_id}</strong>}
                  {!restricted && e.reasoning_summary && <p className="m-0">{e.reasoning_summary}</p>}
                  <code>{e.event_id}</code>
                </div>
              </details>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
