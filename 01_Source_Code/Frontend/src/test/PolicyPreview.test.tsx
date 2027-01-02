import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import * as api from '../services/apiClient'
import { PolicyActivation } from '../components/PolicyActivation'

it('requires a valid preview of the current selection before activation', async () => {
  const post = vi.spyOn(api, 'apiPostFormData').mockRejectedValueOnce(new api.ApiError('Invalid field', 422))
    .mockResolvedValueOnce({ active: 'V1', changed: true, count: 1, missing: ['landmark'],
      samples: [{ submitted: '2027-01-02', days: 4, due: '2027-01-06', department: 'D001', missing: ['landmark'] }] })
  render(<PolicyActivation />)
  fireEvent.click(screen.getByText('Live policy updates'))
  const files = ['a', 'b', 'c', 'd'].map(name => new File(['csv'], name + '.csv'))
  fireEvent.change(screen.getByLabelText('Configuration CSVs'), { target: { files } })
  const form = vi.spyOn(FormData.prototype, 'getAll').mockReturnValue(files)
  try {
    fireEvent.submit(screen.getByText('Preview policy').closest('form')!)
    expect(await screen.findByText(/Active rules unchanged/)).toHaveTextContent('Invalid field')
    expect(screen.queryByText('Activate policy')).toBeNull()
    fireEvent.submit(screen.getByText('Retry').closest('form')!)
    expect(await screen.findByText(/2027-01-06/)).toHaveTextContent('Missing: landmark')
    expect(screen.getByText('Activate policy')).toBeEnabled()
    fireEvent.change(screen.getByLabelText('Policy version'), { target: { value: 'V3' } })
    expect(screen.queryByText('Activate policy')).toBeNull()
    expect(post.mock.calls.map(([path]) => path)).toEqual(Array(2).fill('/api/v1/live-policy/V2/preview'))
  } finally { form.mockRestore(); post.mockRestore() }
})
