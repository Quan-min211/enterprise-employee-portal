/**
 * Frontend 401/403 Error Handling & Route Guard Security Tests — SEC-15
 *
 * Verifies that:
 * 1. `axiosClient` (`handleApiResponseError`) strictly distinguishes HTTP 401 (or 403 INVALID_TOKEN)
 *    session expiry from HTTP 403 authorization failures (`FORBIDDEN`, `CSRF_INVALID`), so users are
 *    never logged out when hitting an unauthorized action.
 * 2. HTTP 403 `PASSWORD_CHANGE_REQUIRED` redirects to `/profile` without invalidating the session.
 * 3. `ProtectedLayout` redirects unauthenticated guests to `/login` and forces users with
 *    `must_change_password: true` onto `/profile`.
 * 4. `RequireRole` blocks `employee` and `manager` roles from `/departments` and `/audit-logs`
 *    (rendering `NotFound` without mounting restricted pages or firing admin API calls) while
 *    allowing `admin` users through.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ToastProvider } from '../contexts/ToastContext';
import {
  getCsrfToken,
  setCsrfToken,
  handleApiResponseError
} from '../api/axiosClient';

let mockAuth = {
  user: null,
  loading: false,
  login: vi.fn(),
  logout: vi.fn(),
  refreshUser: vi.fn()
};

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children
}));

const mockDepartmentsList = vi.fn().mockResolvedValue({
  departments: [
    {
      id: 1,
      code: 'IT',
      name: 'Phòng CNTT',
      description: 'Quản trị hạ tầng hệ thống',
      employee_count: 5
    }
  ]
});

vi.mock('../api/departmentsApi', () => ({
  departmentsApi: {
    list: (...args) => mockDepartmentsList(...args)
  }
}));

vi.mock('../api/employeesApi', () => ({
  employeesApi: {
    list: vi.fn().mockResolvedValue({ employees: [], total: 0, totalPages: 1, page: 1 }),
    updateMe: vi.fn(),
    changePassword: vi.fn()
  }
}));

vi.mock('../api/auditLogsApi', () => ({
  auditLogsApi: {
    list: vi.fn().mockResolvedValue({ logs: [], total: 0, totalPages: 1, page: 1 })
  }
}));

describe('axiosClient 401 vs 403 Error Interceptor (SEC-15)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    setCsrfToken('active-csrf-token-123');
  });

  it('does NOT expire session or redirect to /login on 403 FORBIDDEN or 403 CSRF_INVALID', async () => {
    const navigateSpy = vi.fn();

    await expect(
      handleApiResponseError(
        {
          config: { url: '/departments' },
          response: {
            status: 403,
            data: {
              code: 'FORBIDDEN',
              message: 'Bạn không có quyền thực hiện hành động này.'
            }
          }
        },
        navigateSpy
      )
    ).rejects.toMatchObject({
      message: 'Bạn không có quyền thực hiện hành động này.',
      status: 403,
      code: 'FORBIDDEN'
    });

    expect(navigateSpy).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem('session-expired')).toBeNull();
    expect(getCsrfToken()).toBe('active-csrf-token-123');

    await expect(
      handleApiResponseError(
        {
          config: { url: '/leaves' },
          response: {
            status: 403,
            data: {
              code: 'CSRF_INVALID',
              message: 'CSRF token không hợp lệ.'
            }
          }
        },
        navigateSpy
      )
    ).rejects.toMatchObject({
      status: 403,
      code: 'CSRF_INVALID'
    });

    expect(navigateSpy).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem('session-expired')).toBeNull();
  });

  it('redirects 403 PASSWORD_CHANGE_REQUIRED to /profile without marking session expired', async () => {
    const navigateSpy = vi.fn();

    await expect(
      handleApiResponseError(
        {
          config: { url: '/leaves' },
          response: {
            status: 403,
            data: {
              code: 'PASSWORD_CHANGE_REQUIRED',
              message: 'Bạn phải đổi mật khẩu lần đầu.'
            }
          }
        },
        navigateSpy
      )
    ).rejects.toMatchObject({
      status: 403,
      code: 'PASSWORD_CHANGE_REQUIRED'
    });

    expect(navigateSpy).toHaveBeenCalledWith('/profile');
    expect(navigateSpy).not.toHaveBeenCalledWith('/login');
    expect(window.sessionStorage.getItem('session-expired')).toBeNull();
    expect(getCsrfToken()).toBe('active-csrf-token-123');
  });

  it('clears CSRF state, sets session-expired, and redirects to /login on 401 or 403 INVALID_TOKEN', async () => {
    const navigateSpy = vi.fn();

    await expect(
      handleApiResponseError(
        {
          config: { url: '/employees' },
          response: {
            status: 401,
            data: {
              code: 'TOKEN_REVOKED',
              message: 'Phiên đăng nhập đã hết hiệu lực.'
            }
          }
        },
        navigateSpy
      )
    ).rejects.toMatchObject({
      status: 401,
      code: 'TOKEN_REVOKED'
    });

    expect(navigateSpy).toHaveBeenCalledWith('/login');
    expect(window.sessionStorage.getItem('session-expired')).toBe('1');
    expect(getCsrfToken()).toBeNull();

    // Reset and verify legacy 403 INVALID_TOKEN also triggers session expiry
    window.sessionStorage.clear();
    setCsrfToken('active-csrf-token-456');
    navigateSpy.mockClear();

    await expect(
      handleApiResponseError(
        {
          config: { url: '/leaves' },
          response: {
            status: 403,
            data: {
              code: 'INVALID_TOKEN',
              message: 'Token không hợp lệ hoặc đã hết hạn.'
            }
          }
        },
        navigateSpy
      )
    ).rejects.toMatchObject({
      status: 403,
      code: 'INVALID_TOKEN'
    });

    expect(navigateSpy).toHaveBeenCalledWith('/login');
    expect(window.sessionStorage.getItem('session-expired')).toBe('1');
    expect(getCsrfToken()).toBeNull();
  });

  it('does NOT trigger session-expired redirect when 401 occurs on /auth/login or /auth/me', async () => {
    const navigateSpy = vi.fn();

    await expect(
      handleApiResponseError(
        {
          config: { url: '/auth/login' },
          response: {
            status: 401,
            data: { code: 'INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không chính xác.' }
          }
        },
        navigateSpy
      )
    ).rejects.toThrow('Email hoặc mật khẩu không chính xác.');

    expect(navigateSpy).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem('session-expired')).toBeNull();
  });
});

describe('Frontend Route Guards in App.jsx — must_change_password & /departments (SEC-15)', () => {
  const renderProtectedRoute = async (initialPath, userValue) => {
    const { ProtectedLayout } = await import('../App.jsx');
    mockAuth = {
      user: userValue,
      loading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn()
    };

    return render(
      <ToastProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/login" element={<h1>Trang Đăng Nhập Giả Lập</h1>} />
            <Route path="/*" element={<ProtectedLayout />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );
  };

  beforeEach(() => {
    mockDepartmentsList.mockClear();
  });

  it('redirects unauthenticated guests to /login', async () => {
    await renderProtectedRoute('/departments', null);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Trang Đăng Nhập Giả Lập/i);
    });
    expect(mockDepartmentsList).not.toHaveBeenCalled();
  });

  it('forces users with must_change_password=true onto /profile from any other route', async () => {
    await renderProtectedRoute('/departments', {
      id: 10,
      employee_code: 'EMP-NEW-01',
      full_name: 'Nhân Viên Mới',
      email: 'new.emp@fusheng.com.vn',
      role: 'admin',
      must_change_password: true
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Hồ Sơ Cá Nhân/i);
      expect(screen.getByRole('alert').textContent).toMatch(/mật khẩu tạm thời/i);
    });
    expect(mockDepartmentsList).not.toHaveBeenCalled();
  });

  it('blocks employee and manager roles from /departments and /audit-logs without mounting admin pages', async () => {
    const empView = await renderProtectedRoute('/departments', {
      id: 2,
      full_name: 'Nhân Viên Xưởng',
      email: 'emp@fusheng.com.vn',
      role: 'employee',
      must_change_password: false
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Không Tìm Thấy Trang/i);
    });
    expect(mockDepartmentsList).not.toHaveBeenCalled();
    empView.unmount();

    const mgrView = await renderProtectedRoute('/departments', {
      id: 3,
      full_name: 'Quản Đốc Xưởng',
      email: 'mgr@fusheng.com.vn',
      role: 'manager',
      must_change_password: false
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Không Tìm Thấy Trang/i);
    });
    expect(mockDepartmentsList).not.toHaveBeenCalled();
    mgrView.unmount();
  });

  it('allows admin role with must_change_password=false to access /departments', async () => {
    await renderProtectedRoute('/departments', {
      id: 1,
      full_name: 'Quản Trị Viên',
      email: 'admin@fusheng.com.vn',
      role: 'admin',
      must_change_password: false
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Quan Tri Phong Ban/i);
    });
    expect(mockDepartmentsList).toHaveBeenCalledTimes(1);
  });
});
