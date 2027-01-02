import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ErrorBoundary } from '../components/ErrorBoundary'
import App from '../App'

it('offers safe recovery after a render exception', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  function Broken(): never { throw Error('private detail') }
  try {
    render(<ErrorBoundary><Broken /></ErrorBoundary>)
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
    expect(screen.getByRole('button', { name: 'Reload' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(screen.queryByText(/private detail/)).toBeNull()
  } finally { log.mockRestore() }
})

it('routes unknown paths to the 404 with a home link', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('offline'))
  history.replaceState(null, '', '/no-such-portal')
  try {
    render(<App />)
    expect(await screen.findByText('404', {}, { timeout: 5000 })).toBeVisible()
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/')
  } finally {
    history.replaceState(null, '', '/')
    request.mockRestore()
  }
})
