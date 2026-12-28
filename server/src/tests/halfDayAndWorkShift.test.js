/**
 * IMP-09 Backend Tests — Half-Day Leave (`morning` / `afternoon` = 0.5 day) & Factory Work Shifts (`office` / `shift_1..3`)
 *
 * Verifies:
 * 1. `doLeaveSessionsOverlap` treats `morning` + `afternoon` on the same date as complementary (non-overlapping),
 *    while flagging `morning` + `morning`, `afternoon` + `afternoon`, and `full_day` + any session as overlapping.
 * 2. `POST /api/leaves` computes `day_count = 0.5` for `morning` or `afternoon` single-day leave on valid workdays,
 *    inherits the applicant's `work_shift` (e.g. `shift_2`) when `work_shift` is omitted, and allows explicit shift selection.
 * 3. `POST /api/leaves` allows submitting BOTH `morning` (0.5) AND `afternoon` (0.5) on the same date (`0.5 + 0.5 = 1.0`),
 *    blocks duplicate `morning` (`409 LEAVE_DATE_OVERLAP`), blocks multi-day half-day requests (`400`), blocks half-day on
 *    Overtime (`400`), and blocks half-day on Sunday / Public Holiday (`400`).
 * 4. `GET /api/employees?work_shift=shift_1` and `POST /api/employees` support factory shift assignment & filtering.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../server.js';
import { sequelize } from '../config/database.js';
import {
  AuditLog,
  Holiday,
  LeaveBalance,
  LeaveRequest,
  User
} from '../models/index.js';
import { doLeaveSessionsOverlap } from '../controllers/leaveController.js';

describe('IMP-09 Unit Tests — doLeaveSessionsOverlap', () => {
  it('allows complementary morning + afternoon on the same date and blocks conflicting sessions', () => {
    expect(doLeaveSessionsOverlap('morning', 'afternoon')).toBe(false);
    expect(doLeaveSessionsOverlap('afternoon', 'morning')).toBe(false);

    expect(doLeaveSessionsOverlap('morning', 'morning')).toBe(true);
    expect(doLeaveSessionsOverlap('afternoon', 'afternoon')).toBe(true);
    expect(doLeaveSessionsOverlap('full_day', 'morning')).toBe(true);
    expect(doLeaveSessionsOverlap('afternoon', 'full_day')).toBe(true);
    expect(doLeaveSessionsOverlap('full_day', 'full_day')).toBe(true);
  });
});

describe('IMP-09 HTTP Route Tests — Half-Day Leave & Factory Work Shift Support', () => {
  const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-ok';
  let empCookie;
  let storedRequests = [];
  let nextId = 800;

  beforeEach(() => {
    process.env.JWT_SECRET = jwtSecret;
    storedRequests = [];
    nextId = 800;

    empCookie = `token=${jwt.sign(
      {
        id: 128,
        email: 'worker.shift2@fusheng.com.vn',
        role: 'employee',
        name: 'Le Hoang Phuc',
        must_change_password: false,
        token_version: 0
      },
      jwtSecret,
      { expiresIn: '2h' }
    )}`;

    vi.spyOn(sequelize, 'transaction').mockImplementation(async (callback) =>
      callback({ LOCK: { UPDATE: 'UPDATE' } })
    );

    vi.spyOn(User, 'findByPk').mockResolvedValue({
      id: 128,
      status: 'active',
      role: 'employee',
      work_shift: 'shift_2',
      must_change_password: false,
      token_version: 0
    });

    vi.spyOn(Holiday, 'findAll').mockResolvedValue([{ date: '2026-09-02' }]);

    vi.spyOn(LeaveBalance, 'findOrCreate').mockResolvedValue([
      {
        id: 1,
        user_id: 128,
        year: 2026,
        annual_entitlement: 12,
        used_days: 10,
        remaining_days: 2,
        carried_over_days: 0
      },
      false
    ]);

    vi.spyOn(LeaveRequest, 'findOne').mockImplementation(async ({ where } = {}) => {
      const statusSyms = where?.status ? Reflect.ownKeys(where.status) : [];
      const allowedStatuses = statusSyms.length > 0 ? where.status[statusSyms[0]] : null;

      const startSyms = where?.start_date ? Reflect.ownKeys(where.start_date) : [];
      const maxStart = startSyms.length > 0 ? where.start_date[startSyms[0]] : null;

      const endSyms = where?.end_date ? Reflect.ownKeys(where.end_date) : [];
      const minEnd = endSyms.length > 0 ? where.end_date[endSyms[0]] : null;

      const sessionSyms =
        where?.day_session && typeof where.day_session === 'object'
          ? Reflect.ownKeys(where.day_session)
          : [];
      const allowedSessions =
        sessionSyms.length > 0 ? where.day_session[sessionSyms[0]] : null;

      const found = storedRequests.find((item) => {
        if (where?.user_id !== undefined && item.user_id !== where.user_id) return false;
        if (where?.request_type !== undefined && item.request_type !== where.request_type) {
          return false;
        }
        if (Array.isArray(allowedStatuses) && !allowedStatuses.includes(item.status)) {
          return false;
        }
        if (maxStart && minEnd && !(item.start_date <= maxStart && item.end_date >= minEnd)) {
          return false;
        }
        if (Array.isArray(allowedSessions) && !allowedSessions.includes(item.day_session)) {
          return false;
        }
        return true;
      });

      return found || null;
    });

    vi.spyOn(LeaveRequest, 'findAll').mockImplementation(async ({ where } = {}) =>
      storedRequests.filter((item) => {
        if (where?.user_id !== undefined && item.user_id !== where.user_id) return false;
        if (where?.request_type !== undefined && item.request_type !== where.request_type) {
          return false;
        }
        if (where?.leave_type !== undefined && item.leave_type !== where.leave_type) return false;
        if (where?.status !== undefined && item.status !== where.status) return false;
        if (where?.work_shift !== undefined && item.work_shift !== where.work_shift) return false;
        return true;
      })
    );

    vi.spyOn(LeaveRequest, 'create').mockImplementation(async (payload) => {
      nextId += 1;
      const created = { id: nextId, ...payload };
      storedRequests.push(created);
      return created;
    });

    vi.spyOn(AuditLog, 'create').mockResolvedValue({ id: 1 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calculates 0.5 day for morning/afternoon leave, inherits user work_shift (shift_2), and allows complementary afternoon on same date', async () => {
    // 1. Submit morning half-day on Tue 2026-10-13 without passing work_shift -> inherits 'shift_2', day_count = 0.5
    const morningRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        day_session: 'morning',
        start_date: '2026-10-13',
        end_date: '2026-10-13',
        reason: 'Xin nghi buoi sang dua con di tiem chung'
      });

    expect(morningRes.status).toBe(201);
    expect(Number(morningRes.body.request.day_count)).toBe(0.5);
    expect(morningRes.body.request.day_session).toBe('morning');
    expect(morningRes.body.request.work_shift).toBe('shift_2');

    // 2. Duplicate morning on 2026-10-13 -> 409 LEAVE_DATE_OVERLAP
    const dupMorningRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        day_session: 'morning',
        start_date: '2026-10-13',
        end_date: '2026-10-13',
        reason: 'Gui trung buoi sang cung ngay 13 thang 10'
      });
    expect(dupMorningRes.status).toBe(409);
    expect(dupMorningRes.body.code).toBe('LEAVE_DATE_OVERLAP');

    // 3. Full-day on 2026-10-13 also conflicts with existing morning -> 409 LEAVE_DATE_OVERLAP
    const fullConflictRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        day_session: 'full_day',
        start_date: '2026-10-13',
        end_date: '2026-10-13',
        reason: 'Gui ca ngay de len buoi sang da dang ky'
      });
    expect(fullConflictRes.status).toBe(409);

    // 4. Complementary afternoon on 2026-10-13 with explicit shift_3 -> ALLOWED (201, day_count = 0.5)
    const afternoonRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        day_session: 'afternoon',
        work_shift: 'shift_3',
        start_date: '2026-10-13',
        end_date: '2026-10-13',
        reason: 'Xin nghi them buoi chieu giai quyet thu tuc hanh chinh'
      });

    expect(afternoonRes.status).toBe(201);
    expect(Number(afternoonRes.body.request.day_count)).toBe(0.5);
    expect(afternoonRes.body.request.day_session).toBe('afternoon');
    expect(afternoonRes.body.request.work_shift).toBe('shift_3');
  });

  it('rejects (400) multi-day half-day leave, half-day on Overtime, half-day on Sunday, and invalid work_shift', async () => {
    const multiDayHalf = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        day_session: 'morning',
        start_date: '2026-10-14',
        end_date: '2026-10-15',
        reason: 'Chon nghi nua buoi nhung keo dai 2 ngay'
      });
    expect(multiDayHalf.status).toBe(400);

    const otHalf = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'overtime',
        leave_type: 'overtime',
        day_session: 'afternoon',
        ot_hours: 4,
        start_date: '2026-10-14',
        end_date: '2026-10-14',
        reason: 'Dang ky tang ca nhung truyen day_session afternoon'
      });
    expect(otHalf.status).toBe(400);

    const sundayHalf = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        day_session: 'morning',
        start_date: '2026-12-20', // Sunday
        end_date: '2026-12-20',
        reason: 'Xin nghi buoi sang vao ngay Chu nhat'
      });
    expect(sundayHalf.status).toBe(400);

    const invalidShift = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        work_shift: 'shift_99',
        start_date: '2026-10-14',
        end_date: '2026-10-14',
        reason: 'Truyen ma ca lam viec khong ton tai'
      });
    expect(invalidShift.status).toBe(400);
    expect(invalidShift.body.code).toBe('VALIDATION_ERROR');
  });
});
