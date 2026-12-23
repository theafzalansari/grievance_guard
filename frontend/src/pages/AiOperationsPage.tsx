import {
  Bot,
  Database,
  Mic,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react'
import { useRef } from 'react'
import { Button, Card, SystemHealthCard } from '../components'
import { AnimatedBeam } from '../components/animated/AnimatedBeam'
import { getPhaseLabel } from '../data/roadmap'
import { useDashboardSummary } from '../hooks/useDashboardSummary'
import { useSystemStatus } from '../hooks/useSystemStatus'

const LANGGRAPH_AGENTS = [
  {
    name: 'Intake Normalizer',
    role: 'Normalizes Marathi, Hindi, and English input while preserving verbatim complaint text.',
  },
  {
    name: 'Relevance Validator',
    role: 'Filters non-civic spam or unclear inputs before classification and routing.',
  },
  {
    name: 'Classification Agent',
    role: 'Extracts structured fields and suggests category/subcategory grounded in category master.',
  },
  {
    name: 'Policy Guard',
    role: 'Enforces deterministic sensitive-case, identity-hiding, and human-review rules.',
  },
  {
    name: 'Department Router',
    role: 'Resolves authoritative responsible department IDs from grievance_categories.',
  },
] as const

export function AiOperationsPage() {
  const systemStatus = useSystemStatus()
  const summary = useDashboardSummary()
  const pipelineContainerRef = useRef<HTMLDivElement>(null)
  const stage1Ref = useRef<HTMLDivElement>(null)
  const stage2Ref = useRef<HTMLDivElement>(null)
  const stage3Ref = useRef<HTMLDivElement>(null)
  const stage4Ref = useRef<HTMLDivElement>(null)
  const stage5Ref = useRef<HTMLDivElement>(null)
  const stageRefs = [stage1Ref, stage2Ref, stage3Ref, stage4Ref, stage5Ref]

  const refCounts = summary.state === 'ready' ? summary.data.reference_counts : null
  const lastHealthCheck =
    systemStatus.state === 'ready'
      ? new Date(systemStatus.data.timestamp).toLocaleString()
      : systemStatus.state === 'loading'
        ? 'Checking…'
        : 'Not Available'

  const geminiConfigured = systemStatus.aiStatus?.gemini_configured ?? false

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="type-heading-sm">AI Operations &amp; Orchestration</h2>
          <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
            Live AI configuration, RAG precedent readiness, LangGraph workflow topology, and
            responsible-AI safeguards.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            systemStatus.refresh()
            summary.refresh()
          }}
        >
          <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
          Refresh Status
        </Button>
      </div>

      {/* A. System Health */}
      <SystemHealthCard />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* B. AI Intake */}
        <Card surface="canvas">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <h3 className="type-heading-sm">AI Intake &amp; Voice Dictation</h3>
          </div>
          <p className="type-body-sm m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
            Non-persistent multilingual intake via <code>POST /api/v1/ai/intake/analyze</code> and
            in-memory speech transcription via <code>POST /api/v1/ai/intake/transcribe</code>.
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
                  ? geminiConfigured
                    ? 'Configured (server-side)'
                    : 'Not configured'
                  : systemStatus.state === 'loading'
                    ? 'Checking…'
                    : 'Not Available'}
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Configured Model
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {systemStatus.aiStatus?.gemini_model ?? 'Not Available'}
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Voice Transcription
              </dt>
              <dd className="type-body-sm m-0 mt-0.5 inline-flex items-center gap-1.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                <Mic size={13} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                {systemStatus.aiStatus
                  ? geminiConfigured
                    ? 'Available (in-memory WAV)'
                    : 'Unavailable (key missing)'
                  : 'Not Available'}
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Last Health Check
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)' }}>
                {lastHealthCheck}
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

        {/* C. RAG & Knowledge Retrieval */}
        <Card surface="canvas">
          <div className="flex items-center gap-2 mb-3">
            <Database size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <h3 className="type-heading-sm">RAG &amp; Knowledge Retrieval</h3>
          </div>
          <p className="type-body-sm m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
            {getPhaseLabel(6)}: Retrieves semantically similar historical cases from{' '}
            <code>grievance_precedent_vectors</code> using MongoDB Vector Search with lexical
            fallback.
          </p>
          <dl
            className="m-0 grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2"
            style={{ borderTop: '1px solid var(--color-hairline)' }}
          >
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Historical Records
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {refCounts ? `${refCounts.grievance_history} records` : 'Not Available'}
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Authoritative Categories
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {refCounts ? `${refCounts.categories} categories` : 'Not Available'}
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Embedding Model
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                gemini-embedding-001
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Query Latency / Hit Rate
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                Not Available
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      {/* D. Multi-Agent Orchestration */}
      <Card surface="canvas">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Workflow size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <h3 className="type-heading-sm">Multi-Agent Orchestration (LangGraph)</h3>
          </div>
          <span
            className="type-body-xs px-2.5 py-0.5"
            style={{
              borderRadius: 'var(--radius-full)',
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-ink)',
              fontWeight: 600,
            }}
          >
            Runtime Execution Metrics: Not Available
          </span>
        </div>
        <p className="type-body-sm m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
          Stateful 5-stage LangGraph pipeline executed on intake analysis with signed policy tokens.
        </p>
        <div ref={pipelineContainerRef} className="relative grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <AnimatedBeam containerRef={pipelineContainerRef} fromRef={stage1Ref} toRef={stage2Ref} delay={0} duration={3} className="hidden lg:block" />
          <AnimatedBeam containerRef={pipelineContainerRef} fromRef={stage2Ref} toRef={stage3Ref} delay={0.5} duration={3} className="hidden lg:block" />
          <AnimatedBeam containerRef={pipelineContainerRef} fromRef={stage3Ref} toRef={stage4Ref} delay={1.0} duration={3} className="hidden lg:block" />
          <AnimatedBeam containerRef={pipelineContainerRef} fromRef={stage4Ref} toRef={stage5Ref} delay={1.5} duration={3} className="hidden lg:block" />
          {LANGGRAPH_AGENTS.map((agent, idx) => (
            <div
              key={agent.name}
              ref={stageRefs[idx]}
              className="relative z-10 p-3.5 flex flex-col gap-1.5"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-xs)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                  Stage {idx + 1}
                </span>
                <Bot size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-muted)' }} />
              </div>
              <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {agent.name}
              </p>
              <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                {agent.role}
              </p>
            </div>
          ))}
        </div>
      </Card>

      {/* E. Governance & Responsible AI */}
      <Card>
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
          <h3 className="type-heading-sm">Governance &amp; Responsible AI</h3>
        </div>
        <ul className="m-0 pl-4 grid grid-cols-1 gap-2 sm:grid-cols-2 type-body-xs" style={{ color: 'var(--color-body)' }}>
          <li>Deterministic policy enforcement grounded in <code>grievance_categories</code></li>
          <li>Mandatory human officer review for sensitive and low-confidence complaints</li>
          <li>Identity-hiding protection enforced independently of Gemini suggestions</li>
          <li>Prohibition on automatic closure, rejection, or silent duplicate merging</li>
          <li>Append-only audit trail across submissions, policy checks, SLA, and clusters</li>
          <li>Manual citizen submission fallback remains active when Gemini is unavailable</li>
        </ul>
      </Card>
    </div>
  )
}
