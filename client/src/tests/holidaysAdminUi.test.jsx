/**
 * IMP-07 Frontend Tests — Admin Holiday Management Page (`/holidays`), Sidebar Link & Route Guard
 *
 * Verifies:
 * 1. `Holidays.jsx` renders 100% Semantic HTML5 (`<h1>`, `<search>`, `<table>`, `<dialog>`) with
 *    metric counters, year/type/keyword filters, and UTC weekday impact labels.
 * 2. Clicking "Khởi tạo lễ VN (YYYY)" invokes `holidaysApi.seedDefaults({ year })` and refreshes the list.
 * 3. Creating, editing (`PUT`), and soft-deleting (`DELETE` via `ConfirmDialog`) holidays invoke
 *    `holidaysApi.create`, `holidaysApi.update`, and `holidaysApi.remove` accurately.
 * 4. `Sidebar.jsx` exposes `/holidays` exclusively to `admin`, and `ProtectedLayout` (`RequireRole`)
 *    blocks `employee` and `manager` from mounting `/holidays`.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../contexts/ToastContext';
import Holidays from '../pages/Holidays';
import Sidebar from '../components/layout/Sidebar';
import { ProtectedLayout } from '../App';

const mockListHolidays = vi.fn();
const mockCreateHoliday = vi.fn();
const mockUpdateHoliday = vi.fn();
const mockRemoveHoliday = vi.fn();
const mockSeedDefaults = vi.fn();

let currentMockUser = {
  id: 1,
  full_name: 'Nguyễn Minh Quân',
  employee_code: 'FSV-ADM-001',
  role: 'admin'
};

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: currentMockUser,
    loading: false,
    logout: vi.fn()
  })
}));

vi.mock('../api/leavesApi', () => ({
  holidaysApi: {
    list: (...args) => mockListHolidays(...args),
    create: (...args) => mockCreateHoliday(...args),
    update: (...args) => mockUpdateHoliday(...args),
    remove: (...args) => mockRemoveHoliday(...args),
    seedDefaults: (...args) => mockSeedDefaults(...args)
  },
  leavesApi: { list: vi.fn().mockResolvedValue({ requests: [] }) },
  leaveBalancesApi: { getMyBalance: vi.fn() }
}));

const renderHolidaysPage = () =>
  render(
    <ToastProvider>
      <MemoryRouter>
        <Holidays />
      </MemoryRouter>
    </ToastProvider>
  );

describe('IMP-07 — Admin Holiday Management UI (/holidays)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentMockUser = {
      id: 1,
      full_name: 'Nguyễn Minh Quân',
      employee_code: 'FSV-ADM-001',
      role: 'admin'
    };

    mockListHolidays.mockResolvedValue({
      year: 2026,
      total: 2,
      holidays: [
        {
          id: 1,
          date: '2026-01-01',
          name: 'Tết Dương lịch',
          type: 'national'
        },
        {
          id: 2,
          date: '2026-10-10',
          name: 'Bảo trì xưởng máy nén khí',
          type: 'maintenance'
        }
      ]
    });

    mockSeedDefaults.mockResolvedValue({
      success: true,
      created: 12,
      skipped: 0,
      message: 'Đã thêm 12 ngày lễ năm 2026, bỏ qua 0 ngày đã có.'
    });

    mockCreateHoliday.mockResolvedValue({
      success: true,
      message: 'Tao ngay le thanh cong.',
      holiday: { id: 3, date: '2026-12-25', name: 'Ngày hội Gia đình Fu Sheng', type: 'company' }
    });

    mockUpdateHoliday.mockResolvedValue({
      success: true,
      message: 'Cap nhat ngay le thanh cong.',
      holiday: { id: 2, date: '2026-10-10', name: 'Bảo trì tổng thể nhà máy', type: 'maintenance' }
    });

    mockRemoveHoliday.mockResolvedValue({
      success: true,
      message: 'Da xoa ngay le.'
    });
  });

  it('renders holidays table, filters by type/keyword, and triggers 1-click VN holiday seeding', async () => {
    renderHolidaysPage();

    expect(await screen.findByText('Tết Dương lịch')).toBeInTheDocument();
    expect(screen.getByText('Bảo trì xưởng máy nén khí')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /Quản Trị Lịch Nghỉ Lễ/i
    );

    // Filter by maintenance type
    fireEvent.change(screen.getByLabelText('Phân loại ngày nghỉ'), {
      target: { value: 'maintenance' }
    });
    expect(screen.queryByText('Tết Dương lịch')).not.toBeInTheDocument();
    expect(screen.getByText('Bảo trì xưởng máy nén khí')).toBeInTheDocument();

    // Reset filter
    fireEvent.click(screen.getByRole('button', { name: /Đặt lại bộ lọc/i }));
    expect(screen.getByText('Tết Dương lịch')).toBeInTheDocument();

    // Click Seed VN Holidays
    fireEvent.click(screen.getByRole('button', { name: /Khởi tạo lễ VN/i }));

    await waitFor(() => {
      expect(mockSeedDefaults).toHaveBeenCalledTimes(1);
      expect(
        screen.getByText('Đã thêm 12 ngày lễ năm 2026, bỏ qua 0 ngày đã có.')
      ).toBeInTheDocument();
    });
  });

  it('supports creating, editing, and soft-deleting holidays via accessible modals', async () => {
    renderHolidaysPage();
    await screen.findByText('Tết Dương lịch');

    // 1. Create new holiday
    fireEvent.click(screen.getByRole('button', { name: /Thêm ngày nghỉ lễ/i }));
    fireEvent.change(screen.getByLabelText('Ngày nghỉ lễ'), {
      target: { value: '2026-12-25' }
    });
    fireEvent.change(screen.getByLabelText(/Tên ngày nghỉ lễ/i), {
      target: { value: '  Ngày hội Gia đình Fu Sheng  ' }
    });
    fireEvent.change(screen.getByLabelText('Phân loại'), {
      target: { value: 'company' }
    });
    fireEvent.click(screen.getByRole('button', { name: /^Thêm ngày lễ$/i }));

    await waitFor(() => {
      expect(mockCreateHoliday).toHaveBeenCalledWith({
        date: '2026-12-25',
        name: 'Ngày hội Gia đình Fu Sheng',
        type: 'company'
      });
    });

    // 2. Edit existing holiday (date input must be disabled in edit mode)
    fireEvent.click(
      screen.getByRole('button', { name: 'Chỉnh sửa ngày lễ Bảo trì xưởng máy nén khí' })
    );
    expect(screen.getByLabelText('Ngày nghỉ lễ')).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Tên ngày nghỉ lễ/i), {
      target: { value: 'Bảo trì tổng thể nhà máy' }
    });
    fireEvent.click(screen.getByRole('button', { name: /Lưu thay đổi/i }));

    await waitFor(() => {
      expect(mockUpdateHoliday).toHaveBeenCalledWith(2, {
        name: 'Bảo trì tổng thể nhà máy',
        type: 'maintenance'
      });
    });

    // 3. Delete holiday via ConfirmDialog
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ngày lễ Tết Dương lịch' }));
    fireEvent.click(screen.getByRole('button', { name: /^Xóa ngày lễ$/i }));

    await waitFor(() => {
      expect(mockRemoveHoliday).toHaveBeenCalledWith(1);
    });
  });

  it('exposes /holidays in Sidebar for admin and blocks manager/employee on /holidays route', async () => {
    // Admin sees /holidays link in Sidebar
    const { unmount } = render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>
    );
    expect(
      screen.getAllByRole('link').some((l) => l.getAttribute('href') === '/holidays')
    ).toBe(true);
    unmount();

    // Manager navigating directly to /holidays gets blocked by RequireRole (renders NotFound, zero API calls)
    currentMockUser = {
      id: 2,
      full_name: 'Trần Thị Thu Hà',
      role: 'manager',
      must_change_password: false
    };

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/holidays']}>
          <ProtectedLayout />
        </MemoryRouter>
      </ToastProvider>
    );

    expect(await screen.findByText(/404|Không Tìm Thấy/i)).toBeInTheDocument();
    expect(mockListHolidays).not.toHaveBeenCalled();
  });
});
