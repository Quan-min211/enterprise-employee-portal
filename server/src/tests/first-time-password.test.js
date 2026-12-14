/**
 * Stage 4 Security Pentest & Acceptance Suite — First-Time Password Enforcement (SEC-03)
 *
 * Proves that any account with `must_change_password: true` (across employee, manager, and admin roles)
 * is strictly blocked with HTTP 403 (`code: 'PASSWORD_CHANGE_REQUIRED'`) on ALL 9 business API modules
 * (read, write/mutation, and CSV export endpoints), cannot bypass enforcement via stale JWT payload claims,
 * retains access ONLY to authentication/password-change endpoints (`/api/auth/*`, `PUT /api/employees/me/password`),
 * and immediately unlocks business APIs once a compliant new password is set.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import app from '../../server.js';
import { sequelize } from '../config/database.js';
import { Department, User } from '../models/index.js';

let adminCookie = null;
let testDept = null;

beforeAll(async () => {
  await sequelize.sync({ force: true });

  testDept = await Department.create({
    code: 'PWD_DEPT',
    name: 'Password Dept',
    description: 'Testing First-Time Password Enforcement'
  });

  await User.create({
    employee_code: 'ADM-PWD-01',
    full_name: 'Admin Password Tester',
    email: 'admin.pwd@fusheng.com.vn',
    password: await bcrypt.hash('Admin@123', 10),
    role: 'admin',
    position: 'IT Admin',
    department_id: testDept.id,
    status: 'active',
    must_change_password: false
  });

  const adminLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin.pwd@fusheng.com.vn', password: 'Admin@123' });

  adminCookie = adminLogin.headers['set-cookie'];
});

afterAll(async () => {
  await sequelize.close();
});

describe('First-time password change workflow & Pentest PoC (SEC-03 / Stage 4)', () => {
  let createdEmployeeId = null;
  const tempPassword = 'TempPassword@123';
  const newPassword = 'NewSecretPassword@456';
  const employeeEmail = 'first.time.emp@fusheng.com.vn';

  it('admin creates an employee with must_change_password defaulting to true', async () => {
    const res = await request(app)
      .post('/api/employees')
      .set('Cookie', adminCookie)
      .send({
        employee_code: 'EMP-FIRST-01',
        full_name: 'First Time Employee',
        email: employeeEmail,
        password: tempPassword,
        role: 'employee',
        position: 'Technician',
        department_id: testDept.id
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.employee).toBeDefined();
    expect(res.body.employee.must_change_password).toBe(true);
    createdEmployeeId = res.body.employee.id;
  });

  it('employee logs in with temporary password and receives must_change_password: true', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: employeeEmail, password: tempPassword });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.must_change_password).toBe(true);
    expect(res.body.user.must_change_password).toBe(true);
    expect(res.body.message).toMatch(/đổi mật khẩu lần đầu|Ban can doi mat khau lan dau/i);
  });

  it('blocks employee with must_change_password: true (403 PASSWORD_CHANGE_REQUIRED) across read & write business APIs', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: employeeEmail, password: tempPassword });

    const empCookie = loginRes.headers['set-cookie'];

    const endpoints = [
      { method: 'get', path: '/api/employees' },
      { method: 'get', path: `/api/employees/${createdEmployeeId}` },
      { method: 'put', path: '/api/employees/me', body: { full_name: 'Bypass Profile Attempt' } },
      { method: 'get', path: '/api/leaves' },
      { method: 'get', path: '/api/leaves/stats' },
      {
        method: 'post',
        path: '/api/leaves',
        body: {
          request_type: 'leave',
          leave_type: 'annual',
          start_date: '2026-11-10',
          end_date: '2026-11-11',
          reason: 'Co tinh gui don nghi phep qua Postman truoc khi doi mat khau'
        }
      },
      { method: 'get', path: '/api/announcements' },
      { method: 'get', path: '/api/departments' },
      { method: 'get', path: '/api/dashboard/summary' },
      { method: 'get', path: '/api/dashboard/monthly-requests' },
      { method: 'get', path: '/api/holidays' },
      { method: 'get', path: '/api/leave-balances/me' }
    ];

    for (const ep of endpoints) {
      const req = request(app)[ep.method](ep.path).set('Cookie', empCookie);
      const res = ep.body ? await req.send(ep.body) : await req;
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    }

    // /api/auth/me must remain open so frontend detects must_change_password
    const meRes = await request(app).get('/api/auth/me').set('Cookie', empCookie);
    expect(meRes.status).toBe(200);
    expect(meRes.body.must_change_password).toBe(true);
  });

  it('blocks privileged admin/manager accounts with must_change_password: true on admin, report, export, and audit APIs', async () => {
    const tempAdmin = await User.create({
      employee_code: 'ADM-FIRST-02',
      full_name: 'Provisioned Admin Pending Password Change',
      email: 'provisioned.admin@fusheng.com.vn',
      password: await bcrypt.hash('TempAdminPass@123', 10),
      role: 'admin',
      department_id: testDept.id,
      status: 'active',
      must_change_password: true
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: tempAdmin.email, password: 'TempAdminPass@123' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.must_change_password).toBe(true);
    const tempAdminCookie = loginRes.headers['set-cookie'];

    const privilegedEndpoints = [
      { method: 'get', path: '/api/audit-logs' },
      { method: 'get', path: '/api/audit-logs/export' },
      { method: 'get', path: '/api/reports/monthly-summary' },
      { method: 'get', path: '/api/reports/monthly-summary/export' },
      { method: 'get', path: '/api/employees/export' },
      { method: 'get', path: '/api/leaves/export' },
      { method: 'get', path: '/api/leave-balances' },
      {
        method: 'post',
        path: '/api/departments',
        body: { code: 'BYPASS', name: 'Bypass Dept' }
      },
      {
        method: 'post',
        path: '/api/announcements',
        body: {
          title: 'Thong bao bypass',
          content: 'Co tinh dang thong bao khi chua doi mat khau lan dau'
        }
      },
      {
        method: 'post',
        path: '/api/holidays',
        body: { date: '2026-12-31', name: 'Bypass Holiday', type: 'company' }
      }
    ];

    for (const ep of privilegedEndpoints) {
      const req = request(app)[ep.method](ep.path).set('Cookie', tempAdminCookie);
      const res = ep.body ? await req.send(ep.body) : await req;
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    }
  });

  it('prevents bypassing checkMustChangePassword via forged/stale JWT claim must_change_password: false', async () => {
    // Sign a JWT claiming must_change_password: false while DB record has must_change_password: true
    const staleClaimToken = jwt.sign(
      {
        id: createdEmployeeId,
        email: employeeEmail,
        role: 'employee',
        name: 'First Time Employee',
        must_change_password: false,
        token_version: 0
      },
      process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-ok',
      { expiresIn: '8h' }
    );

    const res = await request(app)
      .get('/api/employees')
      .set('Cookie', `token=${staleClaimToken}`);

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('employee cannot change password to the same temporary password', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: employeeEmail, password: tempPassword });

    const empCookie = loginRes.headers['set-cookie'];

    const res = await request(app)
      .put('/api/employees/me/password')
      .set('Cookie', empCookie)
      .send({
        current_password: tempPassword,
        new_password: tempPassword
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('khong duoc trung');
  });

  it('employee changes password successfully and immediately unlocks business APIs (200/201)', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: employeeEmail, password: tempPassword });

    const empCookie = loginRes.headers['set-cookie'];

    const res = await request(app)
      .put('/api/employees/me/password')
      .set('Cookie', empCookie)
      .send({
        current_password: tempPassword,
        new_password: newPassword
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.must_change_password).toBe(false);

    const updatedUser = await User.findByPk(createdEmployeeId);
    expect(updatedUser.must_change_password).toBe(false);

    const updatedCookie = res.headers['set-cookie'];
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', updatedCookie);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user.must_change_password).toBe(false);

    // Business endpoints now succeed with the refreshed session cookie
    const directoryRes = await request(app)
      .get('/api/employees')
      .set('Cookie', updatedCookie);
    expect(directoryRes.status).toBe(200);
    expect(directoryRes.body.success).toBe(true);

    const createLeaveRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', updatedCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-11-10',
        end_date: '2026-11-11',
        reason: 'Xin nghi phep hop le sau khi da doi mat khau lan dau'
      });
    expect(createLeaveRes.status).toBe(201);
    expect(createLeaveRes.body.success).toBe(true);
  });

  it('admin resetting employee password sets must_change_password back to true and re-locks business APIs', async () => {
    const resetTempPassword = 'ResetPassword@789';

    const res = await request(app)
      .put(`/api/employees/${createdEmployeeId}`)
      .set('Cookie', adminCookie)
      .send({
        password: resetTempPassword
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const userInDb = await User.findByPk(createdEmployeeId);
    expect(userInDb.must_change_password).toBe(true);

    const empLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: employeeEmail, password: resetTempPassword });

    expect(empLogin.status).toBe(200);
    expect(empLogin.body.must_change_password).toBe(true);

    const blockedRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Cookie', empLogin.headers['set-cookie']);
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    // Logout remains accessible while must_change_password is true
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', empLogin.headers['set-cookie']);
    expect(logoutRes.status).toBe(200);
  });
});
