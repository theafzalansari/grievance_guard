const DEFAULT_API_BASE_URL = 'http://localhost:8000'
const DEFAULT_TIMEOUT_MS = 15000

export const API_BASE_URL: string =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ||
  DEFAULT_API_BASE_URL

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown; error?: unknown }
    if (typeof body.detail === 'string') return body.detail
    if (Array.isArray(body.detail) && body.detail.length > 0) {
      const messages = body.detail
        .map((item) => {
          if (item && typeof item === 'object' && 'msg' in item && typeof item.msg === 'string') {
            return item.msg
          }
          return null
        })
        .filter((msg): msg is string => Boolean(msg))
      if (messages.length > 0) {
        return messages.join(' ')
      }
    }
    if (typeof body.error === 'string') return body.error
  } catch {
    // Ignore non-JSON error body
  }

  if (response.status === 503) {
    return 'The service is temporarily unavailable. Please try again shortly.'
  }
  if (response.status >= 500) {
    return 'An unexpected server error occurred. Please try again.'
  }
  return `Request failed with status ${response.status}`
}

function getCsrfTokenFromCookie(): string | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(/(?:^|;\s*)gg_csrf_token=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

let inflightRefresh: Promise<boolean> | null = null

async function tryRefreshAuthSession(): Promise<boolean> {
  if (inflightRefresh) return inflightRefresh
  inflightRefresh = (async () => {
    try {
      const csrf = getCsrfTokenFromCookie()
      const headers: Record<string, string> = { Accept: 'application/json' }
      if (csrf) headers['X-CSRF-Token'] = csrf
      const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        headers,
        credentials: 'include',
      })
      return res.ok
    } catch {
      return false
    } finally {
      inflightRefresh = null
    }
  })()
  return inflightRefresh
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  externalSignal?: AbortSignal,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  allowAuthRetry: boolean = true,
): Promise<Response> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  const handleExternalAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId)
      controller.abort()
    } else {
      externalSignal.addEventListener('abort', handleExternalAbort, { once: true })
    }
  }

  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  }
  const method = (init.method ?? 'GET').toUpperCase()
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const csrf = getCsrfTokenFromCookie()
    if (csrf && !headers['X-CSRF-Token']) {
      headers['X-CSRF-Token'] = csrf
    }
  }

  try {
    const response = await fetch(url, {
      ...init,
      headers,
      credentials: 'include',
      signal: controller.signal,
    })

    const isAuthEndpoint = url.includes('/api/v1/auth/')
    if (response.status === 401 && allowAuthRetry && !isAuthEndpoint && !externalSignal?.aborted) {
      const refreshed = await tryRefreshAuthSession()
      if (refreshed) {
        return fetchWithTimeout(url, init, externalSignal, timeoutMs, false)
      }
    }

    return response
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError' && !externalSignal?.aborted) {
      throw new ApiError('The request timed out. Please check your connection and try again.', 408)
    }
    throw err
  } finally {
    clearTimeout(timeoutId)
    externalSignal?.removeEventListener('abort', handleExternalAbort)
  }
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    },
    signal,
  )

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status)
  }

  return (await response.json()) as T
}

export async function apiPost<TResponse, TBody>(
  path: string,
  body: TBody,
  signal?: AbortSignal,
  timeoutMs?: number,
): Promise<TResponse> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    signal,
    timeoutMs,
  )

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status)
  }

  return (await response.json()) as TResponse
}

/** POST a raw binary body (e.g. recorded audio). JSON `apiPost` behaviour is unchanged. */
export async function apiPostBinary<TResponse>(
  path: string,
  body: Blob,
  options: { contentType: string; timeoutMs?: number; signal?: AbortSignal },
): Promise<TResponse> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': options.contentType,
      },
      body,
    },
    options.signal,
    options.timeoutMs,
  )

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status)
  }

  return (await response.json()) as TResponse
}

export async function apiPatch<TResponse, TBody>(
  path: string,
  body: TBody,
  signal?: AbortSignal,
): Promise<TResponse> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    signal,
  )

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status)
  }

  return (await response.json()) as TResponse
}

export async function apiPostForBlob<TBody>(
  path: string,
  body: TBody,
  signal?: AbortSignal,
  timeoutMs: number = 30000,
): Promise<Blob> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'POST',
      headers: {
        Accept: 'audio/mpeg, application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    signal,
    timeoutMs,
  )

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status)
  }

  return response.blob()
}

export async function apiDelete<TResponse>(
  path: string,
  signal?: AbortSignal,
): Promise<TResponse> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
      },
    },
    signal,
  )

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status)
  }

  return (await response.json()) as TResponse
}
