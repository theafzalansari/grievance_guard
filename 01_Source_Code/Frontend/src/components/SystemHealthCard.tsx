import { Activity, Database, RefreshCw } from 'lucide-react'
import { useHealthCheck } from '../hooks/useHealthCheck'
import { Button } from './Button'
import { Card } from './Card'

export function SystemHealthCard() {
  const health = useHealthCheck()

  return (
    <Card>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <Activity
            size={20}
            strokeWidth={1.75}
            aria-hidden="true"
            style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }}
          />
          <div>
            <h2 className="type-heading-sm">Backend API & Database Readiness</h2>
            <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
              FastAPI endpoint probe (<code>/api/v1/health</code>)
            </p>
          </div>
        </div>

        <Button variant="secondary" onClick={health.refresh}>
          <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
          {health.state === 'error' ? 'Retry' : 'Check Health'}
        </Button>
      </div>

      <div
        className="mt-4 pt-4"
        style={{ borderTop: '1px solid var(--color-hairline)' }}
      >
        {health.state === 'loading' && (
          <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
            Checking connection to FastAPI service…
          </p>
        )}

        {health.state === 'ready' && (
          <dl className="m-0 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                API Service
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {health.data.service} ({health.data.status})
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Version & Environment
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                v{health.data.version} · {health.data.environment}
              </dd>
            </div>
            <div>
              <dt className="type-body-xs flex items-center gap-1" style={{ color: 'var(--color-muted)' }}>
                <Database size={12} strokeWidth={1.75} aria-hidden="true" />
                MongoDB Readiness
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {health.data.database.connected
                  ? `Connected (${health.data.database.database})`
                  : `Disconnected (${health.data.database.database})`}
              </dd>
              {!health.data.database.connected && health.data.database.error && (
                <dd className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                  Database connection unavailable.
                </dd>
              )}
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Last Verified
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {new Date(health.data.timestamp).toLocaleTimeString()}
              </dd>
            </div>
          </dl>
        )}

        {health.state === 'error' && (
          <div>
            <p
              className="type-body-sm m-0"
              style={{ color: 'var(--color-ink)', fontWeight: 600 }}
            >
              Backend service unreachable
            </p>
            <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
              {health.error}
            </p>
          </div>
        )}
      </div>
    </Card>
  )
}
