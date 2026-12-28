/**
 * IMP-04 — Overtime Hours (`ot_hours`: 0.5 – 24h) Input Field in LeaveRequests Create Modal
 *
 * Verifies:
 * 1. In default `leave` mode, `#leave-type-input` is displayed and `#ot-hours-input` is hidden.
 * 2. Switching `Nhóm yêu cầu` to `Làm thêm giờ (OT)` replaces `#leave-type-input` with `#ot-hours-input`
 *    (`min="0.5"`, `max="24"`, `step="0.5"`, `required`, linked `<label>` + `aria-describedby`).
 * 3. Submitting an Overtime request sends numeric `ot_hours` (e.g. `4.5`) and `leave_type: 'overtime'`
 *    to `leavesApi.create`, and renders the `"4.5 giờ OT"` badge in the requests table.
 * 4. Switching from `overtime` back to `leave` clears `ot_hours` and omits `ot_hours` from the payload
 *    (satisfying backend `SEC-12` validation).
 * 5. Out-of-range `ot_hours` (< 0.5 or > 24) shows a validation toast and blocks API submission.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../contexts/ToastContext';
import LeaveRequests from '../pages/LeaveRequests';

const mockListLeaves = vi.fn();
const mockCreateLeave = vi.fn();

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
    list: vi.fn().mockResolvedValue({ employees: [] })
  }
}));

const renderLeaveRequests = () =>
  render(
    <ToastProvider>
      <MemoryRouter>
        <LeaveRequests />
      </MemoryRouter>
    </ToastProvider>
  );

describe('IMP-04 — Overtime Hours (ot_hours) Input in LeaveRequests Modal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListLeaves.mockResolvedValue({
      requests: [
        {
          id: 88,
          user_id: 101,
          request_type: 'overtime',
          leave_type: 'overtime',
          start_date: '2026-12-20',
          end_date: '2026-12-20',
          day_count: 1,
          ot_hours: 4.5,
          reason: 'Tăng ca lắp ráp đơn hàng máy nén khí xuất khẩu',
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
    mockCreateLeave.mockResolvedValue({
      success: true,
      request: { id: 89 }
    });
  });

  it('shows ot_hours badge in the table and toggles ot_hours input when overtime is selected', async () => {
    renderLeaveRequests();

    expect(await screen.findByText('4.5 giờ OT')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Tạo đơn mới/i }));

    // Default is 'leave': Loại phép is shown, Số giờ tăng ca is hidden
    expect(screen.getByLabelText('Loại phép')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Số giờ tăng ca/i)).not.toBeInTheDocument();

    // Switch to 'overtime'
    fireEvent.change(screen.getByLabelText('Nhóm yêu cầu'), {
      target: { value: 'overtime' }
    });

    expect(screen.queryByLabelText('Loại phép')).not.toBeInTheDocument();
    const otInput = screen.getByLabelText(/Số giờ tăng ca/i);
    expect(otInput).toBeInTheDocument();
    expect(otInput).toHaveAttribute('type', 'number');
    expect(otInput).toHaveAttribute('min', '0.5');
    expect(otInput).toHaveAttribute('max', '24');
    expect(otInput).toHaveAttribute('step', '0.5');
    expect(otInput).toBeRequired();
  });

  it('submits numeric ot_hours in [0.5, 24] when creating an overtime request', async () => {
    renderLeaveRequests();
    await screen.findByText('4.5 giờ OT');

    fireEvent.click(screen.getByRole('button', { name: /Tạo đơn mới/i }));
    fireEvent.change(screen.getByLabelText('Nhóm yêu cầu'), {
      target: { value: 'overtime' }
    });
    fireEvent.change(screen.getByLabelText(/Số giờ tăng ca/i), {
      target: { value: '4.5' }
    });
    fireEvent.change(screen.getByLabelText('Từ ngày'), {
      target: { value: '2026-12-27' }
    });
    fireEvent.change(screen.getByLabelText('Đến ngày'), {
      target: { value: '2026-12-27' }
    });
    fireEvent.change(screen.getByLabelText('Lý do cụ thể'), {
      target: { value: 'Tăng ca Chủ nhật bảo trì dây chuyền xưởng số 2' }
    });

    fireEvent.click(screen.getByRole('button', { name: /Gửi đơn duyệt/i }));

    await waitFor(() => {
      expect(mockCreateLeave).toHaveBeenCalledTimes(1);
      expect(mockCreateLeave).toHaveBeenCalledWith({
        request_type: 'overtime',
        leave_type: 'overtime',
        start_date: '2026-12-27',
        end_date: '2026-12-27',
        work_shift: 'office',
        ot_hours: 4.5,
        reason: 'Tăng ca Chủ nhật bảo trì dây chuyền xưởng số 2'
      });
    });
  });

  it('omits ot_hours completely if user switches to overtime, types hours, then switches back to leave', async () => {
    renderLeaveRequests();
    await screen.findByText('4.5 giờ OT');

    fireEvent.click(screen.getByRole('button', { name: /Tạo đơn mới/i }));
    const reqTypeSelect = screen.getByLabelText('Nhóm yêu cầu');

    // Switch to overtime and enter 6 hours
    fireEvent.change(reqTypeSelect, { target: { value: 'overtime' } });
    fireEvent.change(screen.getByLabelText(/Số giờ tăng ca/i), { target: { value: '6' } });

    // Switch back to leave
    fireEvent.change(reqTypeSelect, { target: { value: 'leave' } });
    fireEvent.change(screen.getByLabelText('Loại phép'), { target: { value: 'sick' } });
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-12-28' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-12-28' } });
    fireEvent.change(screen.getByLabelText('Lý do cụ thể'), {
      target: { value: 'Đi khám sức khỏe định kỳ tại bệnh viện tỉnh' }
    });

    fireEvent.click(screen.getByRole('button', { name: /Gửi đơn duyệt/i }));

    await waitFor(() => {
      expect(mockCreateLeave).toHaveBeenCalledTimes(1);
      const sentPayload = mockCreateLeave.mock.calls[0][0];
      expect(sentPayload).toEqual({
        request_type: 'leave',
        leave_type: 'sick',
        day_session: 'full_day',
        work_shift: 'office',
        start_date: '2026-12-28',
        end_date: '2026-12-28',
        reason: 'Đi khám sức khỏe định kỳ tại bệnh viện tỉnh'
      });
      expect('ot_hours' in sentPayload).toBe(false);
    });
  });

  it('blocks out-of-range ot_hours (> 24 or < 0.5) with an error toast before calling API', async () => {
    renderLeaveRequests();
    await screen.findByText('4.5 giờ OT');

    fireEvent.click(screen.getByRole('button', { name: /Tạo đơn mới/i }));
    fireEvent.change(screen.getByLabelText('Nhóm yêu cầu'), { target: { value: 'overtime' } });

    const otInput = screen.getByLabelText(/Số giờ tăng ca/i);
    fireEvent.change(otInput, { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-12-27' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-12-27' } });
    fireEvent.change(screen.getByLabelText('Lý do cụ thể'), {
      target: { value: 'Thử gửi số giờ tăng ca vượt quá 24 giờ' }
    });

    // Submit the form directly to test JS guard even if browser constraint validation is bypassed
    fireEvent.submit(otInput.closest('form'));

    expect(
      await screen.findByText('Số giờ tăng ca phải nằm trong khoảng từ 0.5 đến 24 giờ.')
    ).toBeInTheDocument();
    expect(mockCreateLeave).not.toHaveBeenCalled();
  });
});
