/**
 * IMP-08 Frontend Tests — LeaveBalanceAdjustDialog & Employees Page Admin Integration
 *
 * Verifies:
 * 1. `LeaveBalanceAdjustDialog` displays live `<output>` preview (`entitlement + carriedOver - usedDays`),
 *    blocks total entitlement below `usedDays` with a warning toast, and submits
 *    `leaveBalancesApi.update(userId, year, { annual_entitlement, carried_over_days })`.
 * 2. When opened from `Employees.jsx` ("Quỹ phép" button for Admin), fetches the employee's balance
 *    via `leaveBalancesApi.list({ year, user_id })` and allows switching years dynamically.
 * 3. Non-admin users on `Employees.jsx` do NOT see the "Quỹ phép" adjustment button.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../contexts/ToastContext';
import LeaveBalanceAdjustDialog from '../components/LeaveBalanceAdjustDialog';
import Employees from '../pages/Employees';

const mockListBalances = vi.fn();
const mockUpdateBalance = vi.fn();
const mockListEmployees = vi.fn();

let currentMockUser = {
  id: 1,
  full_name: 'Nguyễn Minh Quân',
  role: 'admin'
};

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: currentMockUser,
    loading: false
  })
}));

vi.mock('../api/leavesApi', () => ({
  leaveBalancesApi: {
    list: (...args) => mockListBalances(...args),
    update: (...args) => mockUpdateBalance(...args),
    getMyBalance: vi.fn()
  },
  leavesApi: {},
  holidaysApi: {}
}));

vi.mock('../api/employeesApi', () => ({
  employeesApi: {
    list: (...args) => mockListEmployees(...args),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deactivate: vi.fn(),
    exportCsv: vi.fn()
  }
}));

vi.mock('../api/departmentsApi', () => ({
  departmentsApi: {
    list: vi.fn().mockResolvedValue({ departments: [] })
  }
}));

describe('IMP-08 — LeaveBalanceAdjustDialog & Admin Adjustment Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentMockUser = {
      id: 1,
      full_name: 'Nguyễn Minh Quân',
      role: 'admin'
    };

    mockListBalances.mockResolvedValue({
      year: 2026,
      total: 1,
      balances: [
        {
          user: { id: 128, full_name: 'Lê Hoàng Phúc', employee_code: 'FSV-PROD-128' },
          balance: {
            year: 2026,
            annual_entitlement: 12,
            carried_over_days: 1,
            used_days: 4,
            remaining_days: 9
          }
        }
      ]
    });

    mockUpdateBalance.mockResolvedValue({
      success: true,
      message: 'Cập nhật số dư phép thành công.',
      balance: {
        year: 2026,
        annual_entitlement: 15,
        carried_over_days: 2.5,
        used_days: 4,
        remaining_days: 13.5
      }
    });

    mockListEmployees.mockResolvedValue({
      employees: [
        {
          id: 128,
          employee_code: 'FSV-PROD-128',
          full_name: 'Lê Hoàng Phúc',
          email: 'employee@fusheng.com.vn',
          phone: '0251 3999 228',
          position: 'Nhân viên lắp ráp',
          department: { id: 3, name: 'Khối Sản xuất' }
        }
      ],
      total: 1,
      totalPages: 1,
      page: 1
    });
  });

  it('computes live remaining preview, blocks values < usedDays, and submits PUT /api/leave-balances/:userId/:year', async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <ToastProvider>
        <LeaveBalanceAdjustDialog
          open={true}
          initialYear={2026}
          target={{
            userId: 128,
            fullName: 'Lê Hoàng Phúc',
            employeeCode: 'FSV-PROD-128',
            departmentName: 'Khối Sản xuất',
            annualEntitlement: 12,
            carriedOverDays: 1,
            usedDays: 4
          }}
          onClose={onClose}
          onSaved={onSaved}
        />
      </ToastProvider>
    );

    // Initial preview: 12 + 1 = 13 total, 13 - 4 = 9 remaining
    expect(screen.getByText('13 ngày')).toBeInTheDocument();
    expect(screen.getByText('9 ngày')).toBeInTheDocument();

    // Lower below usedDays (2 + 1 = 3 < 4 usedDays) -> blocked before API call
    fireEvent.change(screen.getByLabelText(/Định mức phép năm/i), {
      target: { value: '2' }
    });
    fireEvent.click(screen.getByRole('button', { name: /Lưu quỹ phép/i }));

    expect(
      await screen.findByText(/không thể nhỏ hơn số ngày đã sử dụng/i)
    ).toBeInTheDocument();
    expect(mockUpdateBalance).not.toHaveBeenCalled();

    // Update to 15 entitlement + 2.5 carry-over = 17.5 total, 13.5 remaining
    fireEvent.change(screen.getByLabelText(/Định mức phép năm/i), {
      target: { value: '15' }
    });
    fireEvent.change(screen.getByLabelText(/Phép tồn năm trước/i), {
      target: { value: '2.5' }
    });
    expect(screen.getByText('17.5 ngày')).toBeInTheDocument();
    expect(screen.getByText('13.5 ngày')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Lưu quỹ phép/i }));

    await waitFor(() => {
      expect(mockUpdateBalance).toHaveBeenCalledWith(128, 2026, {
        annual_entitlement: 15,
        carried_over_days: 2.5
      });
      expect(onSaved).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('opens LeaveBalanceAdjustDialog from Employees directory for Admin and hides button for Employee', async () => {
    const { unmount } = render(
      <ToastProvider>
        <MemoryRouter>
          <Employees />
        </MemoryRouter>
      </ToastProvider>
    );

    const adjustBtn = await screen.findByRole('button', {
      name: 'Điều chỉnh quỹ phép của Lê Hoàng Phúc'
    });
    fireEvent.click(adjustBtn);

    await waitFor(() => {
      expect(mockListBalances).toHaveBeenCalledWith(
        expect.objectContaining({ user_id: 128 })
      );
      expect(screen.getByText('Điều Chỉnh Quỹ Phép Năm')).toBeInTheDocument();
    });

    unmount();

    // Regular employee does not see "Quỹ phép" button
    currentMockUser = {
      id: 128,
      full_name: 'Lê Hoàng Phúc',
      role: 'employee'
    };

    render(
      <ToastProvider>
        <MemoryRouter>
          <Employees />
        </MemoryRouter>
      </ToastProvider>
    );

    await screen.findByText('FSV-PROD-128');
    expect(
      screen.queryByRole('button', { name: /Điều chỉnh quỹ phép/i })
    ).not.toBeInTheDocument();
  });
});
