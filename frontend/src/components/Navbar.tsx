import { ArrowRight, Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useOptionalAuth } from '../contexts/AuthContext'
import { getDefaultRouteForRole } from '../services/authService'
import { Button } from './Button'

const LANDING_LINKS = [
  { label: 'Overview', href: '#overview' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Features', href: '#features' },
  { label: 'Responsible AI', href: '#responsible-ai' },
] as const

interface NavbarProps {
  fixed?: boolean
}

export function Navbar({ fixed = false }: NavbarProps) {
  const navigate = useNavigate()
  const auth = useOptionalAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 12)
    }

    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <header
      className={`${fixed ? 'fixed left-0 right-0' : 'sticky'} top-3 sm:top-4 z-30 w-full pointer-events-none px-3 sm:px-6`}
    >
      <div
        className="mx-auto pointer-events-auto transition-all duration-200"
        style={{
          maxWidth: 'var(--container-max-width)',
          borderRadius: mobileMenuOpen ? '24px' : 'var(--radius-full)',
          backgroundColor: scrolled
            ? 'rgba(255, 255, 255, 0.88)'
            : 'rgba(255, 255, 255, 0.76)',
          backdropFilter: 'blur(20px) saturate(180%)',
          WebkitBackdropFilter: 'blur(20px) saturate(180%)',
          border: scrolled
            ? '1px solid rgba(210, 210, 215, 0.85)'
            : '1px solid rgba(255, 255, 255, 0.72)',
          boxShadow: scrolled
            ? '0 8px 28px rgba(0, 0, 0, 0.08), 0 1px 4px rgba(0, 0, 0, 0.04)'
            : '0 4px 20px rgba(0, 0, 0, 0.05), 0 1px 3px rgba(0, 0, 0, 0.03)',
        }}
      >
        <nav
          aria-label="Primary"
          className="flex items-center justify-between gap-4 px-4 sm:px-6 py-2"
          style={{ minHeight: '56px' }}
        >
          {/* Left: Original Logo */}
          <Link
            to="/"
            className="inline-flex items-center no-underline hover:no-underline shrink-0"
            style={{ minHeight: 'var(--target-min-height)' }}
          >
            <img
              src="/images/grievanceguard-logo.svg"
              alt="GrievanceGuard"
              height={30}
              style={{ height: '30px', width: 'auto' }}
            />
          </Link>

          {/* Center: Product Navigation Links */}
          <div className="hidden md:flex items-center gap-6 lg:gap-8">
            {LANDING_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="inline-flex items-center type-body-sm no-underline hover:no-underline transition-opacity hover:opacity-70"
                style={{
                  minHeight: 'var(--target-min-height)',
                  color: 'var(--color-ink)',
                  fontWeight: 500,
                }}
              >
                {link.label}
              </a>
            ))}
          </div>

          {/* Right: Track Grievance, Explore Platform CTA & Mobile Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/track-grievance"
              className="hidden sm:inline-flex items-center type-body-sm px-3 no-underline hover:no-underline transition-opacity hover:opacity-70"
              style={{
                minHeight: 'var(--target-min-height)',
                color: 'var(--color-ink)',
                fontWeight: 500,
              }}
            >
              Track Grievance
            </Link>
            <Button
              variant="primary"
              onClick={() =>
                navigate(auth?.user ? getDefaultRouteForRole(auth.user.role) : '/login')
              }
              className="hidden sm:inline-flex"
            >
              <span>{auth?.user ? 'My Workspace' : 'Sign In'}</span>
              <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </Button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              className="inline-flex md:hidden items-center justify-center cursor-pointer transition-colors"
              style={{
                minWidth: 'var(--target-min-height)',
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-full)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'rgba(255, 255, 255, 0.9)',
                color: 'var(--color-ink)',
              }}
            >
              {mobileMenuOpen ? (
                <X size={18} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Menu size={18} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </nav>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div
            className="md:hidden px-4 pb-4 pt-2 flex flex-col gap-1"
            style={{ borderTop: '1px solid var(--color-hairline)' }}
          >
            {LANDING_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center px-3 type-body-md no-underline rounded-xl transition-colors"
                style={{
                  minHeight: 'var(--target-min-height)',
                  color: 'var(--color-ink)',
                }}
              >
                {link.label}
              </a>
            ))}
            <div className="pt-2">
              <Button
                variant="primary"
                className="w-full"
                onClick={() => {
                  setMobileMenuOpen(false)
                  navigate('/app/overview')
                }}
              >
                <span>Explore Platform</span>
                <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </header>
  )
}
