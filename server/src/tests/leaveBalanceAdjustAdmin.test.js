/**
 * IMP-08 Backend Tests — Admin Annual Leave Balance & Carry-Over Adjustment (`PUT /api/leave-balances/:userId/:year`)
 *
 * Verifies:
 * 1. Admin can update `annual_entitlement` (0–60) and `carried_over_days` (0–30), recalculating
 *    `remaining_days = annual_entitlement + carried_over_days - used_days` with 2-decimal precision
 *    and recording a `leave_balance.update` audit log.
 * 2. Blocks (`400 INVALID_LEAVE_BALANCE`) adjustments where `annual_entitlement + carried_over_days < used_days`
 *    so `remaining_days` can never become negative.
 * 3. Blocks (`400 VALIDATION_ERROR`) empty payloads or out-of-range values, and blocks (`403 FORBIDDEN`)
 *    `manager` / `employee` callers.
 * 4. `GET /api/leave-balances?year=YYYY&user_id=ID` supports single-employee lookup for the adjustment modal.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../server.js';
import { AuditLog, LeaveBalance, User } from '../models/index.js';

describe('IMP-08 — Admin Leave Balance Adjustment API', () => {
  const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-ok';
  let adminCookie;
  let managerCookie;
  let balanceRecord;

  beforeEach(() => {
    process.env.JWT_SECRET = jwtSecret;
    const signRole = (id, role, email) =>
      `token=${jwt.sign(
        { id, email, role, name: role, must_change_password: false, token_version: 0 },
        jwtSecret,
        { expiresIn: '2h' }
      )}`;

    adminCookie = signRole(1, 'admin', 'admin@fusheng.com.vn');
    managerCookie = signRole(2, 'manager', 'manager@fusheng.com.vn');

    balanceRecord = {
      id: 55,
      user_id: 128,
      year: 2026,
      annual_entitlement: 12,
      carried_over_days: 0,
      used_days: 4.5,
      remaining_days: 7.5,
      save: vi.fn(async function saveBal() {
        return this;
      })
    };

    vi.spyOn(User, 'findByPk').mockImplementation(async (id) => {
      const numId = Number(id);
      if (numId === 1) {
        return { id: 1, status: 'active', role: 'admin', must_change_password: false, token_version: 0 };
      }
      if (numId === 2) {
        return { id: 2, status: 'active', role: 'manager', must_change_password: false, token_version: 0 };
      }
      if (numId === 128) {
        return {
          id: 128,
          full_name: 'Le Hoang Phuc',
          status: 'active',
          role: 'employee',
          must_change_password: false,
          token_version: 0
        };
      }
      return null;
    });

    vi.spyOn(User, 'findAll').mockImplementation(async ({ where } = {}) => {
      if (where?.id && Number(where.id) === 128) {
        return [
          {
            id: 128,
            full_name: 'Le Hoang Phuc',
            employee_code: 'FSV-PROD-128',
            department_id: 3,
            department: { id: 3, code: 'PROD', name: 'Khoi San xuat' }
          }
        ];
      }
      return [];
    });

    vi.spyOn(LeaveBalance, 'findOrCreate').mockImplementation(async () => [balanceRecord, false]);
    vi.spyOn(LeaveBalance, 'findAll').mockResolvedValue([balanceRecord]);
    vi.spyOn(LeaveBalance, 'bulkCreate').mockResolvedValue([balanceRecord]);
    vi.spyOn(AuditLog, 'create').mockResolvedValue({ id: 1 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('updates annual_entitlement & carried_over_days, recalculates remaining_days, and logs audit event', async () => {
    const res = await request(app)
      .put('/api/leave-balances/128/2026')
      .set('Cookie', adminCookie)
      .send({
        annual_entitlement: 15,
        carried_over_days: 2.5
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.balance.annual_entitlement).toBe(15);
    expect(res.body.balance.carried_over_days).toBe(2.5);
    // 15 + 2.5 - 4.5 = 13
    expect(res.body.balance.remaining_days).toBe(13);
    expect(balanceRecord.save).toHaveBeenCalledTimes(1);
    expect(AuditLog.create).toHaveBeenCalledTimes(1);
  });

  it('rejects (400 INVALID_LEAVE_BALANCE) lowering total entitlement below already-used days', async () => {
    // Employee already used 4.5 days; setting 3 + 1 = 4 < 4.5 must fail
    const res = await request(app)
      .put('/api/leave-balances/128/2026')
      .set('Cookie', adminCookie)
      .send({
        annual_entitlement: 3,
        carried_over_days: 1
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_LEAVE_BALANCE');
    expect(balanceRecord.save).not.toHaveBeenCalled();
  });

  it('rejects empty payloads, out-of-range values (400), and non-admin callers (403)', async () => {
    const emptyRes = await request(app)
      .put('/api/leave-balances/128/2026')
      .set('Cookie', adminCookie)
      .send({});
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.code).toBe('VALIDATION_ERROR');

    const rangeRes = await request(app)
      .put('/api/leave-balances/128/2026')
      .set('Cookie', adminCookie)
      .send({ annual_entitlement: 75 });
    expect(rangeRes.status).toBe(400);

    const mgrRes = await request(app)
      .put('/api/leave-balances/128/2026')
      .set('Cookie', managerCookie)
      .send({ annual_entitlement: 14 });
    expect(mgrRes.status).toBe(403);
  });

  it('supports filtering GET /api/leave-balances by user_id for fast modal lookup', async () => {
    const res = await request(app)
      .get('/api/leave-balances?year=2026&user_id=128')
      .set('Cookie', adminCookie);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.balances[0].user.employee_code).toBe('FSV-PROD-128');
  });
});
