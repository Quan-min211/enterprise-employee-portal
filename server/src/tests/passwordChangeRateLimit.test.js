/**
 * Password Change Rate Limiting & Failed Attempt Audit Tests — SEC-09
 *
 * Verifies that:
 * 1. Submitting an incorrect current_password writes an `employee.password.change.failed` AuditLog.
 * 2. PUT /api/employees/me/password enforces a strict 5 requests / 15 minutes rate limit per user
 *    and blocks the 6th attempt with HTTP 429 RATE_LIMIT_EXCEEDED.
 * 3. Rate limit is scoped per authenticated user so another user is not blocked.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../../server.js';
import { sequelize } from '../config/database.js';
import { Department, User, AuditLog } from '../models/index.js';

let user1 = null;
let user2 = null;
let user1Cookie = null;
let user2Cookie = null;

beforeAll(async () => {
  await sequelize.sync({ force: true });

  const dept = await Department.create({
    code: 'RL-PWD',
    name: 'Phong Rate Limit',
    description: 'Testing password change rate limit'
  });

  user1 = await User.create({
    employee_code: 'EMP-RL-01',
    full_name: 'Rate Limit User One',
    email: 'rl1.pwd@fusheng.com.vn',
    password: await bcrypt.hash('CurrentPass@123', 10),
    role: 'employee',
    department_id: dept.id,
    status: 'active'
  });

  user2 = await User.create({
    employee_code: 'EMP-RL-02',
    full_name: 'Rate Limit User Two',
    email: 'rl2.pwd@fusheng.com.vn',
    password: await bcrypt.hash('CurrentPass@123', 10),
    role: 'employee',
    department_id: dept.id,
    status: 'active'
  });

  const login1 = await request(app)
    .post('/api/auth/login')
    .send({ email: user1.email, password: 'CurrentPass@123' });
  user1Cookie = login1.headers['set-cookie'];

  const login2 = await request(app)
    .post('/api/auth/login')
    .send({ email: user2.email, password: 'CurrentPass@123' });
  user2Cookie = login2.headers['set-cookie'];
});

describe('PUT /api/employees/me/password Brute-Force Protection (SEC-09)', () => {
  it('writes forensic audit log on wrong current_password and blocks after 5 attempts with HTTP 429', async () => {
    // Attempts 1..5 with wrong current_password return 400
    for (let i = 1; i <= 5; i += 1) {
      const res = await request(app)
        .put('/api/employees/me/password')
        .set('Cookie', user1Cookie)
        .set('x-test-rate-limit', '1')
        .send({
          current_password: `WrongCurrent@${i}`,
          new_password: 'NewStrongPass@456'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    }

    const failedLogs = await AuditLog.count({
      where: {
        user_id: user1.id,
        action: 'employee.password.change.failed'
      }
    });
    expect(failedLogs).toBe(5);

    // Attempt 6 within the 15-minute window is rejected with 429 even with correct password
    const sixthRes = await request(app)
      .put('/api/employees/me/password')
      .set('Cookie', user1Cookie)
      .set('x-test-rate-limit', '1')
      .send({
        current_password: 'CurrentPass@123',
        new_password: 'NewStrongPass@456'
      });

    expect(sixthRes.status).toBe(429);
    expect(sixthRes.body.success).toBe(false);
    expect(sixthRes.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('scopes password change rate limit per user so other users remain unaffected', async () => {
    const res = await request(app)
      .put('/api/employees/me/password')
      .set('Cookie', user2Cookie)
      .set('x-test-rate-limit', '1')
      .send({
        current_password: 'CurrentPass@123',
        new_password: 'UpdatedPass@789'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
