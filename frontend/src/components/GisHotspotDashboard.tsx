import 'leaflet/dist/leaflet.css'
import { AlertCircle, CheckCircle2, Layers, MapPin, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet'
import { useNavigate } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext'
import {
  fetchGisHotspotDetail,
  fetchGisHotspots,
  type GisHotspotDetailResponse,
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

function circleRadius(weight: number, maxWeight: number): number {
  if (maxWeight <= 0) return 10
  const ratio = Math.max(0.15, Math.min(1, weight / maxWeight))
  return Math.round(10 + ratio * 18)
}

function markerColor(mode: GisVisualizationMode, hotspot: GisHotspotItem): string {
  if (mode === 'priority_weighted') {
    if (hotspot.priority_weight_score >= 120) return '#0a0a0a'
    if (hotspot.priority_weight_score >= 60) return '#404040'
    return '#737373'
  }
  if (mode === 'recurrence') {
    if (hotspot.recurrence_count >= 5) return '#0a0a0a'
    if (hotspot.recurrence_count >= 3) return '#404040'
    return '#737373'
  }
  if (hotspot.open_grievances >= 5) return '#0a0a0a'
  if (hotspot.open_grievances >= 2) return '#404040'
  return '#737373'
}

export function GisHotspotDashboard({ scope, title, subtitle }: GisHotspotDashboardProps) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [category, setCategory] = useState('')
  const [slaStatus, setSlaStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [mode, setMode] = useState<GisVisualizationMode>('open_cases')
  const [data, setData] = useState<GisHotspotListResponse | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<GisHotspotDetailResponse | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setTick((n) => n + 1)
  }, [])

  const clearFilters = () => {
    setCategory('')
    setSlaStatus('')
    setPriority('')
  }

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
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
    setDetailLoading(true)
    try {
      const detail = await fetchGisHotspotDetail(hotspot.cluster_id)
      setSelectedDetail(detail)
    } catch {
      setSelectedDetail({ hotspot, grievances: [] })
    } finally {
      setDetailLoading(false)
    }
  }

  const maxWeight = useMemo(() => {
    if (!data || data.hotspots.length === 0) return 1
    return Math.max(...data.hotspots.map((h) => h.marker_weight), 1)
  }, [data])

  const grievanceTargetBase = scope === 'department' ? '/department/grievances' : '/app/grievances'

  return (
    <div className="flex flex-col gap-6">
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
        <span>{t('gis.approxBanner')}</span>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <KpiCard label={t('gis.kpiMapped')} value={loading ? '…' : <NumberTicker value={data?.summary.mapped_hotspots ?? 0} />} caption="Taluka centroids" delta="GIS" icon={MapPin} />
        <KpiCard label={t('gis.kpiOpen')} value={loading ? '…' : <NumberTicker value={data?.summary.total_open_grievances ?? 0} />} caption="Active cases" delta="Open" icon={AlertCircle} />
        <KpiCard label={t('gis.kpiResolved')} value={loading ? '…' : <NumberTicker value={data?.summary.total_resolved_grievances ?? 0} />} caption="Closed / resolved" delta="Done" icon={CheckCircle2} />
        <KpiCard label={t('gis.kpiUnmapped')} value={loading ? '…' : <NumberTicker value={data?.summary.unmapped_hotspots ?? 0} />} caption="Unmatched talukas" delta="Review" icon={Layers} />
      </div>

      {/* Filters & Visualization Mode */}
      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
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
            <select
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
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              Priority
            </span>
            <select
              aria-label="Filter Priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="px-3 type-body-sm"
              style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
            >
              <option value="">All Priorities</option>
              <option value="low">LOW</option>
              <option value="medium">MEDIUM</option>
              <option value="high">HIGH</option>
              <option value="critical">CRITICAL</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              {t('gis.modeLabel')}
            </span>
            <select
              aria-label={t('gis.modeLabel')}
              value={mode}
              onChange={(e) => setMode(e.target.value as GisVisualizationMode)}
              className="px-3 type-body-sm"
              style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
            >
              <option value="open_cases">{t('gis.modeOpenCases')}</option>
              <option value="priority_weighted">{t('gis.modePriority')}</option>
              <option value="recurrence">{t('gis.modeRecurrence')}</option>
            </select>
          </label>
          <Button variant="secondary" onClick={clearFilters}>
            {t('gis.clearFilters')}
          </Button>
        </div>
      </Card>

      {error && (
        <Card surface="canvas">
          <div className="flex items-center justify-between gap-3">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
              {error}
            </p>
            <Button variant="secondary" onClick={refresh}>Retry</Button>
          </div>
        </Card>
      )}

      {/* Interactive Map + Detail Drawer */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card surface="canvas" className="lg:col-span-2" style={{ padding: 0, overflow: 'hidden' }}>
          {loading ? (
            <div className="py-16 text-center">
              <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>{t('gis.loading')}</p>
            </div>
          ) : data && data.hotspots.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>{t('gis.empty')}</p>
            </div>
          ) : (
            <div style={{ height: '420px', width: '100%' }}>
              <MapContainer
                center={NANDED_CENTER}
                zoom={9}
                scrollWheelZoom
                style={{ height: '100%', width: '100%' }}
              >
                <TileLayer
                  attribution="&copy; OpenStreetMap contributors"
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                {data?.hotspots.map((h) => (
                  <CircleMarker
                    key={h.cluster_id}
                    center={[h.latitude, h.longitude]}
                    radius={circleRadius(h.marker_weight, maxWeight)}
                    pathOptions={{
                      color: markerColor(mode, h),
                      fillColor: markerColor(mode, h),
                      fillOpacity: 0.55,
                      weight: 2,
                    }}
                    eventHandlers={{
                      click: () => {
                        void handleSelectHotspot(h)
                      },
                    }}
                  >
                    <Tooltip>
                      <div className="text-xs">
                        <strong>{h.taluka} · {h.category}</strong>
                        <div>Open: {h.open_grievances} | Total: {h.total_grievances}</div>
                        <div>{h.location_precision_label}</div>
                      </div>
                    </Tooltip>
                  </CircleMarker>
                ))}
              </MapContainer>
            </div>
          )}
          {/* Legend */}
          <div
            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 type-body-xs"
            style={{ backgroundColor: 'var(--color-surface)', borderTop: '1px solid var(--color-hairline)', color: 'var(--color-muted)' }}
          >
            <span>{t('gis.legendTitle')}: {mode === 'open_cases' ? t('gis.modeOpenCases') : mode === 'priority_weighted' ? t('gis.modePriority') : t('gis.modeRecurrence')}</span>
            <span>Circle size &amp; shade scale proportionally with intensity</span>
          </div>
        </Card>

        {/* Selected Hotspot Detail Panel */}
        <Card surface="canvas">
          <h3 className="type-heading-sm m-0 mb-3">{t('gis.detailTitle')}</h3>
          {detailLoading ? (
            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>Loading hotspot details…</p>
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
