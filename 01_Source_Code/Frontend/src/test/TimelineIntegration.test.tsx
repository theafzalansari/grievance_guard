import { render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { GlassBoxCaseCard } from '../components/GlassBoxCaseCard'
import { LanguageProvider } from '../contexts/LanguageContext'
// Captured from the offline signed-intake test's FastAPI explainability response.
import card from './syntheticCaseCard.json'

afterEach(() => {
  localStorage.removeItem('gg_ui_language_v1')
  vi.unstubAllGlobals()
})

it.each([
  ['en', 'AI Decision Timeline', 'Recorded events · oldest first'],
  ['hi', 'AI निर्णय क्रम', 'दर्ज घटनाएँ · पुरानी पहले'],
  ['mr', 'AI निर्णय क्रम', 'नोंदवलेल्या घटना · जुन्या आधी'],
])('renders the backend audit stream in %s', async (language, label, caption) => {
  localStorage.setItem('gg_ui_language_v1', language)
  const request = vi.fn(async () => Response.json(card))
  vi.stubGlobal('fetch', request)
  render(<LanguageProvider><GlassBoxCaseCard grievanceId={card.grievance_id} /></LanguageProvider>)
  const entry = await screen.findByText('AI INTAKE CLASSIFIED')
  const section = entry.closest('section')!
  expect(section).toHaveAttribute('aria-label', label)
  expect(request).toHaveBeenCalledWith(
    expect.stringContaining('/grievances/' + card.grievance_id + '/explainability'),
    expect.objectContaining({ credentials: 'include' }),
  )
  expect(section).toHaveTextContent(caption)
  const rows = within(section).getAllByRole('listitem')
  expect(rows).toHaveLength(card.observability.audit_timeline.length)
  const times = rows.map(row => Date.parse(row.querySelector('time')!.dateTime))
  expect(times).toEqual([...times].sort((a, b) => a - b))
  expect(entry.closest('details')).toHaveTextContent('test-provider-model')
  expect(within(section).getByText('SLA PREDICTED')).toBeInTheDocument()
  expect(within(section).getByText('DUPLICATE CHECK')).toBeInTheDocument()
  expect(section).not.toHaveTextContent('undefined')
})
