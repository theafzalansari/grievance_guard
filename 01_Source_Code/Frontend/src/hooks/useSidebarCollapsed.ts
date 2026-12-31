import { useCallback, useState } from 'react'

const STORAGE_KEY = 'gg_sidebar_collapsed'

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(readCollapsed)

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
      } catch {
        // storage unavailable (private mode, quota) — state still toggles
      }
      return next
    })
  }, [])

  return [collapsed, toggleCollapsed] as const
}
