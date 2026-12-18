import { ExternalLink, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import {
  fetchGrievanceExplainability,
  type GlassBoxCaseCard,
} from '../services/explainabilityService'

interface GlassBoxCaseCardProps {
  grievanceId: string
  scope?: 'officer' | 'department'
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

export function GlassBoxCaseCard({ grievanceId, scope = 'officer' }: GlassBoxCaseCardProps) {
  const { t } = useLanguage()
  const [data, setData] = useState<GlassBoxCaseCard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    Promise.resolve(fetchGrievanceExplainability?.(grievanceId, scope, controller.signal))
      .then((res) => {
        if (res) setData(res)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load Glass-Box explainability')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [grievanceId, scope])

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
          {error}
        </p>
      </div>
    )
  }

  if (!data) return null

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

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {/* A. AI INTAKE */}
        <div className="p-3" style={{ backgroundColor: 'var(--color-canvas)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="type-body-xs" style={{ fontWeight: 600, color: 'var(--color-ink)' }}>{t('glassbox.stageIntake')}</span>
            <ActorBadge actorType="AI_SYSTEM" />
          </div>
          {data.intake.executed ? (
            <div className="type-body-xs flex flex-col gap-1" style={{ color: 'var(--color-body)' }}>
              <span>Lang: {data.intake.original_language || '—'} → {data.intake.detected_language || '—'}</span>
              <span>Category: {data.intake.predicted_category || '—'} ({data.intake.confidence ?? 'N/A'})</span>
              {data.intake.model_name && <span>Model: {data.intake.model_provider || 'Gemini'} / {data.intake.model_name}</span>}
              {data.intake.ai_summary && <span>Summary: {data.intake.ai_summary}</span>}
            </div>
          ) : (
            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>{t('glassbox.notExecuted')}</p>
          )}
        </div>

        {/* B. HISTORICAL RAG */}
        <div className="p-3" style={{ backgroundColor: 'var(--color-canvas)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="type-body-xs" style={{ fontWeight: 600, color: 'var(--color-ink)' }}>{t('glassbox.stageRag')}</span>
            <ActorBadge actorType="AI_SYSTEM" />
          </div>
          {data.historical_rag.executed ? (
            <div className="type-body-xs flex flex-col gap-1" style={{ color: 'var(--color-body)' }}>
              <span>{t('glassbox.similarCases')}: {data.historical_rag.similar_cases_count}</span>
              {data.historical_rag.precedents.slice(0, 3).map((p) => (
                <span key={p.grievance_id}>
                  • {p.grievance_id} {p.similarity_score != null ? `(${Math.round(p.similarity_score * 100)}%)` : ''}
                </span>
              ))}
            </div>
          ) : (
            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>{t('glassbox.notAvailable')}</p>
          )}
        </div>

        {/* C. DETERMINISTIC POLICY */}
        <div className="p-3" style={{ backgroundColor: 'var(--color-canvas)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="type-body-xs" style={{ fontWeight: 600, color: 'var(--color-ink)' }}>{t('glassbox.stagePolicy')}</span>
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>{t('glassbox.deterministicBadge')}</span>
          </div>
          <div className="type-body-xs flex flex-col gap-1" style={{ color: 'var(--color-body)' }}>
            <span>Rules: {data.policy.applied_rule_ids.length > 0 ? data.policy.applied_rule_ids.join(', ') : t('glassbox.notAvailable')}</span>
            <span>Human Review: {data.policy.requires_human_review ? 'Required' : 'Standard'}</span>
            {data.policy.priority_score != null && (
              <span>Priority: {data.policy.priority_score}/125 ({data.policy.priority_band})</span>
            )}
          </div>
        </div>

        {/* D. DECISION */}
        <div className="p-3" style={{ backgroundColor: 'var(--color-canvas)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="type-body-xs" style={{ fontWeight: 600, color: 'var(--color-ink)' }}>{t('glassbox.stageDecision')}</span>
          </div>
          <div className="type-body-xs flex flex-col gap-1" style={{ color: 'var(--color-body)' }}>
            <span>Department: {data.decision.selected_department || t('glassbox.notAvailable')}</span>
            <span>Routing: {data.decision.routing_reason || t('glassbox.notAvailable')}</span>
            {data.decision.sla_risk && <span>SLA Risk: {data.decision.sla_risk}</span>}
          </div>
        </div>
      </div>

      {/* E. ACTION & WEBHOOKS + F. OBSERVABILITY */}
      <div className="p-3" style={{ backgroundColor: 'var(--color-canvas)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="type-body-xs" style={{ fontWeight: 600, color: 'var(--color-ink)' }}>
            {t('glassbox.stageActionAndTrace')}
          </span>
          <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
            {t('glassbox.traceStatus')}: {data.observability.trace_status}
          </span>
        </div>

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
          <div className="mt-2 pt-2 flex flex-col gap-1" style={{ borderTop: '1px solid var(--color-hairline)' }}>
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
    </div>
  )
}
