import { Card, SystemHealthCard } from '../components'
import { PROJECT_ROADMAP } from '../data/roadmap'

export function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <SystemHealthCard />

      <Card surface="canvas">
        <h2 className="type-heading-sm mb-2">Workspace Configuration</h2>
        <p className="type-body-sm m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
          Active platform capabilities and authoritative milestone status.
        </p>

        <dl
          className="m-0 grid grid-cols-1 gap-4 pt-4 sm:grid-cols-3"
          style={{ borderTop: '1px solid var(--color-hairline)' }}
        >
          <div>
            <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              Supported Languages
            </dt>
            <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              Marathi, Hindi, English
            </dd>
          </div>
          <div>
            <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              Database Persistence
            </dt>
            <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              MongoDB Atlas (Phase 1–2 Complete)
            </dd>
          </div>
          <div>
            <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              AI & Policy Layer
            </dt>
            <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              Gemini + Policy + RAG + LangGraph + SLA &amp; Audit (Phases 4–8 Complete)
            </dd>
          </div>
        </dl>
      </Card>

      <Card>
        <h2 className="type-heading-sm mb-3">Implementation Roadmap</h2>
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {PROJECT_ROADMAP.map((item) => (
            <li
              key={item.phase}
              className="flex items-center justify-between gap-3 py-2"
              style={{ borderBottom: '1px solid var(--color-hairline)' }}
            >
              <span className="type-body-sm" style={{ color: 'var(--color-body)' }}>
                Phase {item.phase} — {item.title}
              </span>
              <span
                className="type-body-xs px-2.5 py-0.5 shrink-0"
                style={{
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'var(--color-canvas)',
                  border: '1px solid var(--color-hairline)',
                  color: item.status === 'COMPLETED' ? 'var(--color-primary)' : 'var(--color-muted)',
                  fontWeight: 600,
                }}
              >
                {item.status}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
