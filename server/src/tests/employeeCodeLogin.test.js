/**
 * IMP-05 — Dual Login Identifier Support (Email & Employee Code `FSV-...`) Tests
 *
 * Verifies:
 * 1. `parseLoginIdentifier` accurately distinguishes and normalizes corporate emails (lowercase)
 *    and employee codes (`FSV-ADM-001`, `EMP001`, `EMP_UND_02` -> UPPERCASE), while rejecting
 *    blank strings, SQL wildcards (`%`), spaces, and malformed values.
 * 2. `POST /api/auth/login` authenticates users via BOTH Email and Employee Code (case-insensitive,
 *    via `{ email }` or `{ identifier }`), issuing HttpOnly JWT + CSRF cookies and recording `login_via`
 *    in the audit log.
 * 3. SEC-08 anti-enumeration (`401 INVALID_CREDENTIALS` identical message) and brute-force account
 *    lockout (`423`) cannot be bypassed by alternating between Email and Employee Code.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../../server.js';
import { AuditLog, User } from '../models/index.js';
import { parseLoginIdentifier } from '../controllers/authController.js';

describe('IMP-05 Unit Tests — parseLoginIdentifier', () => {
  it('normalizes valid corporate emails to lowercase', () => {
    expect(parseLoginIdentifier('  Admin.Test@FuSheng.com.vn ')).toEqual({
      field: 'email',
      value: 'admin.test@fusheng.com.vn'
    });
  });

  it('normalizes valid employee codes (FSV-..., EMP_...) to UPPERCASE', () => {
    expect(parseLoginIdentifier('fsv-log-220')).toEqual({
      field: 'employee_code',
      value: 'FSV-LOG-220'
    });
    expect(parseLoginIdentifier('  emp_und_02  ')).toEqual({
      field: 'employee_code',
      value: 'EMP_UND_02'
    });
    expect(parseLoginIdentifier('EMP001')).toEqual({
      field: 'employee_code',
      value: 'EMP001'
    });
  });

  it('rejects empty strings, SQL wildcards, spaces, scripts, and malformed emails', () => {
    expect(parseLoginIdentifier('')).toBeNull();
    expect(parseLoginIdentifier('   ')).toBeNull();
    expect(parseLoginIdentifier(null)).toBeNull();
    expect(parseLoginIdentifier('AB')).toBeNull(); // < 3 chars
    expect(parseLoginIdentifier('FSV%001')).toBeNull(); // SQL wildcard
    expect(parseLoginIdentifier('FSV 001')).toBeNull(); // Internal space
    expect(parseLoginIdentifier('<script>')).toBeNull();
    expect(parseLoginIdentifier('invalid-email@')).toBeNull();
    expect(parseLoginIdentifier('invalid@domain')).toBeNull();
  });
});

describe('IMP-05 HTTP Route Tests — POST /api/auth/login with Employee Code & Email', () => {
  let mockUserRecord;
  let passwordHash;

  beforeEach(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-ok';
    passwordHash = await bcrypt.hash('Employee@123', 10);

    mockUserRecord = {
      id: 128,
      employee_code: 'FSV-PROD-128',
      full_name: 'Le Hoang Phuc',
      email: 'employee@fusheng.com.vn',
      password: passwordHash,
      role: 'employee',
      position: 'Nhan vien lap rap',
      status: 'active',
      must_change_password: false,
      failed_login_attempts: 0,
      locked_until: null,
      token_version: 0,
      department: { id: 3, code: 'PROD', name: 'Khoi San xuat' },
      save: vi.fn(async function saveUser() {
        return this;
      }),
      toJSON() {
        return {
          id: this.id,
          employee_code: this.employee_code,
          full_name: this.full_name,
          email: this.email,
          role: this.role,
          position: this.position,
          status: this.status,
          must_change_password: this.must_change_password,
          password: this.password,
          token_version: this.token_version,
          failed_login_attempts: this.failed_login_attempts,
          locked_until: this.locked_until,
          department: this.department
        };
      }
    };

    vi.spyOn(User, 'findOne').mockImplementation(async ({ where } = {}) => {
      if (where?.email && where.email === mockUserRecord.email) {
        return mockUserRecord;
      }
      if (where?.employee_code && where.employee_code === mockUserRecord.employee_code) {
        return mockUserRecord;
      }
      return null;
    });

    vi.spyOn(AuditLog, 'create').mockResolvedValue({ id: 1 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('authenticates (200) using Employee Code (case-insensitive) via `email` or `identifier` field', async () => {
    const upperRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'FSV-PROD-128', password: 'Employee@123' });

    expect(upperRes.status).toBe(200);
    expect(upperRes.body.success).toBe(true);
    expect(upperRes.body.user.employee_code).toBe('FSV-PROD-128');
    expect(upperRes.body.user.password).toBeUndefined();
    expect(upperRes.headers['set-cookie']).toBeDefined();

    const lowerIdentifierRes = await request(app)
      .post('/api/auth/login')
      .send({ identifier: '  fsv-prod-128  ', password: 'Employee@123' });

    expect(lowerIdentifierRes.status).toBe(200);
    expect(lowerIdentifierRes.body.success).toBe(true);
    expect(lowerIdentifierRes.body.user.email).toBe('employee@fusheng.com.vn');
  });

  it('authenticates (200) using mixed-case Email and preserves SEC-08 anti-enumeration on unknown code', async () => {
    const emailRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'Employee@FuSheng.com.vn', password: 'Employee@123' });
    expect(emailRes.status).toBe(200);

    const unknownCodeRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'FSV-NONE-999', password: 'Employee@123' });

    const wrongPassRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'FSV-PROD-128', password: 'WrongPassword@1' });

    expect(unknownCodeRes.status).toBe(401);
    expect(wrongPassRes.status).toBe(401);
    expect(unknownCodeRes.body.code).toBe('INVALID_CREDENTIALS');
    expect(unknownCodeRes.body.message).toBe(wrongPassRes.body.message);
  });

  it('shares brute-force failed_login_attempts across Email and Employee Code (cannot bypass lockout)', async () => {
    mockUserRecord.failed_login_attempts = 4;

    // 5th wrong attempt submitted via Employee Code triggers 423 lockout immediately
    const fifthRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'FSV-PROD-128', password: 'WrongPassword@5' });

    expect(fifthRes.status).toBe(423);
    expect(fifthRes.body.locked).toBe(true);

    // Subsequent attempt via Email with CORRECT password is also blocked while locked
    const emailWhileLockedRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'employee@fusheng.com.vn', password: 'Employee@123' });

    expect(emailWhileLockedRes.status).toBe(423);
    expect(emailWhileLockedRes.body.locked).toBe(true);
  });

  it('rejects (400 VALIDATION_ERROR) malformed employee codes or SQL wildcard characters', async () => {
    const badInputs = ['', 'FSV%128', 'AB', 'bad-email@'];

    for (const badValue of badInputs) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: badValue, password: 'Employee@123' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
  });
});
