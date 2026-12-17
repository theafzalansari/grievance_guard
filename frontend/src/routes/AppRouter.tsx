import {
  BarChart3,
  Bell,
  Building2,
  FileText,
  LayoutDashboard,
  MessageSquarePlus,
  User,
  Users,
} from 'lucide-react'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { MainLayout } from '../layouts/MainLayout'
import { RoleShellLayout, type RoleNavItem } from '../layouts/RoleShellLayout'
import { LandingPage } from '../pages/LandingPage'

const LoginPage = lazy(() =>
  import('../pages/LoginPage').then((m) => ({ default: m.LoginPage })),
)
const ForgotPasswordPage = lazy(() =>
  import('../pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
)
const ResetPasswordPage = lazy(() =>
  import('../pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
)
const RegisterPage = lazy(() =>
  import('../pages/RegisterPage').then((m) => ({ default: m.RegisterPage })),
)
const UnauthorizedPage = lazy(() =>
  import('../pages/UnauthorizedPage').then((m) => ({ default: m.UnauthorizedPage })),
)
const AdminUsersPage = lazy(() =>
  import('../pages/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })),
)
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

// Citizen Dashboard
const CitizenOverviewPage = lazy(() =>
  import('../pages/citizen/CitizenOverviewPage').then((m) => ({ default: m.CitizenOverviewPage })),
)
const CitizenGrievancesPage = lazy(() =>
  import('../pages/citizen/CitizenGrievancesPage').then((m) => ({
    default: m.CitizenGrievancesPage,
  })),
)
const CitizenNotificationsPage = lazy(() =>
  import('../pages/citizen/CitizenNotificationsPage').then((m) => ({
    default: m.CitizenNotificationsPage,
  })),
)
const RoleProfilePage = lazy(() =>
  import('../pages/citizen/RoleProfilePage').then((m) => ({ default: m.RoleProfilePage })),
)

// Department Dashboard
const DepartmentOverviewPage = lazy(() =>
  import('../pages/department/DepartmentOverviewPage').then((m) => ({
    default: m.DepartmentOverviewPage,
  })),
)
const DepartmentGrievancesPage = lazy(() =>
  import('../pages/department/DepartmentGrievancesPage').then((m) => ({
    default: m.DepartmentGrievancesPage,
  })),
)
const DepartmentTeamPage = lazy(() =>
  import('../pages/department/DepartmentTeamPage').then((m) => ({
    default: m.DepartmentTeamPage,
  })),
)
const DepartmentReportsPage = lazy(() =>
  import('../pages/department/DepartmentReportsPage').then((m) => ({
    default: m.DepartmentReportsPage,
  })),
)

const CITIZEN_NAV: readonly RoleNavItem[] = [
  { label: 'Overview', path: '/citizen/overview', icon: <LayoutDashboard size={17} strokeWidth={1.75} /> },
  { label: 'My Grievances', path: '/citizen/my-grievances', icon: <FileText size={17} strokeWidth={1.75} /> },
  { label: 'Submit Grievance', path: '/citizen/submit', icon: <MessageSquarePlus size={17} strokeWidth={1.75} /> },
  { label: 'Notifications', path: '/citizen/notifications', icon: <Bell size={17} strokeWidth={1.75} /> },
  { label: 'Profile', path: '/citizen/profile', icon: <User size={17} strokeWidth={1.75} /> },
]

const DEPARTMENT_NAV: readonly RoleNavItem[] = [
  { label: 'Overview', path: '/department/overview', icon: <Building2 size={17} strokeWidth={1.75} /> },
  { label: 'Grievances', path: '/department/grievances', icon: <FileText size={17} strokeWidth={1.75} /> },
  { label: 'Team', path: '/department/team', icon: <Users size={17} strokeWidth={1.75} /> },
  { label: 'Reports', path: '/department/reports', icon: <BarChart3 size={17} strokeWidth={1.75} /> },
  { label: 'Profile', path: '/department/profile', icon: <User size={17} strokeWidth={1.75} /> },
]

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
          {/* Public Landing, Auth & Citizen Intake/Tracking */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />
          <Route path="/submit-grievance" element={<SubmitGrievancePage />} />
          <Route path="/track-grievance" element={<TrackGrievancePage />} />

          {/* Authenticated Citizen Dashboard */}
          <Route path="/citizen" element={<Navigate to="/citizen/overview" replace />} />
          <Route
            path="/citizen/overview"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="Citizen Portal" subtitle="Track your submitted grievances" navItems={CITIZEN_NAV}>
                  <CitizenOverviewPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/citizen/my-grievances"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="My Grievances" subtitle="Search and inspect your complaints" navItems={CITIZEN_NAV}>
                  <CitizenGrievancesPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/citizen/submit"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="Submit Grievance" subtitle="Multilingual AI-assisted intake" navItems={CITIZEN_NAV}>
                  <SubmitGrievancePage embedded />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/citizen/notifications"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="Notifications" subtitle="Status and resolution updates" navItems={CITIZEN_NAV}>
                  <CitizenNotificationsPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/citizen/profile"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="Profile" subtitle="Manage your citizen account" navItems={CITIZEN_NAV}>
                  <RoleProfilePage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />

          {/* Authenticated Department Dashboard */}
          <Route path="/department" element={<Navigate to="/department/overview" replace />} />
          <Route
            path="/department/overview"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Department Workspace" subtitle="Scoped workload and SLA queue" navItems={DEPARTMENT_NAV}>
                  <DepartmentOverviewPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/grievances"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Department Grievances" subtitle="Assign staff and record resolution notes" navItems={DEPARTMENT_NAV}>
                  <DepartmentGrievancesPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/team"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Department Team" subtitle="Active department staff directory" navItems={DEPARTMENT_NAV}>
                  <DepartmentTeamPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/reports"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Department Reports" subtitle="Volume, SLA compliance, and categories" navItems={DEPARTMENT_NAV}>
                  <DepartmentReportsPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/profile"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Profile" subtitle="Department account details" navItems={DEPARTMENT_NAV}>
                  <RoleProfilePage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />

          {/* Redirect /app to /app/overview */}
          <Route path="/app" element={<Navigate to="/app/overview" replace />} />

          {/* Protected Officer & Admin Dashboard Shell */}
          <Route
            path="/app/overview"
            element={
              <ProtectedRoute allowedRoles={['officer', 'admin']}>
                <MainLayout>
                  <HomePage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/grievances"
            element={
              <ProtectedRoute allowedRoles={['officer', 'admin']}>
                <MainLayout>
                  <GrievancesPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/intake"
            element={
              <ProtectedRoute allowedRoles={['officer', 'admin']}>
                <MainLayout>
                  <SubmitGrievancePage embedded />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/departments"
            element={
              <ProtectedRoute allowedRoles={['officer', 'admin']}>
                <MainLayout>
                  <DepartmentsPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/clusters"
            element={
              <ProtectedRoute allowedRoles={['officer', 'admin']}>
                <MainLayout>
                  <IncidentClustersPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/sla"
            element={
              <ProtectedRoute allowedRoles={['officer', 'admin']}>
                <MainLayout>
                  <SlaMonitoringPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/ai-operations"
            element={
              <ProtectedRoute allowedRoles={['officer', 'admin']}>
                <MainLayout>
                  <AiOperationsPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/audit-logs"
            element={
              <ProtectedRoute allowedRoles={['officer', 'admin']}>
                <MainLayout>
                  <AuditLogsPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/settings"
            element={
              <ProtectedRoute allowedRoles={['officer', 'admin']}>
                <MainLayout>
                  <SettingsPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/admin/users"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <MainLayout>
                  <AdminUsersPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
