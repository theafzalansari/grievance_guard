import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { MainLayout } from '../layouts/MainLayout'
import { LandingPage } from '../pages/LandingPage'

const AiOperationsPage = lazy(() =>
  import('../pages/AiOperationsPage').then((m) => ({ default: m.AiOperationsPage })),
)
const AuditLogsPage = lazy(() =>
  import('../pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })),
)
const DepartmentsPage = lazy(() =>
  import('../pages/DepartmentsPage').then((m) => ({ default: m.DepartmentsPage })),
)
const GrievancesPage = lazy(() =>
  import('../pages/GrievancesPage').then((m) => ({ default: m.GrievancesPage })),
)
const HomePage = lazy(() =>
  import('../pages/HomePage').then((m) => ({ default: m.HomePage })),
)
const IncidentClustersPage = lazy(() =>
  import('../pages/IncidentClustersPage').then((m) => ({ default: m.IncidentClustersPage })),
)
const NotFoundPage = lazy(() =>
  import('../pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
)
const SettingsPage = lazy(() =>
  import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const SlaMonitoringPage = lazy(() =>
  import('../pages/SlaMonitoringPage').then((m) => ({ default: m.SlaMonitoringPage })),
)
const SubmitGrievancePage = lazy(() =>
  import('../pages/SubmitGrievancePage').then((m) => ({ default: m.SubmitGrievancePage })),
)
const TrackGrievancePage = lazy(() =>
  import('../pages/TrackGrievancePage').then((m) => ({ default: m.TrackGrievancePage })),
)

function RouteFallback() {
  return (
    <div
      className="flex min-h-[240px] items-center justify-center type-body-sm"
      style={{ color: 'var(--color-muted)' }}
    >
      Loading workspace…
    </div>
  )
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Public Landing, Citizen Intake & Citizen Tracking */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/submit-grievance" element={<SubmitGrievancePage />} />
          <Route path="/track-grievance" element={<TrackGrievancePage />} />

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
                <GrievancesPage />
              </MainLayout>
            }
          />
          <Route
            path="/app/intake"
            element={
              <MainLayout>
                <SubmitGrievancePage embedded />
              </MainLayout>
            }
          />
          <Route
            path="/app/departments"
            element={
              <MainLayout>
                <DepartmentsPage />
              </MainLayout>
            }
          />
          <Route
            path="/app/clusters"
            element={
              <MainLayout>
                <IncidentClustersPage />
              </MainLayout>
            }
          />
          <Route
            path="/app/sla"
            element={
              <MainLayout>
                <SlaMonitoringPage />
              </MainLayout>
            }
          />
          <Route
            path="/app/ai-operations"
            element={
              <MainLayout>
                <AiOperationsPage />
              </MainLayout>
            }
          />
          <Route
            path="/app/audit-logs"
            element={
              <MainLayout>
                <AuditLogsPage />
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
      </Suspense>
    </BrowserRouter>
  )
}
