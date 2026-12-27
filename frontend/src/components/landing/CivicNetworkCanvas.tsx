import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

/**
 * Lightweight, optional Three.js civic-network node/edge backdrop for the Hero section.
 * - Lazy-loaded via React.lazy
 * - Interactive pointer parallax
 * - Pauses when offscreen (IntersectionObserver) or tab is hidden (visibilitychange)
 * - Respects prefers-reduced-motion and falls back cleanly when WebGL is unavailable.
 */
export function CivicNetworkCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [initAllowed, setInitAllowed] = useState(false)

  // Defer WebGL scene initialization until after first paint so it does not
  // compete with initial render/paint work.
  useEffect(() => {
    if (typeof window === 'undefined') return
    let cancelled = false
    let idleId: number | undefined
    let timeoutId: number | undefined
    const activate = () => {
      if (!cancelled) setInitAllowed(true)
    }
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(activate, { timeout: 1200 })
    } else {
      timeoutId = window.setTimeout(activate, 200)
    }
    return () => {
      cancelled = true
      if (idleId !== undefined) w.cancelIdleCallback?.(idleId)
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
    }
  }, [])

  useEffect(() => {
    const container = containerRef.current
    if (!container || !initAllowed || typeof window === 'undefined') return

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) return

    let renderer: THREE.WebGLRenderer | null = null
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
    } catch {
      return
    }

    const width = container.clientWidth || 800
    const height = container.clientHeight || 500
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setSize(width, height)
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100)
    camera.position.z = 16

    const nodeCount = 28
    const positions = new Float32Array(nodeCount * 3)
    const velocities: Array<{ x: number; y: number; z: number }> = []

    for (let i = 0; i < nodeCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18
      positions[i * 3 + 1] = (Math.random() - 0.5) * 10
      positions[i * 3 + 2] = (Math.random() - 0.5) * 4
      velocities.push({
        x: (Math.random() - 0.5) * 0.006,
        y: (Math.random() - 0.5) * 0.006,
        z: (Math.random() - 0.5) * 0.003,
      })
    }

    const pointsGeo = new THREE.BufferGeometry()
    pointsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const pointsMat = new THREE.PointsMaterial({
      color: 0x4aae5e,
      size: 0.24,
      transparent: true,
      opacity: 0.78,
    })
    const points = new THREE.Points(pointsGeo, pointsMat)
    scene.add(points)

    const maxLines = nodeCount * nodeCount
    const linePositions = new Float32Array(maxLines * 6)
    const lineGeo = new THREE.BufferGeometry()
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3))
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x3c944c,
      transparent: true,
      opacity: 0.26,
    })
    const lines = new THREE.LineSegments(lineGeo, lineMat)
    scene.add(lines)

    let pointerX = 0
    let pointerY = 0
    let isVisible = true
    let isTabActive = !document.hidden
    let frameId = 0

    const animate = () => {
      if (!isVisible || !isTabActive) {
        frameId = 0
        return
      }
      frameId = requestAnimationFrame(animate)

      camera.position.x += (pointerX * 0.85 - camera.position.x) * 0.04
      camera.position.y += (pointerY * 0.5 - camera.position.y) * 0.04
      camera.lookAt(0, 0, 0)

      for (let i = 0; i < nodeCount; i++) {
        positions[i * 3] += velocities[i].x
        positions[i * 3 + 1] += velocities[i].y
        positions[i * 3 + 2] += velocities[i].z
        if (Math.abs(positions[i * 3]) > 9) velocities[i].x *= -1
        if (Math.abs(positions[i * 3 + 1]) > 5) velocities[i].y *= -1
        if (Math.abs(positions[i * 3 + 2]) > 2) velocities[i].z *= -1
      }
      pointsGeo.attributes.position.needsUpdate = true

      let lineIdx = 0
      const thresholdSq = 18
      for (let i = 0; i < nodeCount; i++) {
        for (let j = i + 1; j < nodeCount; j++) {
          const dx = positions[i * 3] - positions[j * 3]
          const dy = positions[i * 3 + 1] - positions[j * 3 + 1]
          const dz = positions[i * 3 + 2] - positions[j * 3 + 2]
          if (dx * dx + dy * dy + dz * dz < thresholdSq) {
            linePositions[lineIdx++] = positions[i * 3]
            linePositions[lineIdx++] = positions[i * 3 + 1]
            linePositions[lineIdx++] = positions[i * 3 + 2]
            linePositions[lineIdx++] = positions[j * 3]
            linePositions[lineIdx++] = positions[j * 3 + 1]
            linePositions[lineIdx++] = positions[j * 3 + 2]
          }
        }
      }
      lineGeo.setDrawRange(0, lineIdx / 3)
      lineGeo.attributes.position.needsUpdate = true

      renderer?.render(scene, camera)
    }

    const startIfReady = () => {
      if (isVisible && isTabActive && frameId === 0) {
        animate()
      }
    }

    const handlePointerMove = (e: PointerEvent) => {
      pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2
      pointerY = -(e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2
    }

    const handleVisibility = () => {
      isTabActive = !document.hidden
      startIfReady()
    }

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isVisible = Boolean(entries[0]?.isIntersecting)
              startIfReady()
            },
            { threshold: 0.05 },
          )
        : null
    observer?.observe(container)

    const handleResize = () => {
      if (!container || !renderer) return
      const w = container.clientWidth || 800
      const h = container.clientHeight || 500
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    window.addEventListener('resize', handleResize)
    document.addEventListener('visibilitychange', handleVisibility)
    animate()

    return () => {
      if (frameId) cancelAnimationFrame(frameId)
      observer?.disconnect()
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('resize', handleResize)
      document.removeEventListener('visibilitychange', handleVisibility)
      pointsGeo.dispose()
      pointsMat.dispose()
      lineGeo.dispose()
      lineMat.dispose()
      renderer?.dispose()
      if (renderer?.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [initAllowed])

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 opacity-75"
    />
  )
}

export default CivicNetworkCanvas
