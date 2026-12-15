/**
 * Stage 4 Security Pentest & Acceptance Suite — Immediate Server-Side JWT Revocation (SEC-04)
 *
 * Proves that previously issued JWTs (replayed via HttpOnly `Cookie` OR `Authorization: Bearer` header)
 * are rejected immediately on the server (`HTTP 401`, `code: 'TOKEN_REVOKED'`) upon:
 * 1. User Logout (`POST /api/auth/logout`) — including verifying cookie clearance and ensuring older
 *    tokens remain invalid even after the user logs back in for a new session.
 * 2. Admin Account Deactivation via `DELETE /api/employees/:id` — blocking directory & CSV export PoC
 *    immediately and preventing re-login while inactive.
 * 3. Admin Status Lock via `PUT /api/employees/:id` (`{ status: 'inactive' }`) — ensuring pre-lock JWTs
 *    remain permanently revoked even if the account is later re-activated (`token_version` bump).
 * 4. Soft-deleted accounts (`User.destroy()` paranoid `deleted_at`).
 * 5. Role demotion (`manager` -> `employee`) & Admin password reset (`PUT /api/employees/:id`).
 * 6. Multi-device password change (`PUT /api/employees/me/password`) — revoking other devices while
 *    keeping the newly re-issued cookie valid.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../../server.js';
import { sequelize } from '../config/database.js';
import { Department, User } from '../models/index.js';

let dept = null;
let adminCookie = null;

const extractTokenCookieValue = (setCookieHeaders) => {
  if (!Array.isArray(setCookieHeaders)) return '';
  const tokenLine = setCookieHeaders.find((c) => c.startsWith('token='));
  return tokenLine ? tokenLine.split(';')[0] : '';
};

beforeAll(async () => {
  await sequelize.sync({ force: true });

  dept = await Department.create({
    code: 'SEC-JWT',
    name: 'Phong Bao Mat',
    description: 'Testing immediate JWT revocation'
  });

  await User.create({
    employee_code: 'ADM-JWT-01',
    full_name: 'Admin JWT Tester',
    email: 'admin.jwt@fusheng.com.vn',
    password: await bcrypt.hash('Admin@123', 10),
    role: 'admin',
    department_id: dept.id,
    status: 'active',
    must_change_password: false
  });

  const adminLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin.jwt@fusheng.com.vn', password: 'Admin@123' });

  adminCookie = extractTokenCookieValue(adminLogin.headers['set-cookie']);
});

afterAll(async () => {
  await sequelize.close();
});

describe('Immediate Server-Side JWT Revocation & Pentest PoC (SEC-04 / Stage 4)', () => {
  it('revokes JWT immediately on logout across Cookie & Bearer headers and keeps old token invalid after re-login', async () => {
    const emp = await User.create({
      employee_code: 'EMP-JWT-01',
      full_name: 'Logout Test User',
      email: 'logout.jwt@fusheng.com.vn',
      password: await bcrypt.hash('ValidPass@123', 10),
      role: 'employee',
      department_id: dept.id,
      status: 'active',
      must_change_password: false
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: emp.email, password: 'ValidPass@123' });

    const stolenCookie = extractTokenCookieValue(loginRes.headers['set-cookie']);
    const stolenJwt = stolenCookie.replace('token=', '');

    // Token works normally before logout
    const beforeRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${stolenJwt}`);
    expect(beforeRes.status).toBe(200);

    // User clicks Logout -> server increments token_version and clears auth/csrf cookies
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', stolenCookie);
    expect(logoutRes.status).toBe(200);

    const logoutSetCookies = (logoutRes.headers['set-cookie'] || []).join('; ');
    expect(logoutSetCookies).toMatch(/token=;/);

    // Replaying stolen JWT via Authorization Bearer or Cookie on auth & business APIs fails with 401 TOKEN_REVOKED
    const replayTargets = [
      { method: 'get', path: '/api/auth/me', useBearer: true },
      { method: 'get', path: '/api/employees', useBearer: false },
      { method: 'get', path: '/api/dashboard/summary', useBearer: true },
      {
        method: 'post',
        path: '/api/leaves',
        useBearer: false,
        body: {
          request_type: 'leave',
          leave_type: 'annual',
          start_date: '2026-11-10',
          end_date: '2026-11-10',
          reason: 'Co tinh gui don bang JWT da logout'
        }
      }
    ];

    for (const target of replayTargets) {
      let req = request(app)[target.method](target.path);
      req = target.useBearer
        ? req.set('Authorization', `Bearer ${stolenJwt}`)
        : req.set('Cookie', stolenCookie);
      const res = target.body ? await req.send(target.body) : await req;

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('TOKEN_REVOKED');
    }

    // Even after user logs back in later, the pre-logout stolen JWT remains permanently rejected
    const reloginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: emp.email, password: 'ValidPass@123' });
    expect(reloginRes.status).toBe(200);
    const freshCookie = extractTokenCookieValue(reloginRes.headers['set-cookie']);

    const freshCheck = await request(app).get('/api/employees').set('Cookie', freshCookie);
    expect(freshCheck.status).toBe(200);

    const oldReplayAfterRelogin = await request(app)
      .get('/api/employees')
      .set('Authorization', `Bearer ${stolenJwt}`);
    expect(oldReplayAfterRelogin.status).toBe(401);
    expect(oldReplayAfterRelogin.body.code).toBe('TOKEN_REVOKED');
  });

  it('revokes active JWT immediately when admin deactivates account (DELETE /api/employees/:id) and blocks data export PoC', async () => {
    const offboardedMgr = await User.create({
      employee_code: 'MGR-JWT-02',
      full_name: 'Offboarded Manager PoC',
      email: 'offboard.mgr@fusheng.com.vn',
      password: await bcrypt.hash('ValidPass@123', 10),
      role: 'manager',
      department_id: dept.id,
      status: 'active',
      must_change_password: false
    });

    // 09:00 — Manager logs in and copies token before being offboarded
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: offboardedMgr.email, password: 'ValidPass@123' });
    const copiedCookie = extractTokenCookieValue(loginRes.headers['set-cookie']);
    const copiedBearer = copiedCookie.replace('token=', '');

    const exportBefore = await request(app)
      .get('/api/employees/export')
      .set('Cookie', copiedCookie);
    expect(exportBefore.status).toBe(200);

    // Admin locks/deactivates the account
    const deactRes = await request(app)
      .delete(`/api/employees/${offboardedMgr.id}`)
      .set('Cookie', adminCookie);
    expect(deactRes.status).toBe(200);

    // 14:00 — Offboarded user attempts directory lookup & CSV export using copied token -> immediately rejected
    const directoryAfter = await request(app)
      .get('/api/employees')
      .set('Cookie', copiedCookie);
    expect(directoryAfter.status).toBe(401);
    expect(directoryAfter.body.code).toBe('TOKEN_REVOKED');

    const exportAfter = await request(app)
      .get('/api/employees/export')
      .set('Authorization', `Bearer ${copiedBearer}`);
    expect(exportAfter.status).toBe(401);
    expect(exportAfter.body.code).toBe('TOKEN_REVOKED');

    // Re-login attempt with valid password while inactive is also blocked
    const loginWhileInactive = await request(app)
      .post('/api/auth/login')
      .send({ email: offboardedMgr.email, password: 'ValidPass@123' });
    expect(loginWhileInactive.status).toBe(401);
    expect(loginWhileInactive.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('revokes active JWT when admin locks status via PUT /api/employees/:id and keeps old JWT invalid even after re-activation', async () => {
    const emp = await User.create({
      employee_code: 'EMP-JWT-LOCK',
      full_name: 'Status Lock Employee',
      email: 'status.lock@fusheng.com.vn',
      password: await bcrypt.hash('ValidPass@123', 10),
      role: 'employee',
      department_id: dept.id,
      status: 'active',
      must_change_password: false
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: emp.email, password: 'ValidPass@123' });
    const preLockCookie = extractTokenCookieValue(loginRes.headers['set-cookie']);

    // Admin updates status to 'inactive' via PUT /api/employees/:id
    const lockRes = await request(app)
      .put(`/api/employees/${emp.id}`)
      .set('Cookie', adminCookie)
      .send({ status: 'inactive' });
    expect(lockRes.status).toBe(200);

    const duringLock = await request(app)
      .get('/api/dashboard/summary')
      .set('Cookie', preLockCookie);
    expect(duringLock.status).toBe(401);
    expect(duringLock.body.code).toBe('TOKEN_REVOKED');

    // Admin later re-activates the account -> pre-lock JWT must STILL be rejected due to incremented token_version
    const unlockRes = await request(app)
      .put(`/api/employees/${emp.id}`)
      .set('Cookie', adminCookie)
      .send({ status: 'active' });
    expect(unlockRes.status).toBe(200);

    const replayPreLockJwt = await request(app)
      .get('/api/dashboard/summary')
      .set('Cookie', preLockCookie);
    expect(replayPreLockJwt.status).toBe(401);
    expect(replayPreLockJwt.body.code).toBe('TOKEN_REVOKED');
  });

  it('revokes active JWT immediately if user record is soft-deleted (paranoid deleted_at)', async () => {
    const emp = await User.create({
      employee_code: 'EMP-JWT-DEL',
      full_name: 'Soft Deleted User',
      email: 'softdel.jwt@fusheng.com.vn',
      password: await bcrypt.hash('ValidPass@123', 10),
      role: 'employee',
      department_id: dept.id,
      status: 'active',
      must_change_password: false
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: emp.email, password: 'ValidPass@123' });
    const activeCookie = extractTokenCookieValue(loginRes.headers['set-cookie']);

    await emp.destroy();

    const afterDestroy = await request(app)
      .get('/api/auth/me')
      .set('Cookie', activeCookie);
    expect(afterDestroy.status).toBe(401);
    expect(afterDestroy.body.code).toBe('TOKEN_REVOKED');
  });

  it('revokes active JWT when admin demotes user role or resets user password', async () => {
    const mgr = await User.create({
      employee_code: 'MGR-JWT-01',
      full_name: 'Demoted Manager',
      email: 'demote.jwt@fusheng.com.vn',
      password: await bcrypt.hash('ValidPass@123', 10),
      role: 'manager',
      department_id: dept.id,
      status: 'active',
      must_change_password: false
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: mgr.email, password: 'ValidPass@123' });
    const oldMgrCookie = extractTokenCookieValue(loginRes.headers['set-cookie']);

    // 1. Admin demotes manager to employee -> old manager token cannot export leaves or access APIs
    const demoteRes = await request(app)
      .put(`/api/employees/${mgr.id}`)
      .set('Cookie', adminCookie)
      .send({ role: 'employee' });
    expect(demoteRes.status).toBe(200);

    const afterDemote = await request(app)
      .get('/api/leaves/export')
      .set('Cookie', oldMgrCookie);
    expect(afterDemote.status).toBe(401);
    expect(afterDemote.body.code).toBe('TOKEN_REVOKED');

    // 2. User logs in again as employee, then Admin resets password -> pre-reset token is immediately revoked
    const empLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: mgr.email, password: 'ValidPass@123' });
    const preResetCookie = extractTokenCookieValue(empLogin.headers['set-cookie']);

    const resetRes = await request(app)
      .put(`/api/employees/${mgr.id}`)
      .set('Cookie', adminCookie)
      .send({ password: 'AdminResetPass@789' });
    expect(resetRes.status).toBe(200);

    const afterReset = await request(app)
      .get('/api/auth/me')
      .set('Cookie', preResetCookie);
    expect(afterReset.status).toBe(401);
    expect(afterReset.body.code).toBe('TOKEN_REVOKED');
  });

  it('revokes older device sessions when user changes password while keeping newly issued cookie valid', async () => {
    const emp = await User.create({
      employee_code: 'EMP-JWT-03',
      full_name: 'Password Change Session User',
      email: 'pwd.jwt@fusheng.com.vn',
      password: await bcrypt.hash('OldSecret@123', 10),
      role: 'employee',
      department_id: dept.id,
      status: 'active',
      must_change_password: false
    });

    // Device 1 logs in
    const login1 = await request(app)
      .post('/api/auth/login')
      .send({ email: emp.email, password: 'OldSecret@123' });
    const device1Cookie = extractTokenCookieValue(login1.headers['set-cookie']);

    // Device 2 logs in and changes password
    const login2 = await request(app)
      .post('/api/auth/login')
      .send({ email: emp.email, password: 'OldSecret@123' });
    const device2Cookie = extractTokenCookieValue(login2.headers['set-cookie']);

    const changeRes = await request(app)
      .put('/api/employees/me/password')
      .set('Cookie', device2Cookie)
      .send({
        current_password: 'OldSecret@123',
        new_password: 'NewSecret@456'
      });
    expect(changeRes.status).toBe(200);

    const device2NewCookie = extractTokenCookieValue(changeRes.headers['set-cookie']);

    // Device 1 old token must be revoked immediately
    const device1Check = await request(app)
      .get('/api/employees')
      .set('Cookie', device1Cookie);
    expect(device1Check.status).toBe(401);
    expect(device1Check.body.code).toBe('TOKEN_REVOKED');

    // Device 2 newly re-issued cookie remains valid
    const device2Check = await request(app)
      .get('/api/employees')
      .set('Cookie', device2NewCookie);
    expect(device2Check.status).toBe(200);
  });
});
