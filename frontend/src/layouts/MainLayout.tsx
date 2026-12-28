import type { ReactNode } from 'react'
import { Container, DashboardHeader, Footer, Sidebar } from '../components'
import { StaffCopilot } from '../components/StaffCopilot'
import { useSidebarCollapsed } from '../hooks/useSidebarCollapsed'
import { useState } from 'react'

interface MainLayoutProps {
  children: ReactNode
}

export function MainLayout({ children }: MainLayoutProps) {
  const [sidebarCollapsed, toggleSidebarCollapsed] = useSidebarCollapsed()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <div
      className="flex min-h-screen lg:h-screen lg:overflow-hidden"
      style={{ backgroundColor: 'var(--color-canvas)' }}
    >
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onToggleCollapse={toggleSidebarCollapsed}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:overflow-y-auto">
        <DashboardHeader onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        <main
          className="flex-1 min-w-0"
          style={{
            paddingTop: 'var(--space-xxl)',
            paddingBottom: 'var(--space-band)',
          }}
        >
          <Container>
            <div className="gg-animate-enter min-w-0">{children}</div>
          </Container>
        </main>

        <Footer variant="compact" />
      </div>
      <StaffCopilot />
    </div>
  )
}
