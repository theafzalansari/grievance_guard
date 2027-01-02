import { expect, it, vi } from 'vitest'
import { apiGet } from '../services/apiClient'

it('keeps traces and invalid JSON out of portal errors', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch')
  try {
    fetch.mockResolvedValueOnce(Response.json({ detail: 'Traceback: private details' }, { status: 500 }))
    await expect(apiGet('/cases')).rejects.toThrow(/temporarily unavailable/)
    fetch.mockResolvedValueOnce(new Response('<html>private details</html>'))
    await expect(apiGet('/cases')).rejects.toThrow(/temporarily unavailable/)
    fetch.mockResolvedValueOnce(Response.json({ detail: 'Complete required tasks first: Pipe (D002)' }, { status: 403 }))
    await expect(apiGet('/cases')).rejects.toThrow(/Pipe/)
  } finally { fetch.mockRestore() }
})

it('bounds a stalled response body and permits a fresh read', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch')
  try {
    fetch.mockImplementationOnce(async (_, options) => {
      const result = new Response()
      result.json = () => new Promise((_, reject) => {
        options?.signal?.addEventListener('abort', () => reject(new DOMException('Timeout', 'AbortError')))
      })
      return result
    })
    await expect(apiGet('/cases', undefined, 20)).rejects.toMatchObject({ status: 408 })
    fetch.mockResolvedValueOnce(Response.json({ ok: true }))
    await expect(apiGet('/cases')).resolves.toEqual({ ok: true })
  } finally { fetch.mockRestore() }
})
