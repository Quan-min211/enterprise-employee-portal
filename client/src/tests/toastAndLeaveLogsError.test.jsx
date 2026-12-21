/**
 * IMP-03 Regression Tests — ToastContext normalization & LeaveRequests approval-log error handling
 *
 * Verifies:
 * 1. Clicking "Lịch sử" in `LeaveRequests.jsx` when `leavesApi.getLogs` fails renders a string error toast
 *    without crashing React ("Objects are not valid as a React child").
 * 2. `ToastProvider` / `normalizeToastInput` safely normalizes both `(message, type)` strings and legacy
 *    `{ type, message }` / `Error` objects into safe string children.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider, useToast, normalizeToastInput } from '../contexts/ToastContext';

const mockGetLogs = vi.fn();
const mockListLeaves = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 101,
      full_name: 'Lê Hoàng Phúc',
      employee_code: 'FSV-PROD-128',
      role: 'employee',
      department_id: 3
    },
    loading: false
  })
}));

vi.mock('../api/leavesApi', () => ({
  leavesApi: {
    list: (...args) => mockListLeaves(...args),
    getLogs: (...args) => mockGetLogs(...args),
    create: vi.fn(),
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
    list: vi.fn().mockResolvedValue({ employees: [] })
  }
}));

function ToastTriggerHarness() {
  const { pushToast } = useToast();
  return (
    <section>
      <button
        type="button"
        onClick={() => pushToast('Lưu dữ liệu thành công.', 'success')}
      >
        Trigger String Toast
      </button>
      <button
        type="button"
        onClick={() => pushToast({ type: 'error', message: 'Lỗi định dạng Object cũ.' })}
      >
        Trigger Object Toast
      </button>
    </section>
  );
}

describe('IMP-03 — ToastContext & LeaveRequests Approval Log Error Handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListLeaves.mockResolvedValue({
      requests: [
        {
          id: 42,
          user_id: 101,
          request_type: 'leave',
          leave_type: 'annual',
          start_date: '2026-10-12',
          end_date: '2026-10-13',
          day_count: 2,
          reason: 'Nghỉ phép năm giải quyết việc cá nhân',
          status: 'pending',
          applicant: {
            id: 101,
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
  });

  it('normalizes string, { type, message } object, Error instance, and invalid types safely', () => {
    expect(normalizeToastInput('Đã duyệt đơn.', 'success')).toEqual({
      message: 'Đã duyệt đơn.',
      type: 'success'
    });
    expect(normalizeToastInput({ type: 'error', message: 'Không thể kết nối máy chủ.' })).toEqual({
      message: 'Không thể kết nối máy chủ.',
      type: 'error'
    });
    expect(normalizeToastInput(new Error('Network timeout'), 'warning')).toEqual({
      message: 'Network timeout',
      type: 'warning'
    });
    expect(normalizeToastInput('Thông báo mặc định', 'unknown_variant')).toEqual({
      message: 'Thông báo mặc định',
      type: 'info'
    });
    expect(normalizeToastInput({ foo: 'bar' })).toEqual({
      message: '',
      type: 'info'
    });
  });

  it('renders both standard string toasts and defensive object payloads without crashing React', () => {
    render(
      <ToastProvider>
        <ToastTriggerHarness />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger String Toast' }));
    expect(screen.getByText('Lưu dữ liệu thành công.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Object Toast' }));
    expect(screen.getByText('Lỗi định dạng Object cũ.')).toBeInTheDocument();

    const closeButtons = screen.getAllByRole('button', { name: 'Đóng thông báo' });
    fireEvent.click(closeButtons[0]);
    expect(screen.queryByText('Lưu dữ liệu thành công.')).not.toBeInTheDocument();
  });

  it('displays an error toast without crashing when LeaveRequests fails to load approval logs', async () => {
    mockGetLogs.mockRejectedValueOnce(new Error('Máy chủ từ chối truy cập lịch sử duyệt.'));

    const LeaveRequests = (await import('../pages/LeaveRequests.jsx')).default;

    render(
      <ToastProvider>
        <MemoryRouter>
          <LeaveRequests />
        </MemoryRouter>
      </ToastProvider>
    );

    const historyButton = await screen.findByRole('button', {
      name: /Xem lịch sử xử lý đơn số 42/i
    });
    fireEvent.click(historyButton);

    await waitFor(() => {
      expect(mockGetLogs).toHaveBeenCalledWith(42);
      expect(
        screen.getByText('Máy chủ từ chối truy cập lịch sử duyệt.')
      ).toBeInTheDocument();
    });
  });
});
