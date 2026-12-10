import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { MainLayout } from '../layouts/MainLayout'
import { HomePage } from '../pages/HomePage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { PlaceholderPage } from '../pages/PlaceholderPage'

export function AppRouter() {
  return (
    <BrowserRouter>
      <MainLayout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/grievances"
            element={
              <PlaceholderPage
                title="Grievances Queue"
                description="Filterable complaint ledger across Marathi, Hindi, and English submissions, with structured extraction details and officer assignment."
                phaseNote="Planned · Phase 2"
              />
            }
          />
          <Route
            path="/intake"
            element={
              <PlaceholderPage
                title="Citizen Intake Workspace"
                description="Multilingual text and voice intake form for capturing citizen complaints and normalizing them into structured records."
                phaseNote="Planned · Phase 2"
              />
            }
          />
          <Route
            path="/departments"
            element={
              <PlaceholderPage
                title="Departments"
                description="Department routing directory, nodal officer mappings, and category ownership rules."
                phaseNote="Planned · Phase 2"
              />
            }
          />
          <Route
            path="/clusters"
            element={
              <PlaceholderPage
                title="Incident Clusters"
                description="Semantic similarity grouping of recurring historical grievances powered by multilingual embeddings and MongoDB Vector Search."
                phaseNote="Planned · Phase 3"
              />
            }
          />
          <Route
            path="/sla"
            element={
              <PlaceholderPage
                title="SLA Monitoring"
                description="Real-time resolution window tracking, breach alerts, and priority escalation queues."
                phaseNote="Planned · Phase 4"
              />
            }
          />
          <Route
            path="/ai-operations"
            element={
              <PlaceholderPage
                title="AI Operations"
                description="LangGraph orchestration traces, Gemini classification suggestions, and deterministic policy rule evaluation."
                phaseNote="Planned · Phase 3–4"
              />
            }
          />
          <Route
            path="/audit-logs"
            element={
              <PlaceholderPage
                title="Audit Logs"
                description="Immutable trail of policy evaluations, automated routing actions, and human officer interventions."
                phaseNote="Planned · Phase 4–5"
              />
            }
          />
          <Route
            path="/settings"
            element={
              <PlaceholderPage
                title="Workspace Settings"
                description="Configure default intake languages, notification preferences, and service endpoints."
                phaseNote="Planned · Phase 2+"
              />
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MainLayout>
    </BrowserRouter>
  )
}
