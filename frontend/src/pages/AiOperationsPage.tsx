import { Cpu, ShieldCheck, Sparkles } from 'lucide-react'
import { Card, SystemHealthCard } from '../components'
import { getPhaseLabel } from '../data/roadmap'
import { useSystemStatus } from '../hooks/useSystemStatus'

export function AiOperationsPage() {
  const systemStatus = useSystemStatus()

  return (
    <div className="flex flex-col gap-6">
      <SystemHealthCard />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card surface="canvas">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <h2 className="type-heading-sm">Multilingual AI Intake (Phase 4)</h2>
          </div>
          <p className="type-body-sm m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
            Structured natural-language grievance extraction via Google Gemini (
            <code>POST /api/v1/ai/intake/analyze</code>).
          </p>
          <dl
            className="m-0 grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2"
            style={{ borderTop: '1px solid var(--color-hairline)' }}
          >
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Gemini Key Status
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {systemStatus.aiStatus
                  ? systemStatus.aiStatus.gemini_configured
                    ? 'Configured (server-side)'
                    : 'Not configured'
                  : 'Checking…'}
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Configured Model
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {systemStatus.aiStatus?.gemini_model ?? '—'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Supported Languages
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                Marathi (मराठी), Hindi (हिन्दी), English
              </dd>
            </div>
          </dl>
        </Card>

        <Card surface="canvas">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <h2 className="type-heading-sm">Deterministic Policy Engine (Phase 5)</h2>
          </div>
          <p className="type-body-sm m-0 mb-3" style={{ color: 'var(--color-muted)' }}>
            LLM-independent governance rules grounded in <code>grievance_categories</code>.
          </p>
          <ul className="m-0 pl-4 flex flex-col gap-1.5 type-body-xs" style={{ color: 'var(--color-body)' }}>
            <li>Mandatory human officer review for sensitive categories</li>
            <li>Identity-hiding protection enforced independently of Gemini</li>
            <li>Prohibition on automatic closure of sensitive or unverified cases</li>
            <li>Low-confidence and unknown-category escalation safeguards</li>
          </ul>
        </Card>
      </div>

      <Card>
        <div className="flex items-center gap-2 mb-2">
          <Cpu size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
          <h2 className="type-heading-sm">Active Orchestration &amp; Intelligence Layers</h2>
        </div>
        <ul className="m-0 pl-4 flex flex-col gap-1.5 type-body-xs" style={{ color: 'var(--color-body)' }}>
          <li>{getPhaseLabel(6)} — Historical precedent similarity search</li>
          <li>{getPhaseLabel(7)} — Multi-agent routing and LangGraph workflows</li>
          <li>{getPhaseLabel(8)} — SLA intelligence, duplicate detection, incident clustering &amp; audit trail</li>
        </ul>
      </Card>
    </div>
  )
}
