import { useCallback, useEffect, useState } from 'react'
import { fetchDashboardSummary, type DashboardSummary } from '../services/dashboardService'

export type DashboardSummaryState =
  | { state: 'loading'; data: null; error: null }
  | { state: 'ready'; data: DashboardSummary; error: null }
  | { state: 'error'; data: null; error: string }

export function useDashboardSummary() {
  const [result, setResult] = useState<DashboardSummaryState>({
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

    fetchDashboardSummary(controller.signal)
      .then((data) => {
        setResult({ state: 'ready', data, error: null })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        const message =
          err instanceof Error ? err.message : 'Unable to load dashboard summary'
        setResult({ state: 'error', data: null, error: message })
      })

    return () => {
      controller.abort()
    }
  }, [refreshTick])

  return { ...result, refresh }
}
