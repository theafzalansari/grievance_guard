import { TaskBoard } from './TaskBoard'
import { DecisionTimeline } from './DecisionTimeline'
import { StatusBadge } from './StatusBadge'
import { ExternalLink, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import {
  fetchGrievanceExplainability,
  type GlassBoxCaseCard,
} from '../services/explainabilityService'
import { ChainOfThought, type ChainOfThoughtStep } from './animated/ChainOfThought'
import { PriorityBadge } from './PriorityBadge'
import { EvidenceIntegrityBadge } from './EvidenceIntegrityBadge'

interface GlassBoxCaseCardProps {
  grievanceId: string
  scope?: 'officer' | 'department'
  separateTasks?: boolean
}

function ActorBadge({ actorType }: { actorType: string }) {
  const label =
    actorType === 'AI_SYSTEM'
      ? 'AI_SYSTEM'
      : actorType === 'officer'
        ? 'Human Officer'
        : actorType === 'citizen'
          ? 'Citizen'
          : actorType
  return (
    <span
      className="inline-block type-body-xs px-2 py-0.5"
      style={{
        borderRadius: 'var(--radius-full)',
        backgroundColor: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
        color: actorType === 'AI_SYSTEM' ? 'var(--color-primary)' : 'var(--color-ink)',
        fontWeight: 600,
      }}
    >
      {label}
    </span>
  )
}

export function GlassBoxCaseCard({ grievanceId, scope = 'officer', separateTasks }: GlassBoxCaseCardProps) {
  const { t } = useLanguage()
  const [data, setData] = useState<GlassBoxCaseCard | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    Promise.resolve(fetchGrievanceExplainability?.(grievanceId, scope, controller.signal))
      .then((res) => {
        if (res && !controller.signal.aborted) setData(res)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load Glass-Box explainability')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [grievanceId, scope, attempt])

  if (loading) {
    return (
      <div className="mt-4 p-4" style={{ backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-xs)' }}>
        <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
          {t('glassbox.loading')}
        </p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="mt-4 p-4" style={{ backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-xs)' }}>
        <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)' }}>
          {error} <button type="button" className="underline" onClick={() => setAttempt(n => n + 1)}>Retry</button>
        </p>
      </div>
    )
  }

  if (!data) return null

  const reasoningSteps: ChainOfThoughtStep[] = [
    {
      id: 'intake',
      title: t('glassbox.stageIntake'),
      badge: <ActorBadge actorType="AI_SYSTEM" />,
      status: data.intake.executed ? 'complete' : 'pending',
      detail: data.intake.executed ? (
        <div className="type-body-xs flex flex-col gap-1" style={{ color: 'var(--color-body)' }}>
          <span>Lang: {data.intake.original_language || '—'} → {data.intake.detected_language || '—'}</span>
          <span>Category: {data.intake.predicted_category || '—'} ({data.intake.confidence ?? 'N/A'})</span>
          {data.intake.model_name && <span>Model: {data.intake.model_provider || 'Gemini'} / {data.intake.model_name}</span>}
        </div>
      ) : (
        <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>{t('glassbox.notExecuted')}</p>
      ),
    },
    {
      id: 'rag',
      title: t('glassbox.stageRag'),
      badge: <ActorBadge actorType="AI_SYSTEM" />,
      status: data.historical_rag.executed ? 'complete' : 'pending',
      detail: data.historical_rag.executed ? (
        <div className="type-body-xs flex flex-col gap-1" style={{ color: 'var(--color-body)' }}>
          <span>{t('glassbox.similarCases')}: {data.historical_rag.similar_cases_count}</span>
          {data.historical_rag.status_detail && (
            <span style={{ color: 'var(--color-muted)' }}>{data.historical_rag.status_detail}</span>
          )}
          {data.historical_rag.precedents.slice(0, 3).map((p) => (
            <span key={p.grievance_id}>
              • {p.grievance_id} {p.similarity_score != null ? `(${Math.round(p.similarity_score * 100)}%)` : ''}
            </span>
          ))}
        </div>
      ) : (
        <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
          {data.historical_rag.status_detail || t('glassbox.notAvailable')}
        </p>
      ),
    },
    {
      id: 'policy',
      title: t('glassbox.stagePolicy'),
      badge: (
        <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
          {t('glassbox.deterministicBadge')}
        </span>
      ),
      status: 'complete',
      detail: (
        <div className="type-body-xs flex flex-col gap-1" style={{ color: 'var(--color-body)' }}>
          <span>
            Rules:{' '}
            {data.policy.applied_rule_ids.length > 0
              ? data.policy.applied_rule_ids.join(', ')
              : data.policy.category_master_id
                ? `Category Master (${data.policy.category_master_id})`
                : t('glassbox.notAvailable')}
          </span>
          <span>Human Review: {data.policy.requires_human_review ? 'Required' : 'Standard'}</span>
          {data.policy.priority_score != null && (
            <span className="inline-flex flex-wrap items-center gap-1.5">Priority: {data.policy.priority_score}/125 <PriorityBadge priority={data.policy.priority_band} /></span>
          )}
        </div>
      ),
    },
    {
      id: 'decision',
      title: t('glassbox.stageDecision'),
      status: 'active',
      detail: (
        <div className="type-body-xs flex flex-col gap-1" style={{ color: 'var(--color-body)' }}>
          <span>Department: {data.decision.selected_department || t('glassbox.notAvailable')}</span>
          <span>Routing: {data.decision.routing_reason || t('glassbox.notAvailable')}</span>
          {data.decision.sla_risk && <span>SLA Risk: {data.decision.sla_risk}</span>}
        </div>
      ),
    },
    {
      id: 'action-trace',
      title: t('glassbox.stageActionAndTrace'),
      badge: (
        <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
          {t('glassbox.traceStatus')}: {data.observability.trace_status}
        </span>
      ),
      status: 'complete',
      detail: (
        <div className="flex flex-col gap-2">
          {data.action.actions.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              {data.action.actions.slice(0, 6).map((act) => (
                <div key={act.action_id} className="flex flex-wrap items-center justify-between gap-2 type-body-xs">
                  <div className="flex items-center gap-2">
                    <ActorBadge actorType={act.actor_type} />
                    <span style={{ color: 'var(--color-ink)', fontWeight: 500 }}>{act.event_type}</span>
                  </div>
                  <span style={{ color: 'var(--color-muted)' }}>
                    {act.execution_status} · {new Date(act.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>{t('glassbox.noActions')}</p>
          )}

          {data.action.webhook_deliveries.length > 0 && (
            <div className="mt-1 pt-2 flex flex-col gap-1" style={{ borderTop: '1px solid var(--color-hairline)' }}>
              <span className="type-body-xs" style={{ fontWeight: 600, color: 'var(--color-muted)' }}>
                {t('glassbox.webhookDeliveries')}
              </span>
              {data.action.webhook_deliveries.map((wh) => (
                <div key={wh.delivery_id} className="flex flex-wrap items-center justify-between gap-2 type-body-xs">
                  <span>{wh.event_type} → {wh.endpoint_label}</span>
                  <span style={{ color: wh.delivery_status === 'DELIVERED' ? 'var(--color-ink)' : 'var(--color-primary)', fontWeight: 600 }}>
                    {wh.delivery_status} {wh.http_status ? `(${wh.http_status})` : ''} · retries: {wh.retry_count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    },
  ]

  return (
    <div
      className="sm:col-span-2 lg:col-span-3 mt-4 p-4 flex flex-col gap-4"
      style={{
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-hairline)',
        borderRadius: 'var(--radius-sm)',
      }}
      aria-label="Glass-Box Case Card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
          <h3 className="type-heading-sm m-0">{t('glassbox.title')}</h3>
        </div>
        {data.observability.langfuse_trace_url && (
          <a
            href={data.observability.langfuse_trace_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 type-body-xs px-3 py-1 no-underline"
            style={{
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--color-accent)',
              color: 'var(--color-primary)',
              fontWeight: 600,
            }}
          >
            {t('glassbox.openLangfuse')}
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        )}
      </div>

      {(data.evidence_integrity ?? []).length > 0 && (
        <section aria-label="Officer evidence integrity review" className="flex flex-col gap-2">
          <h3 className="type-heading-sm m-0">Evidence integrity review</h3>
          {(data.evidence_integrity ?? []).map((item) => (
            <div key={item.evidence_id} className="flex flex-col gap-1">
              <span className="type-body-xs font-medium">{item.original_filename}</span>
              <EvidenceIntegrityBadge report={item.integrity_report} />
            </div>
          ))}
        </section>
      )}

      {!separateTasks && <TaskBoard key={`tasks-${grievanceId}`} id={grievanceId} officer={scope === 'officer'} />}
      <details className="my-3 text-sm">
        <summary className="cursor-pointer font-semibold">Disputes, escalation and simulated clock</summary>
        <p>A dispute reopens {grievanceId} under this same ID. Missing replies trigger reminders and never count as resolution.</p>
        <p>Follow the timeline below from duty officer to supervisor to senior officer and then human intervention. Expand an event for details.</p>
        <p>To simulate missed deadlines, run the offline demo described in the README, open continuity.html and use Dispute +1h, No reply +24h or Restart clock. The simulation cannot change live cases.</p>
      </details>
      <DecisionTimeline
        key={`timeline-${data.grievance_id}`}
        events={data.observability.audit_timeline}
        restricted={data.is_sensitive || data.identity_hiding_required || data.policy.is_sensitive}
        review={data.policy.requires_human_review}
      />
      {data.intake.executed && (
        <div className="gg-advisory flex flex-col gap-3 text-sm tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider">{t('portal.advisory')}</span>
            {data.policy.requires_human_review && <StatusBadge status="pending_review" label={t('portal.review')} />}
          </div>
          {data.intake.ai_summary && <p className="m-0 leading-relaxed">{data.intake.ai_summary}</p>}
          <ul className="m-0 list-disc space-y-1 pl-4 text-xs">
            <li>{t('portal.confidence')} · {data.intake.confidence ?? '—'}</li>
            <li>{t('portal.rules')} · {data.policy.applied_rule_ids.length}</li>
          </ul>
          <p className="type-body-xs m-0 text-[var(--color-muted)]">{t('portal.human')}</p>
        </div>
      )}

      <ChainOfThought steps={reasoningSteps} defaultExpandedSteps="all" />
    </div>
  )
}
