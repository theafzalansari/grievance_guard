import { ArrowLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, SystemHealthCard } from '../components'

interface PlaceholderPageProps {
  title: string
  description: string
  phaseNote: string
  showSystemHealth?: boolean
}

export function PlaceholderPage({
  title,
  description,
  phaseNote,
  showSystemHealth = false,
}: PlaceholderPageProps) {
  const navigate = useNavigate()

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-col gap-3" style={{ maxWidth: '640px' }}>
          <span
            className="type-body-xs self-start px-2.5 py-0.5"
            style={{
              backgroundColor: 'var(--color-canvas)',
              border: '1px solid var(--color-hairline)',
              borderRadius: 'var(--radius-full)',
              color: 'var(--color-ink)',
              fontWeight: 600,
            }}
          >
            {phaseNote}
          </span>

          <h2 className="type-heading-xl">{title}</h2>
          <p className="type-body-md m-0" style={{ color: 'var(--color-muted)' }}>
            {description}
          </p>

          <div className="pt-2">
            <Button variant="secondary" onClick={() => navigate('/app/overview')}>
              <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
              Back to Overview
            </Button>
          </div>
        </div>
      </Card>

      {showSystemHealth && <SystemHealthCard />}
    </div>
  )
}
