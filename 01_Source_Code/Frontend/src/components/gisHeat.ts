import L from 'leaflet'
import type { IssuePin } from '../services/gisService'

export type HeatPoint = IssuePin & { weight: number; approximate: boolean }
type Sample = { x: number; y: number; radius: number; weight: number }

// A smooth kernel on a reduced-resolution grid keeps overlapping reports additive.
export function densityGrid(width: number, height: number, samples: Sample[]) {
  const grid = new Float32Array(width * height)
  for (const { x, y, radius, weight } of samples) {
    if (!(weight > 0 && radius > 0)) continue
    const r2 = radius * radius
    const left = Math.max(0, Math.floor(x - radius))
    const right = Math.min(width - 1, Math.ceil(x + radius))
    const bottom = Math.min(height - 1, Math.ceil(y + radius))
    for (let row = Math.max(0, Math.floor(y - radius)); row <= bottom; row++) {
      const dy2 = (row - y) ** 2
      for (let col = left; col <= right; col++) {
        const falloff = 1 - ((col - x) ** 2 + dy2) / r2
        if (falloff > 0) grid[row * width + col] += weight * falloff ** 3
      }
    }
  }
  return grid
}

const stops = [
  [38, 94, 235, 0], [30, 132, 255, 94], [0, 225, 236, 158],
  [28, 232, 162, 186], [205, 235, 43, 211], [255, 194, 16, 233],
  [255, 86, 16, 247], [219, 8, 28, 255],
]
const palette = new Uint8ClampedArray(256 * 4)
for (let i = 0; i < 256; i++) {
  const pos = i / 255 * (stops.length - 1)
  const a = Math.min(Math.floor(pos), stops.length - 2)
  for (let c = 0; c < 4; c++) {
    palette[4 * i + c] = stops[a][c] + (stops[a + 1][c] - stops[a][c]) * (pos - a)
  }
}

export function attachHeat(map: L.Map, points: HeatPoint[]) {
  const canvas = L.DomUtil.create('canvas', 'leaflet-zoom-hide gg-heat-canvas', map.getPanes().overlayPane)
  canvas.setAttribute('aria-hidden', 'true')
  const ctx = canvas.getContext('2d')
  // Compare all points in the filtered layer so panning doesn't change the scale.
  const peak = Math.max(5, ...points.map(p => p.weight))
  const scale = 255 / Math.log1p(peak)
  let frame = 0
  function paint() {
    if (!ctx) return
    const { x: w, y: h } = map.getSize()
    if (!w || !h) return
    const pixel = Math.max(2, Math.ceil(Math.sqrt(w * h / 360000)))
    const width = canvas.width = Math.ceil(w / pixel)
    const height = canvas.height = Math.ceil(h / pixel)
    canvas.style.width = width * pixel + 'px'
    canvas.style.height = height * pixel + 'px'
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]))
    const zoom = map.getZoom()
    const samples = points.map(p => {
      const pos = map.latLngToContainerPoint([p.latitude, p.longitude])
      const spread = p.approximate ? Math.min(125, 62 + Math.max(0, zoom - 8) * 9) : 52
      return { x: pos.x / pixel, y: pos.y / pixel, radius: spread / pixel, weight: p.weight }
    })
    const grid = densityGrid(width, height, samples)
    const image = ctx.createImageData(width, height)
    for (let i = 0; i < grid.length; i++) {
      if (!grid[i]) continue
      const offset = 4 * Math.min(255, Math.round(Math.log1p(grid[i]) * scale))
      for (let c = 0; c < 4; c++) image.data[i * 4 + c] = palette[offset + c]
    }
    ctx.putImageData(image, 0, 0)
  }
  function redraw() {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(paint)
  }
  map.on('moveend zoomend resize', redraw)
  redraw()
  return () => {
    cancelAnimationFrame(frame)
    map.off('moveend zoomend resize', redraw)
    canvas.remove()
  }
}