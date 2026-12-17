import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { UnauthorizedPage } from '../pages/UnauthorizedPage'
import type { UserRole } from '../services/authService'

interface ProtectedRouteProps {
  allowedRoles: readonly UserRole[]
  children: ReactNode
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { user, status } = useAuth()
  const { t } = useLanguage()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div
        className="flex min-h-screen items-center justify-center type-body-sm"
        style={{ backgroundColor: 'var(--color-canvas)', color: 'var(--color-muted)' }}
      >
        {t('common.verifyingSession')}
      </div>
    )
  }

  if (status === 'unauthenticated' || !user) {
    const loginPath = location.pathname.startsWith('/citizen')
      ? '/citizen/login'
      : location.pathname.startsWith('/app/admin') || location.pathname.startsWith('/app/settings')
        ? '/admin/login'
        : location.pathname.startsWith('/app') || location.pathname.startsWith('/department')
          ? '/staff/login'
          : '/login'
    return <Navigate to={loginPath} state={{ from: location.pathname }} replace />
  }

  if (!allowedRoles.includes(user.role)) {
    return <UnauthorizedPage />
  }

  return <>{children}</>
}
