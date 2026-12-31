import { useCallback, useEffect, useState } from 'react'
import {
  fetchGrievances,
  type GrievanceFilters,
  type GrievanceListResponse,
} from '../services/grievanceService'

export type GrievancesQueryState =
  | { state: 'loading'; data: null; error: null }
  | { state: 'ready'; data: GrievanceListResponse; error: null }
  | { state: 'error'; data: null; error: string }

export function useGrievances(initialFilters: GrievanceFilters = { page: 1, page_size: 20 }) {
  const [filters, setFilters] = useState<GrievanceFilters>(initialFilters)
  const [result, setResult] = useState<GrievancesQueryState>({
    state: 'loading',
    data: null,
    error: null,
  })
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setResult({ state: 'loading', data: null, error: null })
    setRefreshTick((tick) => tick + 1)
  }, [])

  const updateFilters = useCallback((patch: Partial<GrievanceFilters>) => {
    setResult({ state: 'loading', data: null, error: null })
    setFilters((prev) => ({
      ...prev,
      ...patch,
      page: patch.page ?? 1,
    }))
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    fetchGrievances(filters, controller.signal)
      .then((data) => {
        setResult({ state: 'ready', data, error: null })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        const message =
          err instanceof Error ? err.message : 'Unable to load grievances from API'
        setResult({ state: 'error', data: null, error: message })
      })

    return () => {
      controller.abort()
    }
  }, [filters, refreshTick])

  return {
    ...result,
    filters,
    updateFilters,
    refresh,
  }
}
