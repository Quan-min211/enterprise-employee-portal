/**
 * IMP-05 Frontend UI Tests — Login Form Accepts Both Corporate Email and Employee Code (`FSV-...`)
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Login from '../pages/Login';

const mockLogin = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    login: (...args) => mockLogin(...args)
  })
}));

describe('IMP-05 — Login Page Employee Code & Email Support', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLogin.mockResolvedValue({
      id: 128,
      employee_code: 'FSV-PROD-128',
      role: 'employee'
    });
  });

  it('uses type="text" with autoComplete="username" so employee codes like FSV-PROD-128 submit cleanly', async () => {
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>
    );

    const identifierInput = screen.getByLabelText(/Email công vụ hoặc Mã nhân viên/i);
    expect(identifierInput).toHaveAttribute('type', 'text');
    expect(identifierInput).toHaveAttribute('autocomplete', 'username');

    fireEvent.change(identifierInput, { target: { value: '  FSV-PROD-128  ' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), {
      target: { value: 'Employee@123' }
    });

    fireEvent.click(screen.getByRole('button', { name: /Đăng nhập vào hệ thống/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledTimes(1);
      expect(mockLogin).toHaveBeenCalledWith('FSV-PROD-128', 'Employee@123');
    });
  });
});
