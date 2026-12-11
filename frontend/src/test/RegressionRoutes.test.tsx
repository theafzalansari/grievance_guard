import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MainLayout } from '../layouts/MainLayout'
import { GrievancesPage } from '../pages/GrievancesPage'
import { HomePage } from '../pages/HomePage'
import * as grievanceService from '../services/grievanceService'

describe('Officer Dashboard & GrievancesPage Regressions', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders existing officer dashboard overview', () => {
    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <Routes>
          <Route
            path="/app/overview"
            element={
              <MainLayout>
                <HomePage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Officer Redressal Workspace' })).toBeInTheDocument()
    expect(screen.getByText('No grievances recorded yet')).toBeInTheDocument()
  })

  it('renders existing GrievancesPage with API integration', async () => {
    vi.spyOn(grievanceService, 'fetchGrievances').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 10,
      total_pages: 0,
    })

    render(
      <MemoryRouter initialEntries={['/app/grievances']}>
        <Routes>
          <Route
            path="/app/grievances"
            element={
              <MainLayout>
                <GrievancesPage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('No grievances found')).toBeInTheDocument()
    })
  })
})
