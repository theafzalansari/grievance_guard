import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { MainLayout } from '../layouts/MainLayout'
import { HomePage } from '../pages/HomePage'
import { LandingPage } from '../pages/LandingPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { PlaceholderPage } from '../pages/PlaceholderPage'
import { SettingsPage } from '../pages/SettingsPage'

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public Landing Page */}
        <Route path="/" element={<LandingPage />} />

        {/* Redirect /app to /app/overview */}
        <Route path="/app" element={<Navigate to="/app/overview" replace />} />

        {/* Officer Dashboard Shell */}
        <Route
          path="/app/overview"
          element={
            <MainLayout>
              <HomePage />
            </MainLayout>
          }
        />
        <Route
          path="/app/grievances"
          element={
            <MainLayout>
              <PlaceholderPage
                title="Grievances Queue"
                description="Filterable complaint ledger across Marathi, Hindi, and English submissions, with structured extraction details and officer assignment."
                phaseNote="Planned · Phase 2"
              />
            </MainLayout>
          }
        />
        <Route
          path="/app/intake"
          element={
            <MainLayout>
              <PlaceholderPage
                title="Citizen Intake Workspace"
                description="Multilingual text and voice intake form for capturing citizen complaints and normalizing them into structured records."
                phaseNote="Planned · Phase 2"
              />
            </MainLayout>
          }
        />
        <Route
          path="/app/departments"
          element={
            <MainLayout>
              <PlaceholderPage
                title="Departments"
                description="Department routing directory, nodal officer mappings, and category ownership rules."
                phaseNote="Planned · Phase 2"
              />
            </MainLayout>
          }
        />
        <Route
          path="/app/clusters"
          element={
            <MainLayout>
              <PlaceholderPage
                title="Incident Clusters"
                description="Semantic similarity grouping of recurring historical grievances powered by multilingual embeddings and MongoDB Vector Search."
                phaseNote="Planned · Phase 3"
              />
            </MainLayout>
          }
        />
        <Route
          path="/app/sla"
          element={
            <MainLayout>
              <PlaceholderPage
                title="SLA Monitoring"
                description="Real-time resolution window tracking, breach alerts, and priority escalation queues."
                phaseNote="Planned · Phase 4"
              />
            </MainLayout>
          }
        />
        <Route
          path="/app/ai-operations"
          element={
            <MainLayout>
              <PlaceholderPage
                title="AI Operations"
                description="LangGraph orchestration traces, Gemini classification suggestions, and deterministic policy rule evaluation."
                phaseNote="Planned · Phase 3–4"
                showSystemHealth
              />
            </MainLayout>
          }
        />
        <Route
          path="/app/audit-logs"
          element={
            <MainLayout>
              <PlaceholderPage
                title="Audit Logs"
                description="Immutable trail of policy evaluations, automated routing actions, and human officer interventions."
                phaseNote="Planned · Phase 4–5"
              />
            </MainLayout>
          }
        />
        <Route
          path="/app/settings"
          element={
            <MainLayout>
              <SettingsPage />
            </MainLayout>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  )
}
