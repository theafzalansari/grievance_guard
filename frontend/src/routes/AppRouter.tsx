import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  Clock,
  FileText,
  LayoutDashboard,
  MapPin,
  MessageSquarePlus,
  Mic,
  Search,
  User,
  Users,
} from 'lucide-react'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { useLanguage } from '../contexts/LanguageContext'
import { MainLayout } from '../layouts/MainLayout'
import { RoleShellLayout, type RoleNavItem } from '../layouts/RoleShellLayout'
import { LandingPage } from '../pages/LandingPage'

const AdminOverviewPage = lazy(() =>
  import('../pages/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage })),
)
const AdminGrievancesPage = lazy(() =>
  import('../pages/admin/AdminGrievancesPage').then((m) => ({ default: m.AdminGrievancesPage })),
)
const AdminDepartmentsPage = lazy(() =>
  import('../pages/admin/AdminDepartmentsPage').then((m) => ({ default: m.AdminDepartmentsPage })),
)
const AdminDepartmentDetailPage = lazy(() =>
  import('../pages/admin/AdminDepartmentDetailPage').then((m) => ({ default: m.AdminDepartmentDetailPage })),
)
const AdminOfficersPage = lazy(() =>
  import('../pages/admin/AdminOfficersPage').then((m) => ({ default: m.AdminOfficersPage })),
)
const AdminOfficerDetailPage = lazy(() =>
  import('../pages/admin/AdminOfficerDetailPage').then((m) => ({ default: m.AdminOfficerDetailPage })),
)
const AdminActivityPage = lazy(() =>
  import('../pages/admin/AdminActivityPage').then((m) => ({ default: m.AdminActivityPage })),
)
const AdminIncidentMapPage = lazy(() =>
  import('../pages/admin/AdminIncidentMapPage').then((m) => ({ default: m.AdminIncidentMapPage })),
)
const PortalSelectionPage = lazy(() =>
  import('../pages/PortalSelectionPage').then((m) => ({ default: m.PortalSelectionPage })),
)
const CitizenLoginPage = lazy(() =>
  import('../pages/CitizenLoginPage').then((m) => ({ default: m.CitizenLoginPage })),
)
const StaffLoginPage = lazy(() =>
  import('../pages/StaffLoginPage').then((m) => ({ default: m.StaffLoginPage })),
)
const AdminLoginPage = lazy(() =>
  import('../pages/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })),
)
const ForgotPasswordPage = lazy(() =>
  import('../pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
)
const ResetPasswordPage = lazy(() =>
  import('../pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
)
import { RegistrationTheme } from '../contexts/ThemeContext'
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
const CitizenTrackPage = lazy(() =>
  import('../pages/citizen/CitizenTrackPage').then((m) => ({ default: m.CitizenTrackPage })),
)
const CitizenVoiceCompanionPage = lazy(() =>
  import('../pages/citizen/CitizenVoiceCompanionPage').then((m) => ({
    default: m.CitizenVoiceCompanionPage,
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
const DepartmentSlaPage = lazy(() =>
  import('../pages/department/DepartmentSlaPage').then((m) => ({
    default: m.DepartmentSlaPage,
  })),
)
const DepartmentActivityPage = lazy(() =>
  import('../pages/department/DepartmentActivityPage').then((m) => ({
    default: m.DepartmentActivityPage,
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
const OfficerGisPage = lazy(() =>
  import('../pages/OfficerGisPage').then((m) => ({ default: m.OfficerGisPage })),
)
const DepartmentGisPage = lazy(() =>
  import('../pages/department/DepartmentGisPage').then((m) => ({ default: m.DepartmentGisPage })),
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
  const { t } = useLanguage()

  const citizenNav: readonly RoleNavItem[] = [
    { label: t('sidebar.overview'), path: '/citizen/overview', icon: <LayoutDashboard size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.myGrievances'), path: '/citizen/my-grievances', icon: <FileText size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.submitGrievance'), path: '/citizen/submit', icon: <MessageSquarePlus size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.voiceCompanion'), path: '/citizen/voice-companion', icon: <Mic size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.trackGrievance'), path: '/citizen/track', icon: <Search size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.notifications'), path: '/citizen/notifications', icon: <Bell size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.profile'), path: '/citizen/profile', icon: <User size={17} strokeWidth={1.75} /> },
  ]

  const departmentNav: readonly RoleNavItem[] = [
    { label: t('sidebar.overview'), path: '/department/overview', icon: <Building2 size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.deptGrievances'), path: '/department/grievances', icon: <FileText size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.slaMonitoring'), path: '/department/sla', icon: <Clock size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.deptActivity'), path: '/department/activity', icon: <Activity size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.deptTeam'), path: '/department/team', icon: <Users size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.deptReports'), path: '/department/reports', icon: <BarChart3 size={17} strokeWidth={1.75} /> },
    { label: t('gis.navLabel'), path: '/department/gis', icon: <MapPin size={17} strokeWidth={1.75} /> },
    { label: t('sidebar.profile'), path: '/department/profile', icon: <User size={17} strokeWidth={1.75} /> },
  ]

  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Public Landing, Portal Selection, Auth & Citizen Intake/Tracking */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<PortalSelectionPage />} />
          <Route path="/portals" element={<PortalSelectionPage />} />
          <Route path="/citizen/login" element={<CitizenLoginPage />} />
          <Route path="/staff/login" element={<StaffLoginPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/register" element={<RegistrationTheme><RegisterPage /></RegistrationTheme>} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />
          <Route path="/submit-grievance" element={<SubmitGrievancePage />} />
          <Route path="/track-grievance" element={<TrackGrievancePage />} />

          {/* Authenticated Citizen Dashboard */}
          <Route path="/citizen" element={<Navigate to="/citizen/overview" replace />} />
          <Route
            path="/citizen/overview"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="Citizen Portal" subtitle="Track your submitted grievances" navItems={citizenNav}>
                  <CitizenOverviewPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/citizen/my-grievances"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="My Grievances" subtitle="Search and inspect your complaints" navItems={citizenNav}>
                  <CitizenGrievancesPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/citizen/submit"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="Submit Grievance" subtitle="Multilingual AI-assisted intake" navItems={citizenNav}>
                  <SubmitGrievancePage embedded />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/citizen/voice-companion"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="Voice Companion" subtitle="Speak or type in Marathi, Hindi, or English" navItems={citizenNav}>
                  <CitizenVoiceCompanionPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/citizen/track"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="Track Grievance" subtitle="Check live status and SLA timeline" navItems={citizenNav}>
                  <CitizenTrackPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/citizen/notifications"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="Notifications" subtitle="Status and resolution updates" navItems={citizenNav}>
                  <CitizenNotificationsPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/citizen/profile"
            element={
              <ProtectedRoute allowedRoles={['citizen']}>
                <RoleShellLayout title="Profile" subtitle="Manage your citizen account" navItems={citizenNav}>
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
                <RoleShellLayout title="Department Workspace" subtitle="Scoped workload and SLA queue" navItems={departmentNav}>
                  <DepartmentOverviewPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/grievances"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Department Grievances" subtitle="Assign staff and record resolution notes" navItems={departmentNav}>
                  <DepartmentGrievancesPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/sla"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Department SLA Monitoring" subtitle="Deadlines scoped to your department" navItems={departmentNav}>
                  <DepartmentSlaPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/gis"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title={t('gis.departmentTitle')} subtitle={t('gis.departmentSubtitle')} navItems={departmentNav}>
                  <DepartmentGisPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/activity"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Department Activity" subtitle="Department-scoped audit events" navItems={departmentNav}>
                  <DepartmentActivityPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/team"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Department Team" subtitle="Active department staff directory" navItems={departmentNav}>
                  <DepartmentTeamPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/reports"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Department Reports" subtitle="Volume, SLA compliance, and categories" navItems={departmentNav}>
                  <DepartmentReportsPage />
                </RoleShellLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/department/profile"
            element={
              <ProtectedRoute allowedRoles={['department_user', 'admin']}>
                <RoleShellLayout title="Profile" subtitle="Department account details" navItems={departmentNav}>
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
              <ProtectedRoute allowedRoles={['admin', 'officer']}>
                <MainLayout>
                  <SettingsPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/gis"
            element={
              <ProtectedRoute allowedRoles={['officer', 'admin']}>
                <MainLayout>
                  <OfficerGisPage />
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
          <Route
            path="/app/admin/overview"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <MainLayout>
                  <AdminOverviewPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/admin/grievances"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <MainLayout>
                  <AdminGrievancesPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/admin/departments"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <MainLayout>
                  <AdminDepartmentsPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/admin/departments/:departmentId"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <MainLayout>
                  <AdminDepartmentDetailPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/admin/officers"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <MainLayout>
                  <AdminOfficersPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/admin/officers/:userId"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <MainLayout>
                  <AdminOfficerDetailPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/admin/activity"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <MainLayout>
                  <AdminActivityPage />
                </MainLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/admin/incident-map"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <MainLayout>
                  <AdminIncidentMapPage />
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
