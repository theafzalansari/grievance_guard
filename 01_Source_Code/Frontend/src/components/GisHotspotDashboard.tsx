import { PublicPlaceSearch } from './PublicPlaceSearch'
import { ThemedSelect } from './ThemedSelect'
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { attachHeat } from './gisHeat'
import { AlertCircle, CheckCircle2, Layers, MapPin, RefreshCw, Flame, Maximize2, Minimize2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, Marker, TileLayer, Tooltip } from 'react-leaflet'
import { useNavigate } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext'
import {
  fetchGisHotspotDetail,
  fetchGisHotspots,
  type GisHotspotDetailResponse,
  type ReportPin,
  type AreaResult,
  type GisHotspotItem,
  type GisHotspotListResponse,
  type GisVisualizationMode,
} from '../services/gisService'
import { Button } from './Button'
import { Card } from './Card'
import { KpiCard } from './KpiCard'
import { NumberTicker } from './animated/NumberTicker'

interface GisHotspotDashboardProps {
  scope: 'officer' | 'department'
  title: string
  subtitle: string
}

const NANDED_CENTER: [number, number] = [19.1383, 77.521]

type PriorityLevel = 'critical' | 'high' | 'medium' | 'low'

const PRIORITY_MARKER_STYLES: Record<PriorityLevel, { color: string; label: string }> = {
  critical: { color: 'var(--priority-critical)', label: 'Critical' },
  high: { color: 'var(--priority-high)', label: 'High' },
  medium: { color: 'var(--priority-medium)', label: 'Medium' },
  low: { color: 'var(--priority-low)', label: 'Low' },
}

function hotspotPriority(hotspot: GisHotspotItem): PriorityLevel {
  const explicitPriority = (hotspot as GisHotspotItem & { priority?: string | null }).priority?.trim().toLowerCase()
  if (explicitPriority === 'critical' || explicitPriority === 'urgent' || explicitPriority === 'p1') return 'critical'
  if (explicitPriority === 'high' || explicitPriority === 'p2') return 'high'
  if (explicitPriority === 'medium' || explicitPriority === 'normal' || explicitPriority === 'p3') return 'medium'
  if (explicitPriority === 'low' || explicitPriority === 'p4') return 'low'

  const total = Math.max(0, hotspot.total_grievances)
  const open = Math.max(0, hotspot.open_grievances)
  const openRatio = total > 0 ? Math.min(1, open / total) : 0
  if (openRatio >= 0.75) return 'critical'
  if (openRatio >= 0.5) return 'high'
  if (openRatio >= 0.25) return 'medium'
  return 'low'
}

function heatDot(approximate: boolean) {
  return L.divIcon({
    className: 'gg-heat-dot' + (approximate ? ' gg-heat-estimate' : ''),
    iconSize: [32, 32], iconAnchor: [16, 16], tooltipAnchor: [0, -10],
  })
}

function priorityPinIcon(level: PriorityLevel, state: 'normal' | 'active' | 'dim'): L.DivIcon {
  const markerStyle = PRIORITY_MARKER_STYLES[level]
  return L.divIcon({
    className: 'gg-priority-pin-icon',
    html: `<div class="gg-priority-pin gg-priority-pin-${state}" style="--pin-color:${markerStyle.color}">
      <svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M14 1.25C7.1 1.25 1.5 6.85 1.5 13.75C1.5 21.65 14 34.5 14 34.5C14 34.5 26.5 21.65 26.5 13.75C26.5 6.85 20.9 1.25 14 1.25Z" fill="${markerStyle.color}" stroke="rgba(9,9,11,0.28)" stroke-width="1.5" stroke-linejoin="round"/>
        <circle cx="14" cy="13.5" r="4.25" fill="white" stroke="rgba(255,255,255,0.8)" stroke-width="1"/>
      </svg>
    </div>`,
    iconSize: [28, 36],
    iconAnchor: [14, 36],
    tooltipAnchor: [0, -32],
  })
}

export function GisHotspotDashboard({ scope, title, subtitle }: GisHotspotDashboardProps) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [category, setCategory] = useState('')
  const [slaStatus, setSlaStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [selectedPriority, setSelectedPriority] = useState<PriorityLevel | null>(null)
  const [mode, setMode] = useState<GisVisualizationMode>('open_cases')
  const [data, setData] = useState<GisHotspotListResponse | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<GisHotspotDetailResponse | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const [heat, setHeat] = useState(true)
  const [expanded, setExpanded] = useState(false)
  const [place, setPlace] = useState<AreaResult | null>(null)
  const [area, setArea] = useState('')
  const [layer, setLayer] = useState<'pins' | 'clusters' | null>(null)
  const [chosen, setChosen] = useState<ReportPin | null>(null)
  const map = useRef<L.Map | null>(null)
  const detailRequest = useRef<AbortController | null>(null)
  const showPins = layer ? layer === 'pins' : !data?.hotspots.length && !!data?.report_pins?.length
  const { pins, clusters } = useMemo(() => {
    const normalize = (v: string) => v.toLowerCase().replace(/[.,_ -]+/g, ' ').trim()
    const term = normalize(area)
    const pins = (data?.report_pins ?? []).filter(p =>
      normalize([p.area, p.taluka, p.district].join(' ')).includes(term))
    const ids = new Set(pins.map(p => p.grievance_id))
    const clusters = (data?.hotspots ?? []).filter(h =>
      normalize([h.taluka, h.district].join(' ')).includes(term) || h.grievance_ids.some(id => ids.has(id)))
    return { pins, clusters }
  }, [area, data])

  const heatPoints = useMemo(() => showPins
    ? pins.map(p => ({ latitude: p.latitude, longitude: p.longitude, weight: 1, approximate: false }))
    : clusters.map(h => ({
        latitude: h.latitude, longitude: h.longitude, approximate: h.is_approximate,
        weight: mode === 'open_cases' ? h.open_grievances : h.marker_weight,
      })), [showPins, pins, clusters, mode])

  const hasMap = !!place || !data || heatPoints.length > 0
  useEffect(() => {
    if (heat && !loading && hasMap && map.current) return attachHeat(map.current, heatPoints)
  }, [heat, heatPoints, loading, hasMap])

  useEffect(() => {
    map.current?.invalidateSize({ animate: false })
  }, [expanded])

  const fit = useCallback(() => {
    const points = showPins ? pins : clusters
    if (!map.current || !points.length) return
    const bounds = L.latLngBounds(points.map(p => [p.latitude, p.longitude] as L.LatLngTuple))
    map.current.fitBounds(bounds, { padding: [36, 50], maxZoom: showPins || clusters.every(h => !h.is_approximate) ? 17 : 12, animate: false })
  }, [clusters, pins, showPins])

  useEffect(() => {
    if (loading) return
    if (place) map.current?.setView([place.latitude, place.longitude], place.approximate ? 13 : 16)
    else fit()
  }, [fit, loading, place])
  useEffect(() => () => detailRequest.current?.abort(), [])

  function resetSelection() {
    detailRequest.current?.abort()
    setDetailLoading(false)
    setPlace(null)
    setChosen(null)
    setSelectedDetail(null)
  }

  function selectPin(p: ReportPin) {
    setChosen(p)
    map.current?.setView([p.latitude, p.longitude], 18)
  }

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setTick((n) => n + 1)
  }, [])

  const clearFilters = () => {
    setArea('')
    resetSelection()
    setCategory('')
    setSlaStatus('')
    setPriority('')
  }

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    resetSelection()
    fetchGisHotspots(
      {
        category: category || undefined,
        sla_status: slaStatus || undefined,
        priority: priority || undefined,
        visualization_mode: mode,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load GIS hotspot data')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [category, slaStatus, priority, mode, tick])

  const handleSelectHotspot = async (hotspot: GisHotspotItem) => {
    detailRequest.current?.abort()
    const controller = new AbortController()
    detailRequest.current = controller
    map.current?.setView([hotspot.latitude, hotspot.longitude], hotspot.is_approximate ? 12 : 18)
    setDetailLoading(true)
    try {
      const detail = await fetchGisHotspotDetail(hotspot.cluster_id, controller.signal)
      if (!controller.signal.aborted) setSelectedDetail(detail)
    } catch {
      if (!controller.signal.aborted) setSelectedDetail({ hotspot, grievances: [] })
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false)
    }
  }

  const grievanceTargetBase = scope === 'department' ? '/department/grievances' : '/app/grievances'

  return (
    <div className="gg-gis flex flex-col gap-6">
      <style>{`
        .gg-hotspot-tooltip.leaflet-tooltip,
        .gg-map-priority-legend,
        .gg-gis .leaflet-control-zoom,
        .gg-gis .leaflet-control-attribution {
          background: color-mix(in srgb, var(--color-surface) 94%, transparent);
          color: var(--color-ink);
          border: 1px solid var(--color-hairline-strong);
          border-radius: var(--radius-sm);
          box-shadow: var(--shadow-sm);
          backdrop-filter: blur(10px);
        }
        .gg-gis .leaflet-control-zoom {
          overflow: hidden;
        }
        .gg-gis .leaflet-control-zoom a {
          display: grid;
          place-items: center;
          width: 36px;
          height: 36px;
          background: transparent;
          border-color: var(--color-hairline);
          color: var(--color-ink);
        }
        .gg-gis .leaflet-control-zoom a:hover {
          background: var(--color-surface-soft);
        }
        .gg-gis .leaflet-control-attribution a {
          display: inline-flex;
          align-items: center;
          min-height: 24px;
          color: var(--color-link);
        }
        .gg-hotspot-tooltip.leaflet-tooltip {
          white-space: normal;
          width: max-content;
          max-width: min(70vw, 260px);
          padding: 10px 12px;
        }
        .gg-hotspot-tooltip.leaflet-tooltip::before {
          display: none;
        }
        .gg-priority-pin-icon {
          background: transparent;
          border: 0;
        }
        .gg-priority-pin {
          position: relative;
          width: 28px;
          height: 36px;
          transform: scale(1);
          transform-origin: 50% 100%;
          opacity: 1;
          transition: transform 180ms ease, opacity 180ms ease;
          filter: drop-shadow(0 2px 3px rgba(9, 9, 11, 0.3));
        }
        .gg-priority-pin svg {
          position: relative;
          z-index: 1;
          display: block;
        }
        .gg-priority-pin-active { transform: scale(1.22); }
        .gg-priority-pin-dim { transform: scale(0.85); opacity: 0.22; }
        .gg-priority-pin-active::before {
          content: '';
          position: absolute;
          z-index: 0;
          left: 4px;
          top: 3px;
          width: 20px;
          height: 20px;
          border: 2px solid var(--pin-color);
          border-radius: 9999px;
          animation: gg-pin-pulse 1.8s ease-out infinite;
        }
        @keyframes gg-pin-pulse {
          0% { transform: scale(0.75); opacity: 0.55; }
          100% { transform: scale(1.65); opacity: 0; }
        }
        .gg-map-priority-button {
          border: 1px solid var(--color-hairline);
          background: transparent;
          color: inherit;
          transition: background-color 160ms ease, box-shadow 160ms ease, border-color 160ms ease;
        }
        .gg-map-priority-button:hover {
          background: var(--color-surface-soft);
        }
        @media (prefers-reduced-motion: reduce) {
          .gg-priority-pin-active::before { animation: none; }
        }
      `}</style>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="type-heading-md m-0">{title}</h2>
          <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
            {subtitle}
          </p>
        </div>
        <Button variant="secondary" onClick={refresh}>
          <RefreshCw size={15} aria-hidden="true" />
          {t('common.refresh')}
        </Button>
      </div>

      {/* Approximate Precision Notice */}
      <div
        className="px-4 py-2.5 flex items-center gap-2 type-body-xs"
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--radius-xs)',
          color: 'var(--color-ink)',
          fontWeight: 500,
        }}
      >
        <MapPin size={15} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
        <span>{showPins ? 'Citizen-confirmed issue sites · Newest 500 reports with pins' :
          data?.hotspots.some(h => !h.is_approximate) ? 'Each incident uses its latest confirmed pin when available. Other markers show approximate taluka centers.' : t('gis.approxBanner')}</span>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard label={t('gis.kpiMapped')} value={loading ? '…' : !data ? '—' : <NumberTicker value={data.summary.mapped_hotspots ?? 0} />} caption="Mapped incidents" delta="GIS" icon={MapPin} />
        <KpiCard label={t('gis.kpiOpen')} value={loading ? '…' : !data ? '—' : <NumberTicker value={data.summary.total_open_grievances ?? 0} />} caption="Active cases" delta="Open" icon={AlertCircle} />
        <KpiCard tone="green" label={t('gis.kpiResolved')} value={loading ? '…' : !data ? '—' : <NumberTicker value={data.summary.total_resolved_grievances ?? 0} />} caption="Closed / resolved" delta="Done" icon={CheckCircle2} />
        <KpiCard label={t('gis.kpiUnmapped')} value={loading ? '…' : !data ? '—' : <NumberTicker value={data.summary.unmapped_hotspots ?? 0} />} caption="Unmatched talukas" delta="Review" icon={Layers} />
      </div>

      {/* Filters & Visualization Mode */}
      <Card>
        <div className="relative z-30 grid grid-cols-1 items-end gap-3 overflow-visible sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              {t('gis.categoryFilter')}
            </span>
            <input
              type="text"
              aria-label={t('gis.categoryFilter')}
              placeholder="e.g. Water Supply"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 type-body-sm"
              style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              SLA Status
            </span>
            <ThemedSelect
              aria-label="Filter SLA Status"
              value={slaStatus}
              onChange={(e) => setSlaStatus(e.target.value)}
              className="px-3 type-body-sm"
              style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
            >
              <option value="">All SLA Statuses</option>
              <option value="ON_TRACK">ON_TRACK</option>
              <option value="AT_RISK">AT_RISK</option>
              <option value="BREACHED">BREACHED</option>
              <option value="RESOLVED">RESOLVED</option>
            </ThemedSelect>
          </label>
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              Priority
            </span>
            <ThemedSelect
              aria-label="Filter Priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="px-3 type-body-sm"
              style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
            >
              <option value="">All Priorities</option>
              <option value="low" data-dot-color="var(--priority-low)">LOW</option>
              <option value="medium" data-dot-color="var(--priority-medium)">MEDIUM</option>
              <option value="high" data-dot-color="var(--priority-high)">HIGH</option>
              <option value="critical" data-dot-color="var(--priority-critical)">CRITICAL</option>
            </ThemedSelect>
          </label>
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              {t('gis.modeLabel')}
            </span>
            <ThemedSelect
              aria-label={t('gis.modeLabel')}
              value={mode}
              onChange={(e) => setMode(e.target.value as GisVisualizationMode)}
              className="px-3 type-body-sm"
              style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
            >
              <option value="open_cases">{t('gis.modeOpenCases')}</option>
              <option value="priority_weighted">{t('gis.modePriority')}</option>
              <option value="recurrence">{t('gis.modeRecurrence')}</option>
            </ThemedSelect>
          </label>
          <Button variant="secondary" onClick={clearFilters}>
            {t('gis.clearFilters')}
          </Button>
        </div>
      </Card>

      {error && (
        <Card surface="canvas">
          <div className="flex items-center justify-between gap-3">
            <p className="gg-state" data-state="error" role="alert">{error}</p>
            <Button variant="secondary" onClick={refresh}>Retry</Button>
          </div>
        </Card>
      )}

      <div className="gg-site-row gg-gis-controls">
        <button type="button" aria-pressed={!showPins} onClick={() => { resetSelection(); setLayer('clusters') }}>
          Incidents ({clusters.length})
        </button>
        <button type="button" aria-pressed={showPins} onClick={() => { resetSelection(); setLayer('pins') }}>
          Issue pins ({pins.length})
        </button>
        <input type="search" aria-label={t('gis.areaFilter')} placeholder="Filter area, taluka or district"
          value={area} onChange={e => { resetSelection(); setArea(e.target.value) }} />
        <button type="button" onClick={() => { setPlace(null); fit() }}>Fit map</button>
      </div>

      <details className="gg-site-picker">
        <summary className="cursor-pointer font-semibold">Find a public place on the map</summary>
        <PublicPlaceSearch onSelect={result => {
          resetSelection()
          setArea('')
          setPlace(result)
        }} />
        {place && <p role="status">Search result · {place.label} · {place.latitude.toFixed(5)}, {place.longitude.toFixed(5)}</p>}
      </details>

      {/* Interactive Map + Detail Drawer */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card surface="canvas" className="lg:col-span-2" style={{ padding: 0, overflow: 'hidden' }}>
          {loading ? (
            <div className="py-16 text-center">
              <p className="gg-state" data-state="loading" role="status">{t('gis.loading')}</p>
            </div>
          ) : !hasMap ? (
            <div className="py-16 px-6 text-center">
              <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>{t('gis.empty')}</p>
            </div>
          ) : (
            <div className={'relative z-0 isolate gg-map-stage' + (heat ? ' gg-heat' : '')}
              style={{ height: expanded ? '85dvh' : 'clamp(390px, 60dvh, 640px)', width: '100%' }}>
              <div className="absolute inset-0 overflow-hidden">
                <MapContainer
                  ref={map}
                  center={NANDED_CENTER}
                  zoom={9}
                  maxZoom={19}
                  scrollWheelZoom
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer maxZoom={19}
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  {place && <Marker position={[place.latitude, place.longitude]} title={place.label}
                    icon={L.divIcon({ className: 'gg-search-target', iconSize: [24, 24], iconAnchor: [12, 12] })}>
                    <Tooltip>Public place · {place.label}</Tooltip>
                  </Marker>}
                  {showPins ? pins.map(p => {
                    const level = Object.hasOwn(PRIORITY_MARKER_STYLES, p.priority) ? p.priority as PriorityLevel : 'medium'
                    const active = p.grievance_id === chosen?.grievance_id
                    const dim = !heat && !active && selectedPriority !== null && selectedPriority !== level
                    return <Marker key={p.grievance_id} position={[p.latitude, p.longitude]}
                      title={p.category + ' · ' + p.area} zIndexOffset={active ? 1200 : 0}
                      icon={heat ? heatDot(false) : priorityPinIcon(level, active ? 'active' : dim ? 'dim' : 'normal')}
                      opacity={dim ? 0.25 : 1} eventHandlers={{ click: () => selectPin(p) }}>
                      <Tooltip>{p.category} · {p.area}, {p.taluka}</Tooltip>
                    </Marker>
                  }) : clusters.map((h) => {
                    const markerPriority = hotspotPriority(h)
                    const markerStyle = PRIORITY_MARKER_STYLES[markerPriority]
                    const isHighlighted = heat ? selectedDetail?.hotspot.cluster_id === h.cluster_id : selectedPriority === markerPriority
                    const isDimmed = !heat && selectedPriority !== null && !isHighlighted
                    return (
                      <Marker
                        key={h.cluster_id}
                        title={h.taluka + ' · ' + h.category + ' · ' + h.location_precision_label}
                        position={[h.latitude, h.longitude]}
                        icon={heat ? heatDot(h.is_approximate) : priorityPinIcon(markerPriority, isHighlighted ? 'active' : isDimmed ? 'dim' : 'normal')}
                        opacity={isDimmed ? 0.22 : 1}
                        zIndexOffset={isHighlighted ? 1000 : 0}
                        eventHandlers={{
                          click: () => {
                            void handleSelectHotspot(h)
                          },
                        }}
                      >
                        <Tooltip className="gg-hotspot-tooltip" opacity={1}>
                          <div className="min-w-[176px] px-1 py-0.5 text-xs font-medium">
                            <strong className="block">{h.taluka} {'\u00b7'} {h.category}</strong>
                            <div className="mt-1.5 flex items-center gap-1.5">
                              <span
                                aria-hidden="true"
                                className="inline-block h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: markerStyle.color }}
                              />
                              <span>{markerStyle.label} priority</span>
                              <span className="ml-auto">Open {h.open_grievances} / Total {h.total_grievances}</span>
                            </div>
                            <div className="mt-1 opacity-75">{h.location_precision_label}</div>
                          </div>
                        </Tooltip>
                      </Marker>
                    )
                  })}
                </MapContainer>
              </div>
              <div className="gg-layer-switch">
                <button type="button" aria-pressed={heat} onClick={() => setHeat(true)}>
                  <Flame size={15} aria-hidden />Heatmap
                </button>
                <button type="button" aria-pressed={!heat} onClick={() => setHeat(false)}>
                  <MapPin size={15} aria-hidden />Markers
                </button>
                <button type="button" onClick={() => setExpanded(v => !v)}
                  aria-label={expanded ? 'Shrink map' : 'Expand map'}>
                  {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
              </div>
              {heat ? (
                <div className="gg-heat-key">
                  <strong>{showPins ? 'Report density' : mode === 'open_cases' ? 'Open cases' :
                    mode === 'priority_weighted' ? 'Priority weight' : 'Recurrence'}</strong>
                  <div>Low <span aria-hidden /> High</div>
                </div>
              ) : (
              <div
                className="gg-map-priority-legend absolute bottom-10 left-3 z-[500] max-w-[calc(100%-1.5rem)] flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border px-2.5 py-2 text-[11px] font-semibold shadow-md"
                aria-label="Priority legend: red critical, orange high, yellow medium, green low"
              >
                {(['critical', 'high', 'medium', 'low'] as const).map((level) => {
                  const markerStyle = PRIORITY_MARKER_STYLES[level]
                  const isSelected = selectedPriority === level
                  return (
                    <button
                      key={level}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedPriority((current) => current === level ? null : level)}
                      className="gg-map-priority-button min-h-8 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold"
                      style={isSelected ? {
                        borderColor: markerStyle.color,
                        backgroundColor: `color-mix(in srgb, ${markerStyle.color} 16%, var(--color-surface))`,
                        boxShadow: `0 0 0 2px color-mix(in srgb, ${markerStyle.color} 28%, transparent)`,
                      } : undefined}
                    >
                      <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: markerStyle.color }} />
                      {markerStyle.label}
                    </button>
                  )
                })}
                {selectedPriority && (
                  <button
                    type="button"
                    onClick={() => setSelectedPriority(null)}
                    className="ml-0.5 rounded-full px-1.5 py-1 text-[10px] underline underline-offset-2"
                    aria-label="Clear priority highlight"
                  >
                    Clear
                  </button>
                )}
              </div>
              )}
            </div>
          )}
          {/* Legend */}
          <div
            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 type-body-xs"
            style={{ backgroundColor: 'var(--color-surface)', borderTop: '1px solid var(--color-hairline)', color: 'var(--color-muted)' }}
          >
            <span>{t('gis.legendTitle')}: {mode === 'open_cases' ? t('gis.modeOpenCases') : mode === 'priority_weighted' ? t('gis.modePriority') : t('gis.modeRecurrence')}</span>
            <span>{heat ? 'Zoom in to separate hotspots. Select a dot for details.' : 'Select a priority to highlight its pins.'}</span>
          </div>
        </Card>

        {/* Selected Hotspot Detail Panel */}
        <Card surface="canvas">
          <h3 className="type-heading-sm m-0 mb-3">{t('gis.detailTitle')}</h3>
          {showPins ? (
            <div className="grid gap-3">
              {chosen && <div className="gg-site-picker">
                <strong>{chosen.category}</strong>
                <span>{chosen.area}, {chosen.taluka}, {chosen.district}</span>
                <span className="tabular-nums">{chosen.latitude.toFixed(6)}, {chosen.longitude.toFixed(6)}</span>
                <button type="button" onClick={() => navigate(grievanceTargetBase + '?search=' + encodeURIComponent(chosen.grievance_id))}>
                  View {chosen.grievance_id}
                </button>
              </div>}
              <div className="grid gap-2 max-h-80 overflow-auto gg-gis-controls">
                {pins.map(p => <button type="button" key={p.grievance_id} aria-pressed={chosen?.grievance_id === p.grievance_id}
                  onClick={() => selectPin(p)}>{p.area} · {p.category} · {p.grievance_id}</button>)}
              </div>
            </div>
          ) : detailLoading ? (
            <p className="gg-state" data-state="loading" role="status">Loading hotspot details…</p>
          ) : !selectedDetail ? (
            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>{t('gis.selectPrompt')}</p>
          ) : (
            <div className="flex flex-col gap-3">
              <div>
                <p className="type-body-sm m-0 font-semibold" style={{ color: 'var(--color-ink)' }}>
                  {selectedDetail.hotspot.taluka} · {selectedDetail.hotspot.category}
                </p>
                <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-primary)' }}>
                  {selectedDetail.hotspot.location_precision_label}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 type-body-xs">
                <div>Open: <strong>{selectedDetail.hotspot.open_grievances}</strong></div>
                <div>Resolved: <strong>{selectedDetail.hotspot.resolved_grievances}</strong></div>
                <div>Recurrence: <strong>{selectedDetail.hotspot.recurrence_count}</strong></div>
                <div>Priority Wt: <strong>{selectedDetail.hotspot.priority_weight_score}</strong></div>
              </div>
              <div className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                SLA: {Object.entries(selectedDetail.hotspot.sla_distribution).map(([k, v]) => `${k}: ${v}`).join(' · ') || '—'}
              </div>
              <div className="flex flex-col gap-1.5 pt-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
                <span className="type-body-xs font-semibold" style={{ color: 'var(--color-muted)' }}>
                  Associated Grievances ({selectedDetail.grievances.length})
                </span>
                {selectedDetail.grievances.map((g) => (
                  <button
                    key={g.grievance_id}
                    type="button"
                    onClick={() => navigate(`${grievanceTargetBase}?search=${encodeURIComponent(g.grievance_id)}`)}
                    className="text-left px-2.5 py-2 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      border: '1px solid var(--color-hairline)',
                      borderRadius: 'var(--radius-xs)',
                    }}
                  >
                    <p className="type-body-xs m-0 font-semibold" style={{ color: 'var(--color-primary)' }}>
                      {g.grievance_id} · {g.sla_status || g.status}
                    </p>
                    <p className="type-body-xs m-0 truncate" style={{ color: 'var(--color-ink)' }}>{g.title}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Unmapped Hotspots (Graceful handling for unknown/missing talukas) */}
      {data && data.unmapped_hotspots.length > 0 && (
        <Card surface="canvas">
          <h3 className="type-heading-sm m-0 mb-2">{t('gis.unmappedTitle')}</h3>
          <div className="flex flex-col gap-2">
            {data.unmapped_hotspots.map((u) => (
              <div
                key={u.cluster_id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 type-body-xs"
                style={{ backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-xs)' }}
              >
                <span>
                  <strong>{u.cluster_id}</strong> · {u.taluka || 'Unknown Taluka'} · {u.category} ({u.open_grievances} open / {u.total_grievances} total)
                </span>
                <span style={{ color: 'var(--color-muted)' }}>{u.reason}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
