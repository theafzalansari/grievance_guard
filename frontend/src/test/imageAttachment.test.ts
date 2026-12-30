import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createImageAttachment,
  ImageAttachmentError,
  MAX_IMAGE_BYTES,
  MAX_PREVIEW_IMAGE_BYTES,
} from '../services/imageAttachment'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('createImageAttachment', () => {
  it('rejects MIME types other than JPEG, PNG, and WebP', async () => {
    const file = new File(['not an image'], 'document.gif', { type: 'image/gif' })

    await expect(createImageAttachment(file)).rejects.toMatchObject({
      code: 'invalid_type',
    })
  })

  it('accepts a 2.5 MB source and resizes its preview to at most 1280px', async () => {
    class MockImage {
      naturalWidth = 2560
      naturalHeight = 1280
      width = this.naturalWidth
      height = this.naturalHeight
      onload: (() => void) | null = null
      onerror: (() => void) | null = null

      set src(_value: string) {
        this.onload?.()
      }
    }

    class MockURL extends URL {
      static createObjectURL = vi.fn(() => 'blob:photo')
      static revokeObjectURL = vi.fn()
    }

    const drawImage = vi.fn()
    vi.stubGlobal('Image', MockImage)
    vi.stubGlobal('URL', MockURL)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage,
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type, quality) => {
      expect(type).toBe('image/jpeg')
      expect(quality).toBe(0.8)
      callback(new Blob(['compressed image'], { type: 'image/jpeg' }))
    })

    const file = new File(['large source'], 'evidence.png', { type: 'image/png' })
    Object.defineProperty(file, 'size', { value: 2_500_000 })
    const attachment = await createImageAttachment(file)

    expect(attachment.mime_type).toBe('image/jpeg')
    expect(attachment.filename).toBe('evidence.jpg')
    expect(attachment.size_bytes).toBeLessThanOrEqual(MAX_PREVIEW_IMAGE_BYTES)
    expect(attachment.data_base64).toBe(btoa('compressed image'))
    expect(drawImage).toHaveBeenCalledWith(expect.any(MockImage), 0, 0, 1280, 640)
  })

  it('rejects when compression cannot produce an image under the size limit', async () => {
    class MockImage {
      naturalWidth = 2560
      naturalHeight = 1280
      width = this.naturalWidth
      height = this.naturalHeight
      onload: (() => void) | null = null
      onerror: (() => void) | null = null

      set src(_value: string) {
        this.onload?.()
      }
    }

    class MockURL extends URL {
      static createObjectURL = vi.fn(() => 'blob:photo')
      static revokeObjectURL = vi.fn()
    }

    vi.stubGlobal('Image', MockImage)
    vi.stubGlobal('URL', MockURL)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
      callback(new Blob([new Uint8Array(MAX_PREVIEW_IMAGE_BYTES + 1)], { type: 'image/jpeg' }))
    })

    const file = new File(['large source'], 'evidence.png', { type: 'image/png' })

    const error = await createImageAttachment(file).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ImageAttachmentError)
    expect(error).toMatchObject({ code: 'preview_too_large' })
  })

  it('rejects an original image larger than 5 MB before decoding it', async () => {
    const file = new File(['large source'], 'evidence.jpg', { type: 'image/jpeg' })
    Object.defineProperty(file, 'size', { value: MAX_IMAGE_BYTES + 1 })

    await expect(createImageAttachment(file)).rejects.toMatchObject({
      code: 'too_large',
    })
  })
})
