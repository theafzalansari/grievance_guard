const DEFAULT_TIMEOUT_MS = import.meta.env.PROD ? 30000 : 15000

// Production uses the browser's origin for both session cookies and the CSRF cookie.
export const API_BASE_URL: string = import.meta.env.PROD
  ? ''
  : (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ||
    'http://localhost:8000'

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    // Preserve actionable validation messages but never display provider traces or error documents.
    const unsafe = status >= 500 || message.length > 600 ||
      /[\r\n{}<>]|^\s*\[|traceback|stack trace|exception:|https?:\/\/|(?:Type|Syntax|Value|Runtime)Error:/i.test(message)
    super(unsafe ? 'The service is temporarily unavailable. Please try again shortly.' : message)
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
  try { return match ? decodeURIComponent(match[1]) : null } catch { return null }
}

let inflightRefresh: Promise<boolean> | null = null

async function tryRefreshAuthSession(): Promise<boolean> {
  if (inflightRefresh) return inflightRefresh
  inflightRefresh = (async () => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10000)
    try {
      const csrf = getCsrfTokenFromCookie()
      const headers: Record<string, string> = { Accept: 'application/json' }
      if (csrf) headers['X-CSRF-Token'] = csrf
      const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        signal: controller.signal,
        headers,
        credentials: 'include',
      })
      return res.ok
    } catch {
      return false
    } finally {
      clearTimeout(timeout)
      inflightRefresh = null
    }
  })()
  return inflightRefresh
}

async function fetchWithTimeout<T>(
  url: string,
  init: RequestInit,
  externalSignal?: AbortSignal,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  asBlob = false,
  allowAuthRetry = true,
): Promise<T> {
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
        return fetchWithTimeout<T>(url, init, externalSignal, timeoutMs, asBlob, false)
      }
    }

    if (!response.ok) throw new ApiError(await parseErrorMessage(response), response.status)
    if (response.status === 204) return undefined as T
    // Keep the timeout active until the payload has finished streaming.
    return (asBlob ? await response.blob() : await response.json()) as T
  } catch (err: unknown) {
    if (externalSignal?.aborted || err instanceof ApiError) throw err
    if (controller.signal.aborted) {
      throw new ApiError('The request timed out. Please check your connection and try again.', 408)
    }
    if (err && typeof err === 'object' && 'name' in err && err.name === 'SyntaxError') {
      throw new ApiError('We could not read the response. Please try again.', 502)
    }
    throw new ApiError('Unable to connect. Check your connection and try again.', 0)
  } finally {
    clearTimeout(timeoutId)
    externalSignal?.removeEventListener('abort', handleExternalAbort)
  }
}

export async function apiGet<T>(
  path: string,
  signal?: AbortSignal,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  return fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    },
    signal,
    timeoutMs,
  )
}

export async function apiPost<TResponse, TBody>(
  path: string,
  body: TBody,
  signal?: AbortSignal,
  timeoutMs?: number,
  idempotencyKey?: string,
): Promise<TResponse> {
  return fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }),
      },
      body: JSON.stringify(body),
    },
    signal,
    timeoutMs,
  )
}

/** POST a raw binary body (e.g. recorded audio). JSON `apiPost` behaviour is unchanged. */
export async function apiPostBinary<TResponse>(
  path: string,
  body: Blob,
  options: { contentType: string; timeoutMs?: number; signal?: AbortSignal },
): Promise<TResponse> {
  return fetchWithTimeout(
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
}

export async function apiPatch<TResponse, TBody>(
  path: string,
  body: TBody,
  signal?: AbortSignal,
): Promise<TResponse> {
  return fetchWithTimeout(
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
}

export async function apiPostForBlob<TBody>(
  path: string,
  body: TBody,
  signal?: AbortSignal,
  timeoutMs: number = 30000,
): Promise<Blob> {
  return fetchWithTimeout(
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
    true,
  )
}

export async function apiDelete<TResponse>(
  path: string,
  signal?: AbortSignal,
): Promise<TResponse> {
  return fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
      },
    },
    signal,
  )
}

export async function apiPostFormData<TResponse>(
  path: string,
  formData: FormData,
  options: {
    signal?: AbortSignal
    timeoutMs?: number
    idempotencyKey?: string
    onProgress?: (percent: number) => void
  } = {},
): Promise<TResponse> {
  const timeoutMs = options.timeoutMs ?? 120000
  if (typeof XMLHttpRequest !== 'undefined' && options.onProgress) {
    return new Promise<TResponse>((resolve, reject) => {
      if (options.signal?.aborted) return reject(new ApiError('Upload cancelled.', 499))
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${API_BASE_URL}${path}`, true)
      xhr.withCredentials = true
      xhr.timeout = timeoutMs
      xhr.setRequestHeader('Accept', 'application/json')
      if (options.idempotencyKey) xhr.setRequestHeader('Idempotency-Key', options.idempotencyKey)
      const csrf = getCsrfTokenFromCookie()
      if (csrf) {
        xhr.setRequestHeader('X-CSRF-Token', csrf)
      }

      const handleAbort = () => xhr.abort()
      options.signal?.addEventListener('abort', handleAbort, { once: true })

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          options.onProgress?.(Math.min(100, Math.round((evt.loaded / evt.total) * 100)))
        }
      }

      xhr.onload = () => {
        options.signal?.removeEventListener('abort', handleAbort)
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText) as TResponse)
          } catch {
            reject(new ApiError('Malformed response from server.', xhr.status))
          }
          return
        }
        try {
          const parsed = JSON.parse(xhr.responseText) as { detail?: unknown; error?: unknown }
          if (typeof parsed.detail === 'string') {
            reject(new ApiError(parsed.detail, xhr.status))
            return
          }
          if (typeof parsed.error === 'string') {
            reject(new ApiError(parsed.error, xhr.status))
            return
          }
        } catch {
          // Ignore non-JSON error
        }
        reject(new ApiError(`Request failed with status ${xhr.status}`, xhr.status))
      }

      xhr.onerror = () => {
        options.signal?.removeEventListener('abort', handleAbort)
        reject(new ApiError('Network error while uploading evidence.', 0))
      }
      xhr.ontimeout = () => {
        options.signal?.removeEventListener('abort', handleAbort)
        reject(new ApiError('The upload timed out. Please check your connection and try again.', 408))
      }
      xhr.onabort = () => {
        options.signal?.removeEventListener('abort', handleAbort)
        reject(new ApiError('Upload cancelled.', 499))
      }

      xhr.send(formData)
    })
  }

  return fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        ...(options.idempotencyKey && { 'Idempotency-Key': options.idempotencyKey }),
      },
      body: formData,
    },
    options.signal,
    timeoutMs,
  )
}
