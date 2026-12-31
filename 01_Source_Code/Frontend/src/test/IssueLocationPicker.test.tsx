import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import IssueLocationPicker from '../components/IssueLocationPicker'
import { apiGet } from '../services/apiClient'

vi.mock('../services/apiClient', () => ({ apiGet: vi.fn() }))
vi.mock('react-leaflet', async () => {
  const { useImperativeHandle } = await import('react')
  return {
    TileLayer: () => null,
    MapContainer({ ref }: { ref: React.Ref<unknown> }) {
      useImperativeHandle(ref, () => {
        let coords = [19, 77]
        let level = 7
        const events = new Map()
        return {
          on(name: string, handler: () => void) { events.set(name, handler); return this },
          off(name: string) { events.delete(name); return this },
          getCenter: () => ({ wrap: () => ({ lat: coords[0], lng: coords[1] }) }),
          getZoom: () => level,
          setView(point: number[], zoom: number) {
            coords = point
            level = zoom
            events.get('moveend')?.()
          },
        }
      }, [])
      return <div>Map</div>
    },
  }
})

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

it('starts at an approximate taluka and only saves the explicitly confirmed area pin', async () => {
  const save = vi.fn()
  vi.mocked(apiGet).mockResolvedValueOnce([{ district: 'Pune', taluka: 'Haveli', latitude: 18.52, longitude: 73.85 }])
    .mockResolvedValueOnce([{ label: 'Market Square', latitude: 18.51895, longitude: 73.86123 }])
  render(<IssueLocationPicker district="Pune" taluka="haveli" onChange={save} onClose={vi.fn()} />)
  expect(await screen.findByText('18.520000, 73.850000')).toBeTruthy()
  expect(screen.getByText('Zoom in to confirm')).toBeDisabled()
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Market Square' } })
  expect(apiGet).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Search'))
  fireEvent.click(await screen.findByText('Market Square'))
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Confirm issue location'))
  expect(save).toHaveBeenCalledWith({ latitude: 18.51895, longitude: 73.86123 })
})

it('requests GPS only after clicking and reports accuracy before saving', async () => {
  const gps = vi.fn(cb => cb({ coords: { latitude: 19.12, longitude: 77.45, accuracy: 12 } }))
  vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: gps } })
  vi.mocked(apiGet).mockResolvedValue([])
  const save = vi.fn()
  render(<IssueLocationPicker district="" taluka="" onChange={save} onClose={vi.fn()} />)
  await waitFor(() => expect(screen.getByText('Use my location')).toBeEnabled())
  expect(gps).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Use my location'))
  expect(await screen.findByText(/GPS accuracy ±12 m/)).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
})