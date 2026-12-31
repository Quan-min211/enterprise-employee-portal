/**
 * IMP-12 Architecture & Regression Tests — Modular Dashboard (`client/src/components/dashboard/*`)
 *
 * Verifies:
 * 1. `Dashboard.jsx` is modularized (reduced from ~3,000 lines to < 700 lines) and defines ZERO
 *    nested inner components inside `Dashboard()`.
 * 2. Switching view tabs or updating Dashboard state preserves DOM node identity (no unmount/remount
 *    of sibling panels) and uses 100% Semantic HTML5 (zero `<div>` / `<span>`).
 * 3. `LeaveBalanceReportPanel`'s "Chi tiết nhân sự" tab opens `LeaveBalanceAdjustDialog` for Admin.
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../contexts/ToastContext';
import Dashboard from '../pages/Dashboard';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const clientSrcDir = path.resolve(currentDir, '..');

let currentMockUser = {
  id: 1,
  full_name: 'Nguyễn Minh Quân',
  role: 'admin',
  email: 'admin@fusheng.com.vn'
};

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: currentMockUser,
    loading: false
  })
}));

vi.mock('../api/departmentsApi', () => ({
  departmentsApi: {
    list: vi.fn().mockResolvedValue({
      departments: [{ id: 3, code: 'PROD', name: 'Khối Sản xuất' }]
    })
  }
}));

vi.mock('../api/reportsApi', () => ({
  reportsApi: {
    exportMonthlySummary: vi.fn()
  }
}));

vi.mock('../api/leavesApi', () => ({
  leaveBalancesApi: {
    getMyBalance: vi.fn().mockResolvedValue({
      balance: { remaining_days: 10, annual_entitlement: 12, used_days: 2 }
    }),
    list: vi.fn().mockResolvedValue({ balances: [] }),
    update: vi.fn().mockResolvedValue({ success: true, balance: {} })
  }
}));

const mockGetMonthlyRequests = vi.fn().mockResolvedValue({
  data: {
    yearTotal: 8,
    maxMonthTotal: 4,
    peakMonth: { label: 'T5', total: 4 },
    months: [
      {
        month: 1,
        label: 'T1',
        fullLabel: 'Tháng 1',
        yearMonth: '2025-01',
        total: 4,
        leaveCount: 3,
        otCount: 1,
        approvedCount: 4,
        rejectedCount: 0,
        pendingCount: 0,
        approvedLeaveDays: 3,
        approvedOtHours: 4
      }
    ]
  }
});

vi.mock('../api/dashboardApi', () => ({
  dashboardApi: {
    getSummary: vi.fn().mockResolvedValue({
      summary: {
        totalEmployees: 220,
        totalDepartments: 8,
        leaveStatus: { pending: 4, approved: 30, rejected: 2, cancelled: 1 },
        recentAnnouncements: [],
        recentLeaves: [],
        pendingActionItems: [],
        departmentLoad: [{ department: 'Khối Sản xuất', total: 12 }],
        monthlyRequests: {
          yearTotal: 15,
          maxMonthTotal: 6,
          peakMonth: { label: 'T8', total: 6 },
          months: [
            {
              month: 8,
              label: 'T8',
              fullLabel: 'Tháng 8',
              yearMonth: '2026-08',
              total: 6,
              leaveCount: 4,
              otCount: 2,
              approvedCount: 5,
              rejectedCount: 1,
              pendingCount: 0,
              approvedLeaveDays: 5,
              approvedOtHours: 8
            }
          ]
        },
        topOtDepartments: {
          maxOtHours: 48,
          factoryTotalOtHours: 48,
          factoryTotalOtRequests: 10,
          factoryApprovedOtRequests: 8,
          factoryPendingOtRequests: 2,
          factoryTotalStaff: 120,
          topDepartment: { code: 'PROD', name: 'Khối Sản xuất', totalOtHours: 48 },
          departments: [
            {
              id: 3,
              rank: 1,
              code: 'PROD',
              name: 'Khối Sản xuất',
              totalStaff: 120,
              totalRequests: 10,
              approvedCount: 8,
              pendingCount: 2,
              totalOtHours: 48,
              avgOtHoursPerStaff: 0.4,
              isMyDepartment: false
            }
          ]
        },
        approvalStats: {
          year: 2026,
          totalRequests: 10,
          approvedCount: 8,
          rejectedCount: 1,
          pendingCount: 1,
          cancelledCount: 0,
          decidedCount: 9,
          approvalRate: 88.9,
          rejectionRate: 11.1,
          pendingRate: 10,
          avgProcessingHours: 1.5,
          byType: {
            leave: {
              total: 6,
              approved: 5,
              rejected: 1,
              pending: 0,
              decided: 6,
              approvalRate: 83.3,
              totalApprovedDays: 8
            },
            overtime: {
              total: 4,
              approved: 3,
              rejected: 0,
              pending: 1,
              decided: 3,
              approvalRate: 100,
              totalApprovedHours: 12
            }
          },
          monthlyTrend: [],
          departmentComparison: []
        },
        leaveBalanceStats: {
          year: 2026,
          totalEmployees: 1,
          totalEntitledDays: 14,
          totalUsedDays: 4,
          totalRemainingDays: 10,
          totalCarriedOverDays: 2,
          averageUtilizationRate: 28.6,
          avgRemainingPerWorker: 10,
          tiers: {
            low: { count: 0, percentage: 0 },
            medium: { count: 1, percentage: 100 },
            high: { count: 0, percentage: 0 },
            exhausted: { count: 0, percentage: 0 }
          },
          departmentSummary: [],
          employees: [
            {
              userId: 128,
              fullName: 'Lê Hoàng Phúc',
              employeeCode: 'FSV-PROD-128',
              position: 'Công nhân lắp ráp',
              department: { name: 'Khối Sản xuất' },
              annualEntitlement: 12,
              carriedOverDays: 2,
              totalEntitledDays: 14,
              usedDays: 4,
              remainingDays: 10,
              utilizationRate: 28.6,
              tier: 'medium'
            }
          ]
        },
        adminData: {
          accounts: {
            total: 220,
            active: 218,
            inactive: 2,
            roles: { admin: 2, manager: 8, employee: 210 },
            recentUsers: []
          },
          audit: {
            recentLogs: [],
            todayCount: 12,
            totalCount: 450
          },
          systemConfig: {
            totalDepartments: 8,
            totalHolidays: 12,
            upcomingHolidays: [],
            environment: 'test',
            nodeVersion: 'v20',
            uptime: 7200
          }
        }
      }
    }),
    getMonthlyRequests: (...args) => mockGetMonthlyRequests(...args),
    getTopOtDepartments: vi.fn(),
    getApprovalRate: vi.fn(),
    getLeaveBalances: vi.fn()
  }
}));

describe('IMP-12 — Modular Dashboard Architecture & No-Remount Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentMockUser = {
      id: 1,
      full_name: 'Nguyễn Minh Quân',
      role: 'admin',
      email: 'admin@fusheng.com.vn'
    };
  });

  it('keeps Dashboard.jsx concise (< 700 lines) with zero nested inner PascalCase component declarations', () => {
    const dashboardSource = fs.readFileSync(
      path.join(clientSrcDir, 'pages/Dashboard.jsx'),
      'utf8'
    );
    const lineCount = dashboardSource.split(/\r?\n/).length;
    expect(lineCount).toBeLessThan(700);

    // No `const SomePanel = () =>` inside Dashboard()
    expect(dashboardSource).not.toMatch(/^\s+const\s+[A-Z][A-Za-z0-9_]*\s*=\s*\(/m);

    // Verify all 9 extracted modules exist under components/dashboard/
    const expectedModules = [
      'dashboardFormatters.js',
      'DashboardSkeletonCards.jsx',
      'RoleSummaryWidgets.jsx',
      'AdminSystemPanels.jsx',
      'PeriodicReportExportDialog.jsx',
      'MonthlyRequestsReportPanel.jsx',
      'TopOtDepartmentsPanel.jsx',
      'ApprovalRateReportPanel.jsx',
      'LeaveBalanceReportPanel.jsx'
    ];

    for (const fileName of expectedModules) {
      const fullPath = path.join(clientSrcDir, 'components/dashboard', fileName);
      expect(fs.existsSync(fullPath)).toBe(true);
    }
  });

  it('preserves sibling DOM node identity on parent state updates (no remounting) and uses 100% Semantic HTML5', async () => {
    const { container } = render(
      <ToastProvider>
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      </ToastProvider>
    );

    const auditHeadingBefore = await screen.findByText(/Hoạt Động Kiểm Toán Gần Đây/i);
    const topOtHeadingBefore = screen.getByText(/Top Phòng Ban Nhiều Giờ Tăng Ca/i);

    // Trigger a parent state update in Dashboard (changing Monthly Requests year filter)
    fireEvent.change(screen.getByLabelText('Chọn năm thống kê số đơn'), {
      target: { value: '2025' }
    });

    await waitFor(() => {
      expect(mockGetMonthlyRequests).toHaveBeenCalledWith({ year: 2025 });
    });

    // Sibling panels MUST keep exact same DOM element references (not unmounted & recreated!)
    expect(screen.getByText(/Hoạt Động Kiểm Toán Gần Đây/i)).toBe(auditHeadingBefore);
    expect(screen.getByText(/Top Phòng Ban Nhiều Giờ Tăng Ca/i)).toBe(topOtHeadingBefore);

    // Zero <div> or <span> anywhere inside Dashboard!
    expect(container.querySelectorAll('div').length).toBe(0);
    expect(container.querySelectorAll('span').length).toBe(0);

    // Switching LeaveBalanceReportPanel to "Chi tiết nhân sự" exposes Admin "Điều chỉnh" button
    fireEvent.click(screen.getByRole('button', { name: 'Chi tiết nhân sự' }));
    const adjustBtn = await screen.findByRole('button', {
      name: 'Điều chỉnh quỹ phép của Lê Hoàng Phúc'
    });
    fireEvent.click(adjustBtn);

    expect(await screen.findByText('Điều Chỉnh Quỹ Phép Năm')).toBeInTheDocument();
  });
});
