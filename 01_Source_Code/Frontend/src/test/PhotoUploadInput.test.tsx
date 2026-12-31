import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PhotoUploadInput } from '../components/PhotoUploadInput'
import * as imageAttachmentService from '../services/imageAttachment'

const ATTACHMENT: imageAttachmentService.GrievanceAttachment = {
  id: 'photo-1',
  filename: 'evidence.jpg',
  mime_type: 'image/jpeg',
  data_base64: 'aGVsbG8=',
  size_bytes: 5,
}

function renderPhotoInput(initialAttachments: imageAttachmentService.GrievanceAttachment[] = []) {
  function Harness() {
    const [attachments, setAttachments] = useState(initialAttachments)
    return (
      <PhotoUploadInput
        attachments={attachments}
        language="English"
        onChange={setAttachments}
      />
    )
  }

  return render(<Harness />)
}

function choosePhotos(files: File[]) {
  fireEvent.change(screen.getByLabelText('Photos'), { target: { files } })
}

describe('PhotoUploadInput', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('offers live camera and gallery selection with the expected file input constraints', async () => {
    const user = userEvent.setup()
    renderPhotoInput()
    expect(screen.getByText(/taken in the last 5 days/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add Photo' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Take Live Photo' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Choose from Gallery' })).toBeInTheDocument()
    expect(screen.getByLabelText('Camera')).toHaveAttribute('accept', 'image/*')
    expect(screen.getByLabelText('Camera')).toHaveAttribute('capture', 'environment')
    expect(screen.getByLabelText('Photos')).toHaveAttribute('multiple')

    await user.click(screen.getByRole('menuitem', { name: 'Take Live Photo' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('adds a preview and removes it', async () => {
    const user = userEvent.setup()
    vi.spyOn(imageAttachmentService, 'createImageAttachment').mockResolvedValue(ATTACHMENT)
    renderPhotoInput()

    await user.click(screen.getByRole('button', { name: 'Add Photo' }))
    await user.click(screen.getByRole('menuitem', { name: 'Choose from Gallery' }))
    choosePhotos([new File(['image'], 'evidence.jpg', { type: 'image/jpeg' })])

    expect(await screen.findByRole('img', { name: 'evidence.jpg' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove photo evidence.jpg' }))
    await waitFor(() => {
      expect(screen.queryByRole('img', { name: 'evidence.jpg' })).not.toBeInTheDocument()
    })
  })

  it('shows an error when more than three photos are selected', async () => {
    const user = userEvent.setup()
    const attachments = [1, 2, 3].map((index) => ({
      ...ATTACHMENT,
      id: `photo-${index}`,
    }))
    renderPhotoInput(attachments)

    await user.click(screen.getByRole('button', { name: 'Add Photo' }))
    await user.click(screen.getByRole('menuitem', { name: 'Choose from Gallery' }))
    choosePhotos([new File(['image'], 'extra.jpg', { type: 'image/jpeg' })])

    expect(await screen.findByRole('alert')).toHaveTextContent('up to 3 photos')
  })

  it('shows an error for an invalid file type', async () => {
    const user = userEvent.setup()
    renderPhotoInput()

    await user.click(screen.getByRole('button', { name: 'Add Photo' }))
    await user.click(screen.getByRole('menuitem', { name: 'Choose from Gallery' }))
    choosePhotos([new File(['not an image'], 'document.gif', { type: 'image/gif' })])

    expect(await screen.findByRole('alert')).toHaveTextContent('JPEG, PNG, or WebP')
  })

  it('shows an error for a photo larger than 5 MB', async () => {
    const user = userEvent.setup()
    renderPhotoInput()

    await user.click(screen.getByRole('button', { name: 'Add Photo' }))
    await user.click(screen.getByRole('menuitem', { name: 'Choose from Gallery' }))
    const oversized = new File(['image'], 'large.jpg', { type: 'image/jpeg' })
    Object.defineProperty(oversized, 'size', { value: imageAttachmentService.MAX_IMAGE_BYTES + 1 })
    choosePhotos([oversized])

    expect(await screen.findByRole('alert')).toHaveTextContent('5 MB or smaller')
  })

  it('closes the menu on Escape and outside pointer interaction', async () => {
    const user = userEvent.setup()
    renderPhotoInput()

    await user.click(screen.getByRole('button', { name: 'Add Photo' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add Photo' }))
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})
