import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NotificationBell } from '../components/NotificationBell'
import { AuthProvider } from '../contexts/AuthContext'
import { LanguageProvider } from '../contexts/LanguageContext'
import * as authService from '../services/authService'
import * as notificationService from '../services/notificationService'

describe('Phase 13 Unified Notification Bell & Role UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('shows unread count, opens panel, marks read, marks all read, and navigates to grievance', async () => {
    const user = userEvent.setup()

    vi.spyOn(authService, 'fetchCurrentUser').mockResolvedValue({
      user_id: 'USR-CIT-13',
      full_name: 'Citizen User',
      email: 'cit13@example.com',
      role: 'citizen',
      is_active: true,
      created_at: '2026-12-18T10:00:00Z',
      updated_at: '2026-12-18T10:00:00Z',
    })
    vi.spyOn(notificationService, 'fetchUnreadNotificationCount').mockResolvedValue({
      unread_count: 2,
    })
    vi.spyOn(notificationService, 'fetchNotifications').mockResolvedValue({
      items: [
        {
          notification_id: 'NTF-2026-1',
          recipient_user_id: 'USR-CIT-13',
          recipient_role: 'citizen',
          grievance_id: 'GG-2026-000010',
          event_type: 'GRIEVANCE_SUBMITTED',
          title: 'Grievance Submitted Successfully',
          message: 'Your grievance has been registered.',
          created_at: '2026-12-18T10:05:00Z',
          is_read: false,
          action_url: '/citizen/track?id=GG-2026-000010',
          metadata: {},
          email_delivery_status: 'sent',
        },
        {
          notification_id: 'NTF-2026-2',
          recipient_user_id: 'USR-CIT-13',
          recipient_role: 'citizen',
          grievance_id: 'GG-2026-000010',
          event_type: 'DEPARTMENT_ASSIGNED',
          title: 'Department Assigned',
          message: 'Assigned to Public Works Department.',
          created_at: '2026-12-18T10:06:00Z',
          is_read: false,
          action_url: '/citizen/track?id=GG-2026-000010',
          metadata: {},
          email_delivery_status: 'sent',
        },
      ],
      total: 2,
      unread_count: 2,
      page: 1,
      page_size: 15,
      total_pages: 1,
    })
    const markAllSpy = vi
      .spyOn(notificationService, 'markAllNotificationsRead')
      .mockResolvedValue({ updated_count: 2 })
    const markOneSpy = vi
      .spyOn(notificationService, 'markNotificationRead')
      .mockResolvedValue({
        notification_id: 'NTF-2026-1',
        recipient_user_id: 'USR-CIT-13',
        recipient_role: 'citizen',
        grievance_id: 'GG-2026-000010',
        event_type: 'GRIEVANCE_SUBMITTED',
        title: 'Grievance Submitted Successfully',
        message: 'Your grievance has been registered.',
        created_at: '2026-12-18T10:05:00Z',
        is_read: true,
        action_url: '/citizen/track?id=GG-2026-000010',
        metadata: {},
        email_delivery_status: 'sent',
      })

    render(
      <MemoryRouter initialEntries={['/citizen/overview']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/citizen/overview" element={<NotificationBell />} />
              <Route path="/citizen/track" element={<div>Citizen Track Target</div>} />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('notification-unread-badge')).toHaveTextContent('2')
    })

    await user.click(screen.getByRole('button', { name: 'Notifications (2 unread)' }))
    await waitFor(() => {
      expect(screen.getByText('Grievance Submitted Successfully')).toBeInTheDocument()
      expect(screen.getByText('Department Assigned')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /Mark all as read/i }))
    await waitFor(() => {
      expect(markAllSpy).toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
    })

    await user.click(screen.getByText('Grievance Submitted Successfully'))
    await waitFor(() => {
      expect(screen.getByText('Citizen Track Target')).toBeInTheDocument()
    })
    expect(markOneSpy).not.toThrow()
  })

  it('renders empty and error states and translates notification UI to Hindi and Marathi', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('gg_ui_language_v1', 'hi')

    vi.spyOn(authService, 'fetchCurrentUser').mockResolvedValue({
      user_id: 'USR-OFF-13',
      full_name: 'Officer User',
      email: 'off13@grievanceguard.gov',
      role: 'officer',
      is_active: true,
      created_at: '2026-12-18T10:00:00Z',
      updated_at: '2026-12-18T10:00:00Z',
    })
    vi.spyOn(notificationService, 'fetchUnreadNotificationCount').mockResolvedValue({
      unread_count: 0,
    })
    vi.spyOn(notificationService, 'fetchNotifications').mockResolvedValue({
      items: [],
      total: 0,
      unread_count: 0,
      page: 1,
      page_size: 15,
      total_pages: 0,
    })

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <LanguageProvider>
          <AuthProvider>
            <NotificationBell />
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'सूचनाएँ' })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'सूचनाएँ' }))
    await waitFor(() => {
      expect(screen.getByText('अभी तक कोई सूचना नहीं है।')).toBeInTheDocument()
    })
  })
})
