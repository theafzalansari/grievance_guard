import { useCallback, useEffect, useState } from 'react'
import { fetchHealthStatus, type HealthStatus } from '../services/healthService'

export type HealthCheckState =
  | { state: 'loading'; data: null; error: null }
  | { state: 'ready'; data: HealthStatus; error: null }
  | { state: 'error'; data: null; error: string }

export function useHealthCheck() {
  const [result, setResult] = useState<HealthCheckState>({
    state: 'loading',
    data: null,
    error: null,
  })
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setResult({ state: 'loading', data: null, error: null })
    setRefreshTick((tick) => tick + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    fetchHealthStatus(controller.signal)
      .then((data) => {
        setResult({ state: 'ready', data, error: null })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        const message = err instanceof Error ? err.message : 'Unable to reach backend service'
        setResult({ state: 'error', data: null, error: message })
      })

    return () => {
      controller.abort()
    }
  }, [refreshTick])

  return { ...result, refresh }
}
