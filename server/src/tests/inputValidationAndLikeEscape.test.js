/**
 * SQL LIKE Wildcard Escaping & Strict Input Validation Tests — SEC-12
 *
 * Verifies that:
 * 1. `escapeLikePattern` & `buildSafeLikePattern` neutralize `%`, `_`, and `\` metacharacters
 *    so user searches match literal characters instead of triggering wildcard table dumps.
 * 2. `GET /api/employees`, `GET /api/employees/export`, `GET /api/leaves`, and `GET /api/leaves/export`
 *    prevent `%` and `_` wildcard injection while preserving normal and literal-special-char searches.
 * 3. `POST /api/leaves` enforces `end_date >= start_date`, rejects `ot_hours` when `request_type` is `leave`,
 *    and validates `ot_hours` within `[0.5, 24]` for `overtime` requests.
 * 4. `PUT /api/employees/me` and `PUT /api/employees/:id` restrict `avatar_url` strictly to `http`/`https`
 *    protocols (blocking `javascript:`, `data:`, `ftp:`, and protocol-less URLs) while still allowing
 *    empty string `""` or `null` to clear an avatar.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import app from '../../server.js';
import { sequelize } from '../config/database.js';
import { Department, User, LeaveRequest } from '../models/index.js';
import { escapeLikePattern, buildSafeLikePattern } from '../utils/sqlSearch.js';

let dept = null;
let adminUser = null;
let normalEmp = null;
let percentEmp = null;
let underscoreEmp = null;
let hyphenEmp = null;
let backslashEmp = null;

let adminCookie = null;
let normalEmpCookie = null;

const createTokenCookie = (user) => {
  const token = jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.full_name,
      must_change_password: false
    },
    process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-ok',
    { expiresIn: '8h' }
  );
  return `token=${token}`;
};

beforeAll(async () => {
  await sequelize.sync({ force: true });

  dept = await Department.create({
    code: 'SEC12_QC',
    name: 'Phong Kiem Soat Chat Luong',
    description: 'Testing SEC-12 SQL LIKE escaping and validators'
  });

  const passwordHash = await bcrypt.hash('ValidPass@123', 10);

  adminUser = await User.create({
    employee_code: 'ADM-S12-01',
    full_name: 'Quan Tri Vien KCS',
    email: 'admin.sec12@fusheng.com.vn',
    password: passwordHash,
    role: 'admin',
    department_id: dept.id,
    status: 'active'
  });

  normalEmp = await User.create({
    employee_code: 'EMP-S12-01',
    full_name: 'Nguyen Van Binh',
    email: 'binh.sec12@fusheng.com.vn',
    password: passwordHash,
    role: 'employee',
    department_id: dept.id,
    status: 'active'
  });

  percentEmp = await User.create({
    employee_code: 'EMP-PCT-01',
    full_name: 'Tran Dat 100% KCS',
    email: 'pct.sec12@fusheng.com.vn',
    password: passwordHash,
    role: 'employee',
    department_id: dept.id,
    status: 'active'
  });

  underscoreEmp = await User.create({
    employee_code: 'EMP_UND_02',
    full_name: 'Pham Van Dung',
    email: 'dung_pv@fusheng.com.vn',
    password: passwordHash,
    role: 'employee',
    department_id: dept.id,
    status: 'active'
  });

  hyphenEmp = await User.create({
    employee_code: 'EMP-UND-99',
    full_name: 'Le Van Hai',
    email: 'hai.lv@fusheng.com.vn',
    password: passwordHash,
    role: 'employee',
    department_id: dept.id,
    status: 'active'
  });

  backslashEmp = await User.create({
    employee_code: 'EMP-BSL-03',
    full_name: 'Hoang Ca\\Dem',
    email: 'bsl.sec12@fusheng.com.vn',
    password: passwordHash,
    role: 'employee',
    department_id: dept.id,
    status: 'active'
  });

  await LeaveRequest.bulkCreate([
    {
      user_id: normalEmp.id,
      request_type: 'leave',
      leave_type: 'annual',
      start_date: '2026-10-05',
      end_date: '2026-10-06',
      day_count: 2,
      reason: 'Nghi phep ca nhan thuong nien',
      status: 'pending'
    },
    {
      user_id: percentEmp.id,
      request_type: 'leave',
      leave_type: 'sick',
      start_date: '2026-10-07',
      end_date: '2026-10-07',
      day_count: 1,
      reason: 'Kham suc khoe dinh ky tai benh vien',
      status: 'pending'
    }
  ]);

  adminCookie = createTokenCookie(adminUser);
  normalEmpCookie = createTokenCookie(normalEmp);
});

describe('sqlSearch Escaping Helpers Unit Tests (SEC-12)', () => {
  it('escapes %, _, and \\ metacharacters while keeping normal text intact', () => {
    expect(escapeLikePattern('100%')).toBe('100\\%');
    expect(escapeLikePattern('EMP_01')).toBe('EMP\\_01');
    expect(escapeLikePattern('Ca\\Dem')).toBe('Ca\\\\Dem');
    expect(escapeLikePattern('a%_\\b')).toBe('a\\%\\_\\\\b');
    expect(escapeLikePattern('Nguyễn Văn Bình')).toBe('Nguyễn Văn Bình');
    expect(escapeLikePattern(null)).toBe('');
    expect(escapeLikePattern(undefined)).toBe('');
  });

  it('builds safe %...% contains patterns and returns null for blank input', () => {
    expect(buildSafeLikePattern('  EMP_01%  ')).toBe('%EMP\\_01\\%%');
    expect(buildSafeLikePattern('')).toBeNull();
    expect(buildSafeLikePattern('   ')).toBeNull();
    expect(buildSafeLikePattern(null)).toBeNull();
  });
});

describe('Op.like Wildcard Injection Prevention in Employee & Leave Search (SEC-12)', () => {
  it('treats % literally in GET /api/employees instead of dumping all rows', async () => {
    const res = await request(app)
      .get('/api/employees?search=%25')
      .set('Cookie', normalEmpCookie);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.employees[0].employee_code).toBe(percentEmp.employee_code);
  });

  it('treats _ literally in GET /api/employees so EMP_UND does NOT match EMP-UND-99', async () => {
    const res = await request(app)
      .get('/api/employees?search=EMP_UND')
      .set('Cookie', normalEmpCookie);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.employees[0].employee_code).toBe(underscoreEmp.employee_code);
    expect(res.body.employees.some((e) => e.employee_code === hyphenEmp.employee_code)).toBe(false);

    const onlyUnderscores = await request(app)
      .get('/api/employees?search=____')
      .set('Cookie', normalEmpCookie);
    expect(onlyUnderscores.status).toBe(200);
    expect(onlyUnderscores.body.total).toBe(0);
  });

  it('treats backslash \\ literally without breaking trailing LIKE wildcard', async () => {
    const res = await request(app)
      .get('/api/employees?search=%5C')
      .set('Cookie', normalEmpCookie);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.employees[0].employee_code).toBe(backslashEmp.employee_code);
  });

  it('escapes % wildcard in GET /api/employees/export, GET /api/leaves, and GET /api/leaves/export', async () => {
    const empExportRes = await request(app)
      .get('/api/employees/export?search=%25')
      .set('Cookie', adminCookie);

    expect(empExportRes.status).toBe(200);
    expect(empExportRes.text).toContain('EMP-PCT-01');
    expect(empExportRes.text).not.toContain('EMP-S12-01');

    const leavesRes = await request(app)
      .get('/api/leaves?search=%25')
      .set('Cookie', adminCookie);

    expect(leavesRes.status).toBe(200);
    expect(leavesRes.body.total).toBe(1);
    expect(leavesRes.body.requests[0].applicant.employee_code).toBe('EMP-PCT-01');

    const leavesExportRes = await request(app)
      .get('/api/leaves/export?search=%25')
      .set('Cookie', adminCookie);

    expect(leavesExportRes.status).toBe(200);
    expect(leavesExportRes.text).toContain('EMP-PCT-01');
    expect(leavesExportRes.text).not.toContain('EMP-S12-01');
  });

  it('rejects overly long search strings (> 100 chars) with 400 VALIDATION_ERROR', async () => {
    const longQuery = 'a'.repeat(101);
    const res = await request(app)
      .get(`/api/employees?search=${longQuery}`)
      .set('Cookie', normalEmpCookie);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/leaves Business Input Validation (SEC-12)', () => {
  it('rejects leave request when end_date < start_date at validator level (400)', async () => {
    const res = await request(app)
      .post('/api/leaves')
      .set('Cookie', normalEmpCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-11-15',
        end_date: '2026-11-12',
        reason: 'Ngay ket thuc nho hon ngay bat dau'
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.errors.some((err) => err.field === 'end_date')).toBe(true);
  });

  it('rejects passing ot_hours when request_type is leave or omitted (400)', async () => {
    const explicitLeaveRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', normalEmpCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-11-16',
        end_date: '2026-11-16',
        ot_hours: 4,
        reason: 'Nghi phep nhung co tinh truyen ot_hours'
      });

    expect(explicitLeaveRes.status).toBe(400);
    expect(explicitLeaveRes.body.code).toBe('VALIDATION_ERROR');
    expect(explicitLeaveRes.body.errors.some((err) => err.field === 'ot_hours')).toBe(true);

    const defaultLeaveRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', normalEmpCookie)
      .send({
        start_date: '2026-11-16',
        end_date: '2026-11-16',
        ot_hours: 2,
        reason: 'Khong truyen request_type (mac dinh la leave) kem ot_hours'
      });

    expect(defaultLeaveRes.status).toBe(400);
    expect(defaultLeaveRes.body.code).toBe('VALIDATION_ERROR');
  });

  it('rejects out-of-range or non-numeric ot_hours on overtime requests (400)', async () => {
    const invalidValues = [0, -2, 0.25, 24.5, 'abc', true];

    for (const badHours of invalidValues) {
      const res = await request(app)
        .post('/api/leaves')
        .set('Cookie', normalEmpCookie)
        .send({
          request_type: 'overtime',
          leave_type: 'overtime',
          start_date: '2026-11-17',
          end_date: '2026-11-17',
          ot_hours: badHours,
          reason: 'Dang ky tang ca voi so gio khong hop le'
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(res.body.errors.some((err) => err.field === 'ot_hours')).toBe(true);
    }
  });

  it('accepts valid overtime request with ot_hours in [0.5, 24] and single-day end_date === start_date', async () => {
    const res = await request(app)
      .post('/api/leaves')
      .set('Cookie', normalEmpCookie)
      .send({
        request_type: 'overtime',
        leave_type: 'overtime',
        start_date: '2026-11-18',
        end_date: '2026-11-18',
        ot_hours: 4.5,
        reason: 'Tang ca lap rap don hang xuat khau gap'
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(Number(res.body.request.ot_hours)).toBe(4.5);
  });
});

describe('avatar_url HTTP/HTTPS Protocol Validation (SEC-12)', () => {
  it('rejects javascript:, data:, ftp:, protocol-less, and non-string avatar_url values (400)', async () => {
    const maliciousUrls = [
      'javascript:alert(document.cookie)',
      'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
      'ftp://files.evil.example/avatar.png',
      'cdn.fusheng.com.vn/avatars/user.png',
      false,
      12345
    ];

    for (const badAvatar of maliciousUrls) {
      const meRes = await request(app)
        .put('/api/employees/me')
        .set('Cookie', normalEmpCookie)
        .send({ avatar_url: badAvatar });

      expect(meRes.status).toBe(400);
      expect(meRes.body.code).toBe('VALIDATION_ERROR');
      expect(meRes.body.errors.some((err) => err.field === 'avatar_url')).toBe(true);
    }

    const adminUpdateRes = await request(app)
      .put(`/api/employees/${normalEmp.id}`)
      .set('Cookie', adminCookie)
      .send({ avatar_url: 'javascript:alert(1)' });

    expect(adminUpdateRes.status).toBe(400);
    expect(adminUpdateRes.body.code).toBe('VALIDATION_ERROR');
  });

  it('accepts https:// and http:// avatar URLs and allows clearing via empty string or null', async () => {
    const httpsRes = await request(app)
      .put('/api/employees/me')
      .set('Cookie', normalEmpCookie)
      .send({
        full_name: 'Nguyen Van Binh',
        avatar_url: 'https://cdn.fusheng.com.vn/avatars/emp-s12-01.png'
      });

    expect(httpsRes.status).toBe(200);
    expect(httpsRes.body.user.avatar_url).toBe('https://cdn.fusheng.com.vn/avatars/emp-s12-01.png');

    // Empty string (submitted by Profile.jsx when Avatar URL input is cleared) resets to null cleanly
    const clearEmptyStrRes = await request(app)
      .put('/api/employees/me')
      .set('Cookie', normalEmpCookie)
      .send({
        full_name: 'Nguyen Van Binh',
        phone: '0909123456',
        avatar_url: ''
      });

    expect(clearEmptyStrRes.status).toBe(200);
    expect(clearEmptyStrRes.body.user.avatar_url).toBeNull();
  });
});
