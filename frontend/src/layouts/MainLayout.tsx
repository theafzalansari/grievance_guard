import { useState, type ReactNode } from 'react'
import { Container, DashboardHeader, Footer, Sidebar } from '../components'
import { useHealthCheck } from '../hooks/useHealthCheck'

interface MainLayoutProps {
  children: ReactNode
}

export function MainLayout({ children }: MainLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const health = useHealthCheck()

  return (
    <div
      className="flex min-h-screen"
      style={{ backgroundColor: 'var(--color-canvas)' }}
    >
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardHeader
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          health={health}
        />

        <main
          className="flex-1"
          style={{
            paddingTop: 'var(--space-xxl)',
            paddingBottom: 'var(--space-band)',
          }}
        >
          <Container>{children}</Container>
        </main>

        <Footer />
      </div>
    </div>
  )
}
