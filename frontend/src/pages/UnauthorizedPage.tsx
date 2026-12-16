import { ShieldAlert } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { useAuth } from '../contexts/AuthContext'
import { getDefaultRouteForRole } from '../services/authService'

export function UnauthorizedPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="flex min-h-screen flex-col" style={{ backgroundColor: 'var(--color-canvas)' }}>
      <Navbar />
      <main className="flex-1 flex items-center" style={{ paddingTop: '112px', paddingBottom: 'var(--space-band)' }}>
        <Container>
          <div className="mx-auto max-w-md">
            <Card surface="canvas">
              <div className="flex items-center gap-2 mb-2">
                <ShieldAlert size={20} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                <h1 className="type-heading-lg m-0">Access Denied</h1>
              </div>
              <p className="type-body-sm m-0 mb-5" style={{ color: 'var(--color-muted)' }}>
                Your account ({user ? user.role : 'guest'}) does not have permission to view this
                workspace.
              </p>
              <div className="flex flex-wrap gap-3">
                {user ? (
                  <Button variant="primary" onClick={() => navigate(getDefaultRouteForRole(user.role))}>
                    Go to My Workspace
                  </Button>
                ) : (
                  <Button variant="primary" onClick={() => navigate('/login')}>
                    Sign In
                  </Button>
                )}
                {user && (
                  <Button
                    variant="secondary"
                    onClick={async () => {
                      await logout()
                      navigate('/login')
                    }}
                  >
                    Sign Out
                  </Button>
                )}
              </div>
            </Card>
          </div>
        </Container>
      </main>
      <Footer variant="compact" />
    </div>
  )
}
