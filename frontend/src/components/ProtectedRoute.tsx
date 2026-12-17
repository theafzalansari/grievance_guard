import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { UnauthorizedPage } from '../pages/UnauthorizedPage'
import type { UserRole } from '../services/authService'

interface ProtectedRouteProps {
  allowedRoles: readonly UserRole[]
  children: ReactNode
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { user, status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div
        className="flex min-h-screen items-center justify-center type-body-sm"
        style={{ backgroundColor: 'var(--color-canvas)', color: 'var(--color-muted)' }}
      >
        Verifying session…
      </div>
    )
  }

  if (status === 'unauthenticated' || !user) {
    const loginPath = location.pathname.startsWith('/citizen')
      ? '/citizen/login'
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
