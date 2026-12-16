import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { MainLayout } from '../layouts/MainLayout'
import { AiOperationsPage } from '../pages/AiOperationsPage'
import { AuditLogsPage } from '../pages/AuditLogsPage'
import { DepartmentsPage } from '../pages/DepartmentsPage'
import { GrievancesPage } from '../pages/GrievancesPage'
import { HomePage } from '../pages/HomePage'
import { IncidentClustersPage } from '../pages/IncidentClustersPage'
import { LandingPage } from '../pages/LandingPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { SettingsPage } from '../pages/SettingsPage'
import { SlaMonitoringPage } from '../pages/SlaMonitoringPage'
import { SubmitGrievancePage } from '../pages/SubmitGrievancePage'

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public Landing & Citizen Intake */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/submit-grievance" element={<SubmitGrievancePage />} />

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
    </BrowserRouter>
  )
}
