import { selectThemedOptionByClick } from './themedSelectHelpers'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GrievanceAssignmentPanel } from '../components/GrievanceAssignmentPanel'
import { AuthProvider } from '../contexts/AuthContext'
import { LanguageProvider } from '../contexts/LanguageContext'
import { OfficerGisPage } from '../pages/OfficerGisPage'
import * as authService from '../services/authService'
import * as gisService from '../services/gisService'
import * as grievanceService from '../services/grievanceService'
import * as referenceService from '../services/referenceService'

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="leaflet-map">{children}</div>
  ),
  TileLayer: () => <div data-testid="leaflet-tiles" />,
  CircleMarker: ({
    children,
    eventHandlers,
  }: {
    children: React.ReactNode
    eventHandlers?: { click?: () => void }
  }) => (
    <button type="button" data-testid="hotspot-marker" onClick={() => eventHandlers?.click?.()}>
      {children}
    </button>
  ),
  Marker: ({
    children,
    eventHandlers,
  }: {
    children: React.ReactNode
    eventHandlers?: { click?: () => void }
  }) => (
    <button type="button" data-testid="hotspot-marker" onClick={() => eventHandlers?.click?.()}>
      {children}
    </button>
  ),
  Tooltip: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('../services/gisService')
vi.mock('../services/grievanceService')
vi.mock('../services/referenceService')

describe('GIS Hotspot Mapping & Officer Grievance Assignment', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('renders OfficerGisPage map, filters, mode switching, and hotspot detail selection', async () => {
    const hotspot: gisService.GisHotspotItem = {
      cluster_id: 'CLU-2026-000001',
      taluka: 'Bhokar',
      district: 'Nanded',
      latitude: 19.2185,
      longitude: 77.6694,
      is_approximate: true,
      location_precision_label: 'Approximate hotspot location — taluka-level data',
      category_id: 'C001',
      category: 'Water Supply',
      department_ids: ['D002'],
      cluster_status: 'active',
      total_grievances: 3,
      open_grievances: 2,
      resolved_grievances: 1,
      priority_distribution: { high: 2, medium: 1 },
      sla_distribution: { BREACHED: 1, ON_TRACK: 2 },
      priority_weight_score: 120,
      recurrence_count: 3,
      marker_weight: 2,
      latest_activity_at: '2026-12-20T06:00:00Z',
      grievance_ids: ['GG-2026-000801'],
    }
    vi.mocked(gisService.fetchGisHotspots).mockResolvedValue({
      visualization_mode: 'open_cases',
      scope_role: 'officer',
      scoped_department_id: null,
      summary: {
        total_hotspots: 1,
        mapped_hotspots: 1,
        unmapped_hotspots: 0,
        total_open_grievances: 2,
        total_resolved_grievances: 1,
      },
      hotspots: [hotspot],
      report_pins: [{ latitude: 19.223456, longitude: 77.66789, taluka: 'Bhokar', district: 'Nanded',
        area: 'Market Square', category: 'Water Supply', priority: 'high', grievance_id: 'GG-2026-000801' }],
      unmapped_hotspots: [],
    })
    vi.mocked(gisService.fetchGisHotspotDetail).mockResolvedValue({
      hotspot,
      grievances: [
        {
          grievance_id: 'GG-2026-000801',
          title: 'Bhokar pipeline leak',
          category: 'Water Supply',
          status: 'in_review',
          priority: 'high',
          priority_score: 64,
          sla_status: 'BREACHED',
          assigned_department: 'Water Supply Department',
          created_at: '2026-12-15T10:00:00Z',
        },
      ],
    })

    render(
      <MemoryRouter>
        <LanguageProvider>
          <OfficerGisPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByTestId('leaflet-map')).toBeTruthy())
    expect(screen.getAllByText('Approximate hotspot location — taluka-level data').length).toBeGreaterThan(0)

    expect(screen.getByRole('button', { name: 'Heatmap' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Markers' }))
    expect(screen.getByRole('button', { name: 'Markers' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Heatmap' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expand map' }))
    fireEvent.click(screen.getByRole('button', { name: 'Shrink map' }))
    // Switch visualization mode
    selectThemedOptionByClick(screen.getByLabelText('Visualization Mode'), 'priority_weighted')
    await waitFor(() =>
      expect(vi.mocked(gisService.fetchGisHotspots)).toHaveBeenLastCalledWith(
        expect.objectContaining({ visualization_mode: 'priority_weighted' }),
        expect.any(AbortSignal),
      ),
    )

    // Click hotspot marker -> detail panel updates
    fireEvent.click(screen.getByTestId('hotspot-marker'))
    await waitFor(() => expect(screen.getByText('Bhokar pipeline leak')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Issue pins (1)' }))
    fireEvent.click(screen.getByTestId('hotspot-marker'))
    expect(screen.getByText('19.223456, 77.667890')).toBeTruthy()
    const filter = screen.getByRole('searchbox')
    fireEvent.change(filter, { target: { value: 'another area' } })
    expect(screen.queryByTestId('hotspot-marker')).toBeNull()
    fireEvent.change(filter, { target: { value: 'MARKET' } })
    expect(screen.getByTestId('hotspot-marker')).toBeTruthy()
  })

  it('allows authorized officer to assign/reassign staff and renders assignment history', async () => {
    vi.spyOn(authService, 'fetchCurrentUser').mockResolvedValue({
      user_id: 'USR-OFF-1',
      full_name: 'Lead Officer',
      email: 'officer@example.gov.in',
      role: 'officer',
      is_active: true,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    })
    vi.mocked(referenceService.fetchDepartments).mockResolvedValue({
      items: [
        {
          department_id: 'D002',
          department_name: 'Water Supply Department',
          service_scope: 'Water',
          jurisdiction_type: 'District',
          jurisdiction_mapping: 'All',
          notes: null,
        },
      ],
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
    vi.mocked(grievanceService.fetchAssignableStaff).mockResolvedValue({
      items: [
        {
          user_id: 'USR-STAFF-B',
          full_name: 'Staff B',
          email: 'staff.b@example.gov.in',
          role: 'department_user',
          department_id: 'D002',
          department_name: 'Water Supply Department',
        },
      ],
      total: 1,
    })
    const baseGrievance: grievanceService.Grievance = {
      grievance_id: 'GG-2026-000850',
      title: 'Water valve leak',
      description: 'Leaking valve',
      language: 'English',
      category: 'Water Supply',
      department_id: 'D002',
      assigned_department: 'Water Supply Department',
      assigned_staff_user_id: 'USR-STAFF-A',
      assignment_history: [
        {
          previous_department_name: 'Unassigned',
          new_department_name: 'Water Supply Department',
          new_staff_name: 'Staff A',
          reason: 'Initial assignment',
          assigned_by_name: 'Lead Officer',
          timestamp: '2026-12-19T10:00:00Z',
        },
      ],
      location: { district: 'Nanded', taluka: 'Bhokar', village_or_city: 'Bhokar' },
      urgency: 'high',
      severity: 'high',
      affected_population: 100,
      status: 'in_review',
      is_sensitive: false,
      identity_hiding_required: false,
      auto_resolution_allowed: false,
      created_at: '2026-12-19T10:00:00Z',
      updated_at: '2026-12-19T10:00:00Z',
    }
    vi.mocked(grievanceService.assignOfficerGrievance).mockResolvedValue({
      ...baseGrievance,
      assigned_staff_user_id: 'USR-STAFF-B',
    })

    const onAssigned = vi.fn()
    render(
      <MemoryRouter>
        <LanguageProvider>
          <AuthProvider>
            <GrievanceAssignmentPanel grievance={baseGrievance} onAssigned={onAssigned} />
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('Assign or Reassign Grievance')).toBeTruthy(), {
      timeout: 5000,
    })
    expect(screen.getByText(/Initial assignment/)).toBeTruthy()

    await waitFor(() => expect(screen.getByLabelText('Officer / Staff')).toBeEnabled())
    selectThemedOptionByClick(screen.getByLabelText('Officer / Staff'), 'USR-STAFF-B')
    fireEvent.click(screen.getByRole('button', { name: 'Reassign Case' }))

    await waitFor(() =>
      expect(screen.getByText('Assignment saved and staff notified.')).toBeTruthy(),
    )
    expect(onAssigned).toHaveBeenCalled()
  })
})
