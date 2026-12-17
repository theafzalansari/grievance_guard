import { ArrowRight, Building2, ShieldCheck, User } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { useLanguage } from '../contexts/LanguageContext'

export function PortalSelectionPage() {
  const navigate = useNavigate()
  const { t } = useLanguage()

  return (
    <div className="flex min-h-screen flex-col" style={{ backgroundColor: 'var(--color-canvas)' }}>
      <Navbar />

      <main className="flex-1 flex items-center" style={{ paddingTop: '112px', paddingBottom: 'var(--space-band)' }}>
        <Container>
          <div className="mx-auto max-w-4xl">
            <div className="text-center mb-10">
              <p className="type-body-xs m-0 mb-2" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                GrievanceGuard Access
              </p>
              <h1 className="type-heading-xl m-0">{t('portal.title')}</h1>
              <p className="type-body-md m-0 mt-3 mx-auto max-w-2xl" style={{ color: 'var(--color-muted)' }}>
                {t('portal.subtitle')}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Citizen Portal */}
              <Card surface="canvas">
                <div className="flex flex-col h-full justify-between gap-6">
                  <div>
                    <div
                      className="inline-flex items-center justify-center mb-4"
                      style={{
                        width: '44px',
                        height: '44px',
                        borderRadius: 'var(--radius-xs)',
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-hairline)',
                        color: 'var(--color-primary)',
                      }}
                    >
                      <User size={20} strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h2 className="type-heading-md m-0">{t('portal.citizenTitle')}</h2>
                    <p className="type-body-sm m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
                      {t('portal.citizenDesc')}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <Button variant="primary" onClick={() => navigate('/citizen/login')} className="w-full">
                      <span>{t('portal.citizenBtn')}</span>
                      <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                    <Button variant="secondary" onClick={() => navigate('/register')} className="w-full">
                      <span>{t('portal.citizenRegisterBtn')}</span>
                    </Button>
                  </div>
                </div>
              </Card>

              {/* Staff Portal */}
              <Card surface="canvas">
                <div className="flex flex-col h-full justify-between gap-6">
                  <div>
                    <div
                      className="inline-flex items-center justify-center mb-4"
                      style={{
                        width: '44px',
                        height: '44px',
                        borderRadius: 'var(--radius-xs)',
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-hairline)',
                        color: 'var(--color-primary)',
                      }}
                    >
                      <Building2 size={20} strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h2 className="type-heading-md m-0">{t('portal.staffTitle')}</h2>
                    <p className="type-body-sm m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
                      {t('portal.staffDesc')}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <Button variant="primary" onClick={() => navigate('/staff/login')} className="w-full">
                      <span>{t('portal.staffBtn')}</span>
                      <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                    <p className="type-body-xs m-0 inline-flex items-center gap-1.5" style={{ color: 'var(--color-muted)' }}>
                      <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                      <span>{t('auth.noStaffReg')}</span>
                    </p>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </Container>
      </main>

      <Footer variant="compact" />
    </div>
  )
}
