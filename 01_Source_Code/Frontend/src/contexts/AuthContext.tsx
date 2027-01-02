import { clearReceipt } from '../continuity/receipt'
import { signOutContinuity } from '../continuity/store'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  fetchCurrentUser,
  loginUser,
  logoutUser,
  refreshSession,
  registerCitizen,
  verifyCitizenRegistrationOtp,
  type LoginPayload,
  type RegisterPayload,
  type UserProfile,
} from '../services/authService'

const AUTH_SYNC_STORAGE_KEY = 'gg_auth_sync'

function notifyAuthSync(action = "login"): void {
  try {
    localStorage.setItem(AUTH_SYNC_STORAGE_KEY, action + ":" + Date.now())
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

interface AuthContextValue {
  user: UserProfile | null
  status: AuthStatus
  sessionExpired: boolean
  login: (payload: LoginPayload) => Promise<UserProfile>
  register: (payload: RegisterPayload) => Promise<UserProfile>
  verifyRegistrationOtp: (payload: { email: string; otp: string }) => Promise<UserProfile>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [logoutFailed, setLogoutFailed] = useState(false)
  const [cleanupOwner, setCleanupOwner] = useState('')
  const [sessionExpired, setSessionExpired] = useState(false)

  const restoreSession = useCallback(async (signal?: AbortSignal) => {
    try {
      const me = await fetchCurrentUser(signal)
      setUser(me)
      setStatus('authenticated')
      setSessionExpired(false)
      return
    } catch {
      if (signal?.aborted) return
    }

    try {
      const refreshed = await refreshSession()
      setUser(refreshed.user)
      setStatus('authenticated')
      setSessionExpired(false)
    } catch {
      if (signal?.aborted) return
      setUser(null)
      setStatus('unauthenticated')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void restoreSession(controller.signal)

    const handleStorage = (event: StorageEvent) => {
      if (event.key === AUTH_SYNC_STORAGE_KEY) {
        if (event.newValue?.startsWith('logout:')) clearReceipt()
        void restoreSession()
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => {
      controller.abort()
      window.removeEventListener('storage', handleStorage)
    }
  }, [restoreSession])

  const login = useCallback(async (payload: LoginPayload): Promise<UserProfile> => {
    const res = await loginUser(payload)
    setUser(res.user)
    setStatus('authenticated')
    setSessionExpired(false)
    notifyAuthSync()
    return res.user
  }, [])

  const register = useCallback(async (payload: RegisterPayload): Promise<UserProfile> => {
    const res = await registerCitizen(payload)
    setUser(res.user)
    setStatus('authenticated')
    setSessionExpired(false)
    notifyAuthSync()
    return res.user
  }, [])

  const verifyRegistrationOtp = useCallback(
    async (payload: { email: string; otp: string }): Promise<UserProfile> => {
      const res = await verifyCitizenRegistrationOtp(payload)
      setUser(res.user)
      setStatus('authenticated')
      setSessionExpired(false)
      notifyAuthSync()
      return res.user
    },
    [],
  )

  const logout = useCallback(async () => {
    try {
      await logoutUser()
      setLogoutFailed(false)
    } catch {
      setLogoutFailed(true)
    } finally {
      setUser(null)
      setStatus('unauthenticated')
      setSessionExpired(false)
      notifyAuthSync('logout')
      clearReceipt()
      const owner = user?.user_id ?? cleanupOwner
      if (owner) {
        try {
          await signOutContinuity(owner)
          setCleanupOwner('')
        } catch {
          setCleanupOwner(owner)
          setLogoutFailed(true)
        }
      }
    }
  }, [user, cleanupOwner])

  const refreshUser = useCallback(async () => {
    await restoreSession()
  }, [restoreSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      sessionExpired,
      login,
      register,
      verifyRegistrationOtp,
      logout,
      refreshUser,
    }),
    [user, status, sessionExpired, login, register, verifyRegistrationOtp, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>
    {logoutFailed && <div role="alert" className="relative z-50 bg-[var(--color-surface)] p-3 text-[var(--color-ink)]">
      Sign-out could not be confirmed. Retry before leaving a shared device.
      <button type="button" className="ml-2 underline" onClick={() => void logout()}>Retry</button>
    </div>}
    {children}
  </AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext)
}
