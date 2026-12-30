import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { findAreas, type AreaResult } from '../services/gisService'

export function PublicPlaceSearch({ onSelect }: { onSelect: (place: AreaResult) => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<AreaResult[]>([])
  const [busy, setBusy] = useState(false)
  const search = useRef<AbortController | null>(null)
  const [message, setMessage] = useState('')
  useEffect(() => () => search.current?.abort(), [])

  async function lookup() {
    search.current?.abort()
    const controller = new AbortController()
    search.current = controller
    setBusy(true)
    setResults([])
    setMessage('')
    try {
      const places = await findAreas(query.trim(), controller.signal)
      if (controller.signal.aborted) return
      setResults(places)
      if (!places.length) setMessage('No area found. Try including the district.')
    } catch {
      if (!controller.signal.aborted) setMessage('Search unavailable. Move the map or use your location.')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <>
    <div className="gg-site-row">
      <input aria-label="Public area or landmark" placeholder="Area or landmark, district" value={query} maxLength={100}
        onChange={e => { search.current?.abort(); setBusy(false); setResults([]); setQuery(e.target.value) }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!busy && query.trim().length >= 3) void lookup() } }} />
      <button type="button" disabled={busy || query.trim().length < 3} onClick={() => void lookup()}>
        <Search size={16} />{busy ? 'Searching…' : 'Search'}
      </button>
    </div>
    <small>Search sends only this place name to the Photon search provider. No personal details.</small>
    {results.map(place => <button key={[place.label, place.latitude, place.longitude].join()} type="button" onClick={() => {
      onSelect(place)
      setQuery('')
      setResults([])
    }}>{place.label}</button>)}
    {message && <div role="status">{message}</div>}
  </>
}
