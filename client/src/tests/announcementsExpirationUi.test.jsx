/**
 * IMP-06 Frontend UI Tests — Expired Announcements Hidden for Employees & Badged for Admin
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../contexts/ToastContext';
import Announcements from '../pages/Announcements';

const mockListAnnouncements = vi.fn();
let currentMockUser = null;

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: currentMockUser,
    loading: false
  })
}));

vi.mock('../api/announcementsApi', () => ({
  announcementsApi: {
    list: (...args) => mockListAnnouncements(...args),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn()
  }
}));

const renderAnnouncements = (user) => {
  currentMockUser = user;
  return render(
    <ToastProvider>
      <MemoryRouter>
        <Announcements />
      </MemoryRouter>
    </ToastProvider>
  );
};

describe('IMP-06 — Announcements Page Expiration Filter & Admin Badge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not request expired announcements or show the expired toggle for regular employees', async () => {
    mockListAnnouncements.mockResolvedValue({
      announcements: [
        {
          id: 1,
          title: 'Thông báo an toàn lao động còn hiệu lực',
          content: 'Toàn bộ nhân viên tuân thủ quy định bảo hộ tại xưởng.',
          priority: 'important',
          expires_at: '2099-12-31T00:00:00.000Z',
          is_expired: false,
          created_at: '2026-12-18T08:00:00.000Z',
          author: { id: 1, full_name: 'Ban Quản Trị' }
        }
      ],
      total: 1,
      totalPages: 1,
      page: 1
    });

    renderAnnouncements({
      id: 128,
      full_name: 'Lê Hoàng Phúc',
      role: 'employee'
    });

    expect(
      await screen.findByText('Thông báo an toàn lao động còn hiệu lực')
    ).toBeInTheDocument();

    expect(screen.queryByLabelText(/Hiển thị tin hết hạn/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Đã hết hạn')).not.toBeInTheDocument();
    expect(mockListAnnouncements).toHaveBeenCalledWith({
      priority: undefined,
      page: 1,
      limit: 10
    });
  });

  it('displays "Đã hết hạn" badge for Admin and allows toggling expired announcements off', async () => {
    mockListAnnouncements.mockResolvedValue({
      announcements: [
        {
          id: 10,
          title: 'Thông báo lịch nghỉ lễ đang hiệu lực',
          content: 'Nội dung thông báo còn hạn hiển thị bình thường.',
          priority: 'normal',
          expires_at: '2099-12-31T00:00:00.000Z',
          is_expired: false,
          created_at: '2026-12-20T08:00:00.000Z',
          author: { id: 1, full_name: 'Nguyễn Minh Quân' }
        },
        {
          id: 11,
          title: 'Thông báo bảo trì cũ đã quá hạn',
          content: 'Nội dung bảo trì tháng trước đã hết hạn.',
          priority: 'urgent',
          expires_at: '2020-01-15T00:00:00.000Z',
          is_expired: true,
          created_at: '2020-01-01T08:00:00.000Z',
          author: { id: 1, full_name: 'Nguyễn Minh Quân' }
        }
      ],
      total: 2,
      totalPages: 1,
      page: 1
    });

    renderAnnouncements({
      id: 1,
      full_name: 'Nguyễn Minh Quân',
      role: 'admin'
    });

    expect(await screen.findByText('Thông báo bảo trì cũ đã quá hạn')).toBeInTheDocument();
    expect(screen.getAllByText('Đã hết hạn')).toHaveLength(1);
    expect(mockListAnnouncements).toHaveBeenCalledWith({
      priority: undefined,
      include_expired: 'true',
      page: 1,
      limit: 10
    });

    // Unchecking "Hiển thị tin hết hạn" re-fetches without include_expired
    const toggle = screen.getByLabelText(/Hiển thị tin hết hạn/i);
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(mockListAnnouncements).toHaveBeenLastCalledWith({
        priority: undefined,
        page: 1,
        limit: 10
      });
    });
  });
});
