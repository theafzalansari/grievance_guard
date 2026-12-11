import { useCallback, useEffect, useState } from 'react'
import {
  fetchCategories,
  fetchDepartments,
  type CategoryReference,
  type DepartmentDirectoryItem,
} from '../services/referenceService'

export type ReferenceDataState =
  | { state: 'loading'; categories: []; departments: []; error: null }
  | {
      state: 'ready'
      categories: CategoryReference[]
      departments: DepartmentDirectoryItem[]
      error: null
    }
  | { state: 'error'; categories: []; departments: []; error: string }

export function useReferenceData() {
  const [result, setResult] = useState<ReferenceDataState>({
    state: 'loading',
    categories: [],
    departments: [],
    error: null,
  })
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setResult({ state: 'loading', categories: [], departments: [], error: null })
    setRefreshTick((tick) => tick + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    Promise.all([fetchCategories(controller.signal), fetchDepartments(controller.signal)])
      .then(([catRes, deptRes]) => {
        setResult({
          state: 'ready',
          categories: catRes.items,
          departments: deptRes.items,
          error: null,
        })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to load categories and departments from the server.'
        setResult({ state: 'error', categories: [], departments: [], error: message })
      })

    return () => {
      controller.abort()
    }
  }, [refreshTick])

  return { ...result, refresh }
}
