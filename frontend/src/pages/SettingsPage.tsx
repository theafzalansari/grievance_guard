import { Card, SystemHealthCard } from '../components'

export function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <SystemHealthCard />

      <Card surface="canvas">
        <h2 className="type-heading-sm mb-2">Workspace Configuration</h2>
        <p className="type-body-sm m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
          Supported intake languages and planned platform integrations.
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
              MongoDB Atlas (Phase 2)
            </dd>
          </div>
          <div>
            <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              AI & Policy Orchestration
            </dt>
            <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              LangGraph + Gemini (Phase 3–4)
            </dd>
          </div>
        </dl>
      </Card>
    </div>
  )
}
