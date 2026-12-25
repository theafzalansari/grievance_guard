import { AlertCircle, ArrowLeft, CheckCircle2, Clock, Search, ShieldCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { OrderTracker, trackerStateForStatus } from '../components/animated/OrderTracker'
import { LinkedIncidentCard } from '../components/LinkedIncidentCard'
import { fetchGrievanceById, type Grievance } from '../services/grievanceService'
import { fetchSlaGrievanceById, type SlaGrievanceItem } from '../services/slaService'

export function TrackGrievancePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialId = searchParams.get('id') ?? ''
  const [trackingId, setTrackingId] = useState(initialId)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [grievance, setGrievance] = useState<Grievance | null>(null)
  const [slaInfo, setSlaInfo] = useState<SlaGrievanceItem | null>(null)

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = trackingId.trim()
    if (!trimmed) {
      setError('Please enter a valid grievance tracking ID (e.g. GG-2026-000001).')
      setGrievance(null)
      setSlaInfo(null)
      return
    }

    setLoading(true)
    setError(null)
    setGrievance(null)
    setSlaInfo(null)
    setSearchParams({ id: trimmed })

    try {
      const record = await fetchGrievanceById(trimmed)
      setGrievance(record)
      try {
        const sla = await fetchSlaGrievanceById(trimmed)
        setSlaInfo(sla)
      } catch {
        // SLA details are optional if category SLA metadata is unavailable
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to find a grievance matching that tracking ID.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col" style={{ backgroundColor: 'var(--color-canvas)' }}>
      <Navbar />

      <main className="flex-1" style={{ paddingTop: '112px', paddingBottom: 'var(--space-band)' }}>
        <Container>
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            <div>
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 type-body-xs no-underline hover:no-underline mb-3"
                style={{ color: 'var(--color-muted)', fontWeight: 600 }}
              >
                <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
                Back to Home
              </Link>
              <h1 className="type-heading-xl">Track Your Grievance</h1>
              <p className="type-body-md m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
                Enter your official GrievanceGuard tracking ID (for example, <code>GG-2026-000001</code>) to
                view current redressal status, assigned department, and SLA timeline.
              </p>
            </div>

            <Card surface="canvas">
              <form onSubmit={handleLookup} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <label className="flex flex-1 flex-col gap-1.5">
                  <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Grievance Tracking ID
                  </span>
                  <input
                    type="text"
                    value={trackingId}
                    onChange={(e) => setTrackingId(e.target.value)}
                    placeholder="GG-2026-000001"
                    aria-label="Grievance Tracking ID"
                    className="px-3.5 type-body-md"
                    style={{
                      minHeight: 'var(--target-min-height)',
                      borderRadius: 'var(--radius-xs)',
                      border: '1px solid var(--color-hairline)',
                      backgroundColor: 'var(--color-canvas)',
                      color: 'var(--color-ink)',
                    }}
                  />
                </label>
                <Button type="submit" variant="primary" disabled={loading}>
                  <Search size={16} strokeWidth={1.75} aria-hidden="true" />
                  {loading ? 'Checking…' : 'Track Status'}
                </Button>
              </form>
            </Card>

            {error && (
              <div role="alert">
                <Card surface="canvas">
                  <div className="flex items-start gap-3">
                    <AlertCircle size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)', marginTop: '2px' }} />
                    <div>
                      <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                        Grievance Not Found
                      </p>
                      <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                        {error}
                      </p>
                    </div>
                  </div>
                </Card>
              </div>
            )}

            {grievance && (
              <section aria-label="Tracked grievance summary">
                <Card>
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div>
                    <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                      {grievance.grievance_id}
                    </p>
                    <h2 className="type-heading-sm mt-1">{grievance.title}</h2>
                  </div>
                  <span
                    className="inline-flex items-center gap-1.5 type-body-xs px-3 py-1"
                    style={{
                      backgroundColor: 'var(--color-canvas)',
                      border: '1px solid var(--color-hairline)',
                      borderRadius: 'var(--radius-full)',
                      color: 'var(--color-ink)',
                      fontWeight: 600,
                    }}
                  >
                    <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                    {grievance.status}
                  </span>
                </div>

                <dl
                  className="m-0 grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2"
                  style={{ borderTop: '1px solid var(--color-hairline)' }}
                >
                  <div>
                    <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                      Category
                    </dt>
                    <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {grievance.category}
                      {grievance.subcategory ? ` — ${grievance.subcategory}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                      Assigned Department
                    </dt>
                    <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {grievance.assigned_department ?? 'Pending assignment'}
                    </dd>
                  </div>
                  <div>
                    <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                      Submitted On
                    </dt>
                    <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                      {new Date(grievance.created_at).toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                      Safeguard Policy
                    </dt>
                    <dd className="type-body-sm m-0 mt-1 inline-flex items-center gap-1.5" style={{ color: 'var(--color-ink)' }}>
                      <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                      {grievance.is_sensitive
                        ? 'Sensitive case — Officer oversight required'
                        : 'Standard policy oversight'}
                    </dd>
                  </div>
                  {slaInfo && (
                    <div className="sm:col-span-2">
                      <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                        Service Level Agreement (SLA)
                      </dt>
                      <dd className="type-body-sm m-0 mt-1 inline-flex items-center gap-2" style={{ color: 'var(--color-ink)' }}>
                        <Clock size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                        <span>
                          Status: <strong>{slaInfo.sla_status}</strong>
                          {slaInfo.sla_days != null ? ` · Target: ${slaInfo.sla_days} days` : ''}
                          {slaInfo.due_date ? ` · Due ${new Date(slaInfo.due_date).toLocaleDateString()}` : ''}
                        </span>
                      </dd>
                    </div>
                  )}
                </dl>
                <div className="mt-4 pt-4" style={{ borderTop: '1px solid var(--color-hairline)' }}>
                  <OrderTracker {...trackerStateForStatus(grievance.status)} />
                </div>
                {grievance.linked_incident && (
                  <div className="mt-4">
                    <LinkedIncidentCard incident={grievance.linked_incident} />
                  </div>
                )}
                </Card>
              </section>
            )}
          </div>
        </Container>
      </main>

      <Footer variant="compact" />
    </div>
  )
}
