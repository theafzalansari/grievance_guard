import { ThemedSelect } from '../components/ThemedSelect'
import { Bell, CheckCircle2, Info, Lock, RotateCcw, Save, Sliders } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, SystemHealthCard } from '../components'
import { PROJECT_ROADMAP } from '../data/roadmap'
import { useSystemStatus } from '../hooks/useSystemStatus'
import {
  loadWorkspacePreferences,
  resetWorkspacePreferences,
  saveWorkspacePreferences,
  type DateTimeDisplayPreference,
  type PreferredLandingRoute,
  type RefreshIntervalSeconds,
  type TableDensity,
  type WorkspacePreferences,
} from '../services/preferencesStore'

export function SettingsPage() {
  const systemStatus = useSystemStatus()
  const [prefs, setPrefs] = useState<WorkspacePreferences>(() => loadWorkspacePreferences())
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const handleSave = () => {
    saveWorkspacePreferences(prefs)
    setSavedMessage('Local workspace preferences saved in browser storage.')
  }

  const handleReset = () => {
    const defaults = resetWorkspacePreferences()
    setPrefs(defaults)
    setSavedMessage('Preferences reset to defaults.')
  }

  const healthData = systemStatus.state === 'ready' ? systemStatus.data : null

  return (
    <div className="flex flex-col gap-6">
      {/* C. System Information (Health Card + Metadata) */}
      <SystemHealthCard />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* A. General Preferences (Local Browser Store) */}
        <Card surface="canvas">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <Sliders size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
              <h2 className="type-heading-sm">General Preferences</h2>
            </div>
            <span
              className="type-body-xs px-2.5 py-0.5"
              style={{
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-muted)',
                fontWeight: 600,
              }}
            >
              Local Browser Store
            </span>
          </div>
          <p className="type-body-xs m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
            Saved locally in this browser; does not alter server-wide configuration.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Dashboard Refresh Interval
              </span>
              <ThemedSelect
                aria-label="Dashboard Refresh Interval"
                value={String(prefs.general.refreshIntervalSeconds)}
                onChange={(e) => {
                  setSavedMessage(null)
                  setPrefs((prev) => ({
                    ...prev,
                    general: {
                      ...prev.general,
                      refreshIntervalSeconds: Number(e.target.value) as RefreshIntervalSeconds,
                    },
                  }))
                }}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="0">Manual only</option>
                <option value="30">Every 30 seconds</option>
                <option value="60">Every 1 minute</option>
                <option value="300">Every 5 minutes</option>
              </ThemedSelect>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Preferred Landing Page
              </span>
              <ThemedSelect
                aria-label="Preferred Landing Page"
                value={prefs.general.preferredLandingPage}
                onChange={(e) => {
                  setSavedMessage(null)
                  setPrefs((prev) => ({
                    ...prev,
                    general: {
                      ...prev.general,
                      preferredLandingPage: e.target.value as PreferredLandingRoute,
                    },
                  }))
                }}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="/app/overview">Overview</option>
                <option value="/app/grievances">Grievances</option>
                <option value="/app/sla">SLA Monitoring</option>
                <option value="/app/clusters">Incident Clusters</option>
              </ThemedSelect>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Table Density
              </span>
              <ThemedSelect
                aria-label="Table Density"
                value={prefs.general.tableDensity}
                onChange={(e) => {
                  setSavedMessage(null)
                  setPrefs((prev) => ({
                    ...prev,
                    general: {
                      ...prev.general,
                      tableDensity: e.target.value as TableDensity,
                    },
                  }))
                }}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </ThemedSelect>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Date &amp; Time Display
              </span>
              <ThemedSelect
                aria-label="Date and Time Display"
                value={prefs.general.dateTimeFormat}
                onChange={(e) => {
                  setSavedMessage(null)
                  setPrefs((prev) => ({
                    ...prev,
                    general: {
                      ...prev.general,
                      dateTimeFormat: e.target.value as DateTimeDisplayPreference,
                    },
                  }))
                }}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="local">Local browser time</option>
                <option value="iso">ISO-8601 (UTC)</option>
              </ThemedSelect>
            </label>
          </div>
        </Card>

        {/* B. Notification Preferences (Local Browser Store) */}
        <Card surface="canvas">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <Bell size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
              <h2 className="type-heading-sm">Notification Preferences</h2>
            </div>
            <span
              className="type-body-xs px-2.5 py-0.5"
              style={{
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-muted)',
                fontWeight: 600,
              }}
            >
              Local Browser Store
            </span>
          </div>
          <p className="type-body-xs m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
            Choose which workspace alert categories appear in your local officer view.
          </p>

          <div className="flex flex-col gap-3">
            {(
              [
                ['newGrievanceAlerts', 'New grievance submissions'],
                ['slaEscalationAlerts', 'SLA at-risk and breach escalations'],
                ['sensitiveGrievanceAlerts', 'Sensitive & identity-protected alerts'],
                ['systemHealthAlerts', 'Backend / MongoDB / Gemini health alerts'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-3 py-1.5 cursor-pointer">
                <span className="type-body-sm" style={{ color: 'var(--color-body)' }}>
                  {label}
                </span>
                <input
                  type="checkbox"
                  checked={prefs.notifications[key]}
                  onChange={(e) => {
                    setSavedMessage(null)
                    setPrefs((prev) => ({
                      ...prev,
                      notifications: {
                        ...prev.notifications,
                        [key]: e.target.checked,
                      },
                    }))
                  }}
                />
              </label>
            ))}
          </div>
        </Card>
      </div>

      {/* Save / Reset Preferences Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="primary" onClick={handleSave}>
            <Save size={15} strokeWidth={1.75} aria-hidden="true" />
            Save Preferences
          </Button>
          <Button variant="secondary" onClick={handleReset}>
            <RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />
            Reset to Defaults
          </Button>
        </div>
        {savedMessage && (
          <span className="inline-flex items-center gap-1.5 type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
            <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden="true" />
            {savedMessage}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* D. AI Configuration Information */}
        <Card surface="canvas">
          <h2 className="type-heading-sm mb-2">AI Configuration Information</h2>
          <p className="type-body-xs m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
            Server-side AI settings reported by FastAPI (secrets and API keys are never exposed).
          </p>
          <dl
            className="m-0 grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2"
            style={{ borderTop: '1px solid var(--color-hairline)' }}
          >
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Configured Gemini Model
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {systemStatus.aiStatus?.gemini_model ?? 'Not Available'}
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Gemini Key Status
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {systemStatus.aiStatus
                  ? systemStatus.aiStatus.gemini_configured
                    ? 'Configured (server-side)'
                    : 'Not configured'
                  : 'Not Available'}
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                App Version &amp; Environment
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)' }}>
                {healthData ? `v${healthData.version} · ${healthData.environment}` : 'Not Available'}
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Last Health Verification
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)' }}>
                {healthData ? new Date(healthData.timestamp).toLocaleString() : 'Not Available'}
              </dd>
            </div>
          </dl>
        </Card>

        {/* E. Security & Access */}
        <Card surface="canvas">
          <div className="flex items-center gap-2 mb-2">
            <Lock size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <h2 className="type-heading-sm">Security &amp; Access</h2>
          </div>
          <p className="type-body-xs m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
            Honest runtime access posture for the current hackathon milestone.
          </p>
          <dl
            className="m-0 grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2"
            style={{ borderTop: '1px solid var(--color-hairline)' }}
          >
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Authentication &amp; RBAC
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                Active (Argon2id · HttpOnly Cookies · RBAC)
              </dd>
            </div>
            <div>
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Officer Workspace Access
              </dt>
              <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)' }}>
                Restricted to Officer &amp; Admin roles
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                Credential &amp; Privacy Safeguards
              </dt>
              <dd className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-body)' }}>
                MongoDB URIs, Gemini keys, and raw audio buffers are never persisted in browser
                storage or returned by public APIs.
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      {/* F. About GrievanceGuard */}
      <Card>
        <div className="flex items-center gap-2 mb-3">
          <Info size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
          <h2 className="type-heading-sm">About GrievanceGuard</h2>
        </div>
        <p className="type-body-sm m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
          Multilingual AI-assisted civic grievance redressal platform built with React, TypeScript,
          FastAPI, MongoDB Atlas, Google Gemini, RAG, and LangGraph.
        </p>
        <ul className="m-0 grid grid-cols-1 gap-2 sm:grid-cols-3 list-none p-0">
          {PROJECT_ROADMAP.map((item) => (
            <li
              key={item.phase}
              className="p-3"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-xs)',
              }}
            >
              <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                Phase {item.phase} · {item.status}
              </p>
              <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {item.title}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
