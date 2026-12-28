/**
 * IMP-09 Frontend UI Tests — Half-Day Leave (`morning` / `afternoon` = 0.5) & Factory Work Shift (`office` / `shift_1..3`)
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../contexts/ToastContext';
import LeaveRequests from '../pages/LeaveRequests';
import Profile from '../pages/Profile';

const mockListLeaves = vi.fn();
const mockCreateLeave = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 128,
      full_name: 'Lê Hoàng Phúc',
      employee_code: 'FSV-PROD-128',
      role: 'employee',
      position: 'Công nhân vận hành máy nén',
      work_shift: 'shift_1',
      department_id: 3,
      department: { id: 3, name: 'Khối Sản xuất' }
    },
    loading: false,
    refreshUser: vi.fn()
  })
}));

vi.mock('../api/leavesApi', () => ({
  leavesApi: {
    list: (...args) => mockListLeaves(...args),
    create: (...args) => mockCreateLeave(...args),
    getLogs: vi.fn().mockResolvedValue({ logs: [] }),
    updateStatus: vi.fn(),
    cancel: vi.fn(),
    exportCsv: vi.fn()
  }
}));

vi.mock('../api/departmentsApi', () => ({
  departmentsApi: {
    list: vi.fn().mockResolvedValue({ departments: [] })
  }
}));

vi.mock('../api/employeesApi', () => ({
  employeesApi: {
    list: vi.fn().mockResolvedValue({ employees: [] }),
    updateMe: vi.fn(),
    changePassword: vi.fn()
  }
}));

describe('IMP-09 — Half-Day Leave Session & Factory Work Shift UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListLeaves.mockResolvedValue({
      requests: [
        {
          id: 301,
          user_id: 128,
          request_type: 'leave',
          leave_type: 'annual',
          day_session: 'morning',
          work_shift: 'shift_1',
          start_date: '2026-10-13',
          end_date: '2026-10-13',
          day_count: 0.5,
          reason: 'Xin nghỉ buổi sáng Ca 1 đi khám bệnh',
          status: 'pending',
          applicant: {
            id: 128,
            full_name: 'Lê Hoàng Phúc',
            employee_code: 'FSV-PROD-128',
            department: { id: 3, name: 'Khối Sản xuất' }
          }
        }
      ],
      total: 1,
      totalPages: 1,
      page: 1
    });
    mockCreateLeave.mockResolvedValue({
      success: true,
      request: { id: 302 }
    });
  });

  it('displays half-day session & shift badges, auto-locks end_date for half-day leave, and defaults work_shift from user profile', async () => {
    render(
      <ToastProvider>
        <MemoryRouter>
          <LeaveRequests />
        </MemoryRouter>
      </ToastProvider>
    );

    expect(await screen.findByText('Buổi sáng (0.5)')).toBeInTheDocument();
    expect(screen.getAllByText('Ca 1').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Tạo đơn mới/i }));

    // Defaults to user's assigned factory shift ('shift_1')
    const shiftSelect = screen.getByLabelText('Ca làm việc áp dụng');
    expect(shiftSelect).toHaveValue('shift_1');

    // Select half-day afternoon -> end_date locks and mirrors start_date
    fireEvent.change(screen.getByLabelText('Thời lượng nghỉ'), {
      target: { value: 'afternoon' }
    });
    fireEvent.change(screen.getByLabelText('Từ ngày'), {
      target: { value: '2026-10-20' }
    });

    const endDateInput = screen.getByLabelText('Đến ngày');
    expect(endDateInput).toBeDisabled();
    expect(endDateInput).toHaveValue('2026-10-20');

    // Switch shift to Ca 2 ('shift_2')
    fireEvent.change(shiftSelect, { target: { value: 'shift_2' } });
    fireEvent.change(screen.getByLabelText('Lý do cụ thể'), {
      target: { value: 'Xin nghỉ nửa buổi chiều Ca 2 giải quyết việc gia đình' }
    });

    fireEvent.click(screen.getByRole('button', { name: /Gửi đơn duyệt/i }));

    await waitFor(() => {
      expect(mockCreateLeave).toHaveBeenCalledWith({
        request_type: 'leave',
        leave_type: 'annual',
        day_session: 'afternoon',
        work_shift: 'shift_2',
        start_date: '2026-10-20',
        end_date: '2026-10-20',
        reason: 'Xin nghỉ nửa buổi chiều Ca 2 giải quyết việc gia đình'
      });
    });
  });

  it('displays the assigned factory shift label on the personal Profile page', () => {
    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>
    );

    expect(screen.getByText('Ca làm việc')).toBeInTheDocument();
    expect(screen.getByText(/Ca 1 — Sáng \(06:00 – 14:00\)/i)).toBeInTheDocument();
  });
});
