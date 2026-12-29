import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { BrandLogo } from '../BrandLogo'

/**
 * Interactive 3D extruded GrievanceGuard shield + checkmark logo built with Three.js.
 * Gracefully falls back to a crisp CSS 3D medallion if WebGL is unavailable,
 * and respects prefers-reduced-motion.
 */
export default function ShieldLogo3D() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const targetTiltRef = useRef({ x: 0, y: 0 })
  const [webglFailed, setWebglFailed] = useState(false)
  const [initAllowed, setInitAllowed] = useState(false)

  // Defer WebGL scene initialization until after first paint so it does not
  // compete with initial render/paint work. The static shield fallback stays
  // visible until then, so there is no layout shift.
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

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
    } catch {
      setWebglFailed(true)
      return
    }

    const width = container.clientWidth || 620
    const height = container.clientHeight || 620
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height)
    container.innerHTML = ''
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100)
    camera.position.set(0, 0, 5.2)

    const handleResize = () => {
      if (!container) return
      const w = container.clientWidth || 620
      const h = container.clientHeight || 620
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', handleResize, { passive: true })

    // Lighting: warm key, emerald rim, orange accent
    const ambient = new THREE.AmbientLight(0xffffff, 0.9)
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1)
    keyLight.position.set(2.5, 3.5, 4)
    const emeraldRim = new THREE.PointLight(0x35a85b, 3.2, 12)
    emeraldRim.position.set(-2.6, 1.2, 2.2)
    const orangeRim = new THREE.PointLight(0xf28c28, 1.8, 10)
    orangeRim.position.set(2.4, -2.0, 2.0)
    scene.add(ambient, keyLight, emeraldRim, orangeRim)

    const logoGroup = new THREE.Group()
    scene.add(logoGroup)

    // Extruded Shield Silhouette (centered around 0,0)
    const shieldShape = new THREE.Shape()
    shieldShape.moveTo(0, 1.35)
    shieldShape.lineTo(-1.05, 0.9)
    shieldShape.lineTo(-1.05, 0.15)
    shieldShape.bezierCurveTo(-1.05, -0.58, -0.58, -1.16, 0, -1.35)
    shieldShape.bezierCurveTo(0.58, -1.16, 1.05, -0.58, 1.05, 0.15)
    shieldShape.lineTo(1.05, 0.9)
    shieldShape.closePath()

    const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 4,
    })
    shieldGeo.center()

    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x165238,
      metalness: 0.45,
      roughness: 0.26,
      emissive: 0x0b261a,
      emissiveIntensity: 0.45,
    })
    const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat)
    logoGroup.add(shieldMesh)

    // Raised 3D Checkmark on front face
    const checkShape = new THREE.Shape()
    checkShape.moveTo(-0.46, 0.02)
    checkShape.lineTo(-0.32, 0.16)
    checkShape.lineTo(-0.1, -0.06)
    checkShape.lineTo(0.42, 0.46)
    checkShape.lineTo(0.56, 0.32)
    checkShape.lineTo(-0.1, -0.34)
    checkShape.closePath()

    const checkGeo = new THREE.ExtrudeGeometry(checkShape, {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    })
    checkGeo.center()

    const checkMat = new THREE.MeshStandardMaterial({
      color: 0x6ee787,
      metalness: 0.25,
      roughness: 0.2,
      emissive: 0x35a85b,
      emissiveIntensity: 0.5,
    })
    const checkMesh = new THREE.Mesh(checkGeo, checkMat)
    checkMesh.position.set(0.03, 0.03, 0.23)
    logoGroup.add(checkMesh)

    // Subtle orbital ring
    const ringGeo = new THREE.TorusGeometry(1.55, 0.022, 12, 64)
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x35a85b,
      emissive: 0x35a85b,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.55,
    })
    const ringMesh = new THREE.Mesh(ringGeo, ringMat)
    ringMesh.rotation.x = Math.PI / 2.6
    ringMesh.rotation.y = -0.25
    logoGroup.add(ringMesh)

    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      const nx = Math.max(-1, Math.min(1, (e.clientX - cx) / Math.max(1, window.innerWidth * 0.5)))
      const ny = Math.max(-1, Math.min(1, (e.clientY - cy) / Math.max(1, window.innerHeight * 0.5)))
      targetTiltRef.current = { x: ny * 0.36, y: nx * 0.52 }
    }
    window.addEventListener('pointermove', handlePointerMove, { passive: true })

    let frameId = 0
    const timer = new THREE.Timer()
    timer.connect(document)

    const renderFrame = () => {
      timer.update()
      const t = timer.getElapsed()
      if (!reducedMotion) {
        const idleY = Math.sin(t * 0.65) * 0.08
        const idleX = Math.cos(t * 0.55) * 0.04
        logoGroup.rotation.y += (idleY + targetTiltRef.current.y - logoGroup.rotation.y) * 0.1
        logoGroup.rotation.x += (idleX + targetTiltRef.current.x - logoGroup.rotation.x) * 0.1
        logoGroup.position.y = Math.sin(t * 1.2) * 0.05
        ringMesh.rotation.z = t * 0.35
      }
      renderer.render(scene, camera)
      if (!reducedMotion) {
        frameId = window.requestAnimationFrame(renderFrame)
      }
    }

    renderFrame()

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('resize', handleResize)
      if (frameId) window.cancelAnimationFrame(frameId)
      timer.disconnect()
      shieldGeo.dispose()
      shieldMat.dispose()
      checkGeo.dispose()
      checkMat.dispose()
      ringGeo.dispose()
      ringMat.dispose()
      renderer.dispose()
    }
  }, [initAllowed])

  return (
    <div
      data-testid="hero-3d-logo"
      className="relative flex h-full w-full items-center justify-center select-none"
      aria-hidden="true"
    >
      {/* Ambient emerald glow */}
      <div
        className="pointer-events-none absolute inset-6 rounded-full blur-3xl opacity-45"
        style={{ background: 'radial-gradient(circle, rgba(53,168,91,0.7) 0%, transparent 70%)' }}
      />
      {/* WebGL canvas layer — always mounted (once init is allowed) as an
          absolute layer so mounting the canvas never affects layout flow. */}
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" />
      </div>
      {/* Static fallback medallion — stays mounted and cross-fades via opacity
          so there is zero layout shift when Three.js initializes or fails. */}
      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-500 ${
          webglFailed || !initAllowed ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          className="flex h-44 w-44 sm:h-60 sm:w-60 items-center justify-center rounded-3xl"
          style={{
            background: 'linear-gradient(145deg, #165238 0%, #080D0A 100%)',
            border: '1px solid rgba(53, 168, 91, 0.45)',
          }}
        >
          <BrandLogo size={110} />
        </div>
      </div>
    </div>
  )
}
