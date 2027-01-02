import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState } from 'react'
import type { Map as LeafletMap } from 'leaflet'
import { MapContainer, TileLayer } from 'react-leaflet'
import { LocateFixed, MapPin } from 'lucide-react'
import { apiGet } from '../services/apiClient'
import { PublicPlaceSearch } from './PublicPlaceSearch'
import type { IssuePin } from '../services/gisService'

type Center = IssuePin & { district: string; taluka: string }
type Props = {
  district: string; taluka: string; pin?: IssuePin
  onChange: (pin?: IssuePin) => void
  onClose: () => void
}
const pair = (p: IssuePin): [number, number] => [p.latitude, p.longitude]
const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+(district|taluka)$/, '')

export default function IssueLocationPicker({ district, taluka, pin, onChange, onClose }: Props) {
  const [map, setMap] = useState<LeafletMap | null>(null)
  const [point, setPoint] = useState(pin)
  const [centerAttempt, setCenterAttempt] = useState(0)
  const [message, setMessage] = useState('')
  const [accuracy, setAccuracy] = useState<number>()
  const action = useRef(0)
  const moved = useRef(false)

  useEffect(() => {
    if (!map) return
    const controller = new AbortController()
    const read = () => {
      const { lat, lng } = map.getCenter().wrap()
      setPoint({ latitude: +lat.toFixed(6), longitude: +lng.toFixed(6) })
    }
    const manual = () => {
      moved.current = true
      action.current++
      setAccuracy(undefined)
      setMessage('')
    }
    map.on('moveend', read).on('dragstart', manual)
    const tap = (e: import('leaflet').LeafletMouseEvent) => {
      manual()
      map.setView(e.latlng, Math.max(map.getZoom(), 16), { animate: false })
    }
    map.on('click', tap)
    if (!pin) {
      void apiGet<Center[]>('/api/v1/gis/talukas', controller.signal).then(items => {
        if (controller.signal.aborted || moved.current) return
        const center = items.find(c => normalize(c.district) === normalize(district)
          && normalize(c.taluka) === normalize(taluka))
        if (center) map.setView(pair(center), 13, { animate: false })
        setMessage(center ? 'Approximate taluka center. Move the map to the issue.' : 'Search a public place or move the map to the issue.')
      }).catch(() => {
        if (!controller.signal.aborted && !moved.current) setMessage('Taluka center unavailable. Move the map or retry.')
      })
    }
    return () => {
      action.current++
      controller.abort()
      map.off('moveend', read).off('dragstart', manual).off('click', tap)
    }
  }, [map, district, taluka, pin, centerAttempt])

  function locate() {
    if (!navigator.geolocation) { setMessage('Location unavailable. Move the map instead.'); return }
    const request = ++action.current
    moved.current = true
    setMessage('Locating…')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request !== action.current) return
      setMessage('')
      setAccuracy(Math.ceil(coords.accuracy))
      map?.setView([coords.latitude, coords.longitude], 18, { animate: false })
    }, () => {
      if (request === action.current) setMessage('Location unavailable. Tap the map to choose a spot.')
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 })
  }

  return <section className="gg-site-picker" aria-label="Pin issue location">
    <strong>Pin the public issue site</strong>
    <p>Search by area or landmark, then tap the map or drag it under the pin. Avoid marking a private home.</p>
    <PublicPlaceSearch onSelect={place => {
      action.current++
      moved.current = true
      setAccuracy(undefined)
      map?.setView(pair(place), place.approximate ? 13 : 16, { animate: false })
      setMessage('Check the public issue site before confirming.')
    }} />
    <div className="relative isolate z-0 overflow-hidden rounded-xl" style={{height: 'clamp(270px, 42dvh, 430px)'}}>
      <MapContainer ref={setMap} center={pin ? pair(pin) : [19.2, 76]} zoom={pin ? 18 : 7}
        scrollWheelZoom={false} style={{height: '100%'}}>
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' />
      </MapContainer>
      <MapPin size={42} fill="var(--color-primary)" color="white" strokeWidth={1.6} aria-hidden
        style={{ position:'absolute', top:'50%', left:'50%', transform:'translate(-50%,-95%)', zIndex:500,
          filter:'drop-shadow(0 3px 3px #0006)', pointerEvents:'none' }} />
      <button type="button" onClick={locate} disabled={!map} style={{position:'absolute', bottom:28, right:12, zIndex:501}}>
        <LocateFixed size={17}/> Use my location
      </button>
    </div>
    <div role="status">{message} {message.startsWith('Taluka center unavailable') &&
      <button type="button" className="underline" onClick={() => { setMessage(''); setCenterAttempt(n => n + 1) }}>Retry</button>} {accuracy !== undefined && 'GPS accuracy ±' + accuracy + ' m'}</div>
    {point && <span className="tabular-nums">{point.latitude.toFixed(6)}, {point.longitude.toFixed(6)}</span>}
    <div className="gg-site-row">
      <button type="button" className="gg-site-confirm" disabled={!map || !point || map.getZoom() < 16}
        onClick={() => { if (point) { onChange(point); onClose() } }}>
        {map && map.getZoom() >= 16 ? 'Confirm issue location' : 'Zoom in to confirm'}
      </button>
      <button type="button" onClick={onClose}>Cancel</button>
    </div>
  </section>
}