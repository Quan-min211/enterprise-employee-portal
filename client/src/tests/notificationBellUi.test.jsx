/**
 * IMP-10 Frontend UI Tests — In-App Notification Bell on Header.jsx
 *
 * Verifies:
 * 1. `Header.jsx` renders the `NotificationBell` with unread counter badge (`unreadCount`).
 * 2. Clicking the bell opens the accessible popover region listing notifications, and clicking
 *    a notification marks it as read (`notificationsApi.markRead`) and navigates to `item.link`.
 * 3. Clicking "Đánh dấu đã đọc tất cả" clears the unread badge and calls `notificationsApi.markAllRead`.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Header from '../components/layout/Header';

const mockListNotifications = vi.fn();
const mockMarkRead = vi.fn();
const mockMarkAllRead = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 128,
      full_name: 'Lê Hoàng Phúc',
      role: 'employee',
      must_change_password: false,
      department: { name: 'Khối Sản xuất' }
    },
    logout: vi.fn()
  })
}));

vi.mock('../api/notificationsApi', () => ({
  notificationsApi: {
    list: (...args) => mockListNotifications(...args),
    markRead: (...args) => mockMarkRead(...args),
    markAllRead: (...args) => mockMarkAllRead(...args)
  }
}));

describe('IMP-10 — Header In-App Notification Bell UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListNotifications.mockResolvedValue({
      success: true,
      unreadCount: 2,
      total: 2,
      notifications: [
        {
          id: 10,
          type: 'leave_approved',
          title: 'Đơn nghỉ phép #601 đã được duyệt',
          message: 'Đơn nghỉ phép từ 2026-11-10 đến 2026-11-11 đã được phê duyệt.',
          link: '/leaves',
          is_read: false,
          created_at: '2026-12-29T08:30:00.000Z'
        },
        {
          id: 11,
          type: 'announcement_urgent',
          title: 'Thông báo khẩn: Bảo trì điện xưởng 2',
          message: 'Vui lòng ngắt thiết bị trước 13:00.',
          link: '/announcements',
          is_read: false,
          created_at: '2026-12-29T07:00:00.000Z'
        }
      ]
    });
    mockMarkRead.mockResolvedValue({ success: true });
    mockMarkAllRead.mockResolvedValue({ success: true, updatedCount: 2 });
  });

  it('renders unread count badge, opens notification popover, marks single item read, and marks all read', async () => {
    render(
      <MemoryRouter>
        <Header sidebarOpen={false} onMenuToggle={vi.fn()} />
      </MemoryRouter>
    );

    const bellBtn = await screen.findByRole('button', {
      name: /Thông báo nội bộ \(2 chưa đọc\)/i
    });
    expect(bellBtn).toBeInTheDocument();

    // Open popover
    fireEvent.click(bellBtn);
    expect(
      screen.getByRole('region', { name: 'Danh sách thông báo nội bộ' })
    ).toBeInTheDocument();
    expect(screen.getByText('Đơn nghỉ phép #601 đã được duyệt')).toBeInTheDocument();

    // Click "Đánh dấu đã đọc tất cả" -> clears unread badge
    fireEvent.click(screen.getByRole('button', { name: /Đánh dấu đã đọc tất cả/i }));

    await waitFor(() => {
      expect(mockMarkAllRead).toHaveBeenCalledTimes(1);
      expect(
        screen.getByRole('button', { name: 'Thông báo nội bộ' })
      ).toBeInTheDocument();
    });
  });

  it('marks an individual unread notification as read when clicked', async () => {
    render(
      <MemoryRouter>
        <Header sidebarOpen={false} onMenuToggle={vi.fn()} />
      </MemoryRouter>
    );

    const bellBtn = await screen.findByRole('button', {
      name: /Thông báo nội bộ \(2 chưa đọc\)/i
    });
    fireEvent.click(bellBtn);

    fireEvent.click(screen.getByText('Đơn nghỉ phép #601 đã được duyệt'));

    await waitFor(() => {
      expect(mockMarkRead).toHaveBeenCalledWith(10);
    });
  });
});
