import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createGrievance, createGrievanceWithEvidence, type GrievanceCreatePayload } from '../services/grievanceService'

const key = '43df3bc3-44a1-4614-a421-e25d9641c3a6'
const payload: GrievanceCreatePayload = {
  title: 'Broken water pipe', description: 'Water is leaking near the town hall.',
  language: 'English', category_id: 'C003', department_id: 'D002',
  analysis_token: 'synthetic.analysis.token',
  location: { district: 'Nanded', taluka: 'Nanded', village_or_city: 'Nanded' },
}
const reply = { grievance_id: 'GG-2026-000001' }

beforeEach(() => { document.cookie = 'gg_csrf_token=synthetic; path=/' })
afterEach(() => {
  document.cookie = 'gg_csrf_token=; Max-Age=0; path=/'
  vi.unstubAllGlobals()
})

it('reuses the key and token after auth refresh, with the refreshed CSRF cookie', async () => {
  const fetchMock = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockImplementationOnce(async () => {
      document.cookie = 'gg_csrf_token=rotated; path=/'
      return new Response(null, { status: 204 })
    })
    .mockResolvedValueOnce(Response.json(reply, { status: 201 }))
  vi.stubGlobal('fetch', fetchMock)
  expect(await createGrievance(payload, key)).toEqual(reply)
  const [initial, refresh, replay] = fetchMock.mock.calls
  expect(refresh[0]).toMatch(/auth\/refresh$/)
  expect(refresh[1]?.headers).not.toHaveProperty('Idempotency-Key')
  for (const [url, init] of [initial, replay]) {
    expect(url).toMatch(/api\/v1\/grievances$/)
    expect(init?.credentials).toBe('include')
    expect(init?.headers).toHaveProperty('Idempotency-Key', key)
    expect(init?.body).toBe(JSON.stringify(payload))
  }
  expect(initial[1]?.headers).toHaveProperty('X-CSRF-Token', 'synthetic')
  expect(replay[1]?.headers).toHaveProperty('X-CSRF-Token', 'rotated')
})

it.each([true, false])('preserves multipart evidence and CSRF with progress=%s', async (progress) => {
  const image = new File(['photo'], 'test.jpg', { type: 'image/jpeg' })
  const video = new File(['clip'], 'test.mp4', { type: 'video/mp4' })
  const headers = new Headers()
  const sent = vi.fn()
  class Upload {
    upload = {}
    status = 201
    responseText = JSON.stringify(reply)
    withCredentials = false
    onload = () => {}
    open = vi.fn()
    setRequestHeader = (name: string, value: string) => headers.set(name, value)
    send(body: FormData) {
      sent(body, this.withCredentials)
      this.onload()
    }
  }
  vi.stubGlobal('XMLHttpRequest', Upload)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toMatch(/grievances\/with-evidence$/)
    new Headers(init.headers).forEach((v, k) => headers.set(k, v))
    sent(init.body, init.credentials === 'include')
    return Response.json(reply, { status: 201 })
  }))
  await createGrievanceWithEvidence(payload, { images: [image], video }, {
    idempotencyKey: key, onProgress: progress ? vi.fn() : undefined,
  })
  expect(sent).toHaveBeenCalledTimes(1)
  const [body, credentials] = sent.mock.calls[0]
  expect(credentials).toBe(true)
  expect(headers.get('Idempotency-Key')).toBe(key)
  expect(headers.get('X-CSRF-Token')).toBe('synthetic')
  expect(headers.has('Content-Type')).toBe(false)
  expect(body.get('payload_json')).toBe(JSON.stringify(payload))
  expect(body.get('images')).toBe(image)
  expect(body.get('video')).toBe(video)
})
