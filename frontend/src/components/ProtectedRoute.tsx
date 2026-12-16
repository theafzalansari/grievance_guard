import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import type { UserRole } from '../services/authService'
import { UnauthorizedPage } from '../pages/UnauthorizedPage'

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
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  if (!allowedRoles.includes(user.role)) {
    return <UnauthorizedPage />
  }

  return <>{children}</>
}
