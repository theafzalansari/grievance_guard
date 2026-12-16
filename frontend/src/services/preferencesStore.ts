export type RefreshIntervalSeconds = 0 | 30 | 60 | 300
export type PreferredLandingRoute =
  | '/app/overview'
  | '/app/grievances'
  | '/app/sla'
  | '/app/clusters'
export type TableDensity = 'comfortable' | 'compact'
export type DateTimeDisplayPreference = 'local' | 'iso'

export interface WorkspacePreferences {
  general: {
    refreshIntervalSeconds: RefreshIntervalSeconds
    preferredLandingPage: PreferredLandingRoute
    tableDensity: TableDensity
    dateTimeFormat: DateTimeDisplayPreference
  }
  notifications: {
    newGrievanceAlerts: boolean
    slaEscalationAlerts: boolean
    sensitiveGrievanceAlerts: boolean
    systemHealthAlerts: boolean
  }
}

export const PREFERENCES_STORAGE_KEY = 'gg_workspace_preferences_v1'

export const DEFAULT_WORKSPACE_PREFERENCES: WorkspacePreferences = {
  general: {
    refreshIntervalSeconds: 0,
    preferredLandingPage: '/app/overview',
    tableDensity: 'comfortable',
    dateTimeFormat: 'local',
  },
  notifications: {
    newGrievanceAlerts: true,
    slaEscalationAlerts: true,
    sensitiveGrievanceAlerts: true,
    systemHealthAlerts: true,
  },
}

export function loadWorkspacePreferences(): WorkspacePreferences {
  try {
    const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY)
    if (!raw) return DEFAULT_WORKSPACE_PREFERENCES
    const parsed = JSON.parse(raw) as Partial<WorkspacePreferences>
    return {
      general: {
        ...DEFAULT_WORKSPACE_PREFERENCES.general,
        ...(parsed.general ?? {}),
      },
      notifications: {
        ...DEFAULT_WORKSPACE_PREFERENCES.notifications,
        ...(parsed.notifications ?? {}),
      },
    }
  } catch {
    return DEFAULT_WORKSPACE_PREFERENCES
  }
}

export function saveWorkspacePreferences(prefs: WorkspacePreferences): WorkspacePreferences {
  try {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Ignore storage quota or private-mode errors
  }
  return prefs
}

export function resetWorkspacePreferences(): WorkspacePreferences {
  try {
    window.localStorage.removeItem(PREFERENCES_STORAGE_KEY)
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_WORKSPACE_PREFERENCES
}
