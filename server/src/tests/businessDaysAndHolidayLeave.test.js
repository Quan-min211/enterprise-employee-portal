/**
 * IMP-01 — Pure UTC Business Days Calculation & Sunday/Holiday Leave Rejection Tests
 *
 * Verifies:
 * 1. `parseIsoDateUtc` parses 'YYYY-MM-DD' strictly at 00:00:00.000Z (eliminating the UTC+7
 *    `toISOString()` backward 1-day shift bug) and rejects non-existent calendar dates (e.g. 2026-02-30).
 * 2. `calculateBusinessDays` returns exact `0` (instead of `days || 0.5`) when all dates fall on
 *    Sundays and/or Public Holidays, `0.5` on working Saturdays, and accurate holiday deductions
 *    across multi-day spans regardless of server timezone (`Asia/Ho_Chi_Minh` vs `UTC`).
 * 3. `POST /api/leaves` rejects (`400`) leave requests falling completely on a Sunday or Public Holiday,
 *    while continuing to allow Overtime (`request_type: 'overtime'`) on Sundays and Public Holidays (`201`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../server.js';
import { sequelize } from '../config/database.js';
import { AuditLog, Holiday, LeaveBalance, LeaveRequest, User } from '../models/index.js';
import {
  calculateBusinessDays,
  calculateCalendarDays,
  parseIsoDateUtc
} from '../controllers/leaveController.js';

describe('IMP-01 Unit Tests — parseIsoDateUtc, calculateBusinessDays & calculateCalendarDays', () => {
  it('parses valid YYYY-MM-DD strictly at 00:00:00.000Z without local UTC+7 timezone drift', () => {
    const parsed = parseIsoDateUtc('2026-09-02');
    expect(parsed).toBeInstanceOf(Date);
    expect(parsed.toISOString()).toBe('2026-09-02T00:00:00.000Z');
    expect(parsed.getUTCFullYear()).toBe(2026);
    expect(parsed.getUTCMonth()).toBe(8);
    expect(parsed.getUTCDate()).toBe(2);
    expect(parsed.getUTCDay()).toBe(3); // Wednesday
  });

  it('rejects malformed strings and impossible calendar rollover dates (e.g. Feb 30, Apr 31, non-leap Feb 29)', () => {
    expect(parseIsoDateUtc('2026-02-30')).toBeNull();
    expect(parseIsoDateUtc('2026-02-29')).toBeNull();
    expect(parseIsoDateUtc('2026-04-31')).toBeNull();
    expect(parseIsoDateUtc('02-09-2026')).toBeNull();
    expect(parseIsoDateUtc('')).toBeNull();
    expect(parseIsoDateUtc(null)).toBeNull();

    // Leap year Feb 29 (2028) is valid
    const leapDay = parseIsoDateUtc('2028-02-29');
    expect(leapDay).not.toBeNull();
    expect(leapDay.toISOString().slice(0, 10)).toBe('2028-02-29');
  });

  it('returns 0 (NOT 0.5) when leave falls on a single Sunday or a single Public Holiday', () => {
    // 2026-12-20 is Sunday
    expect(calculateBusinessDays('2026-12-20', '2026-12-20')).toBe(0);

    // 2026-09-02 is Wednesday (Vietnam National Day)
    const holidays = new Set(['2026-09-02']);
    expect(calculateBusinessDays('2026-09-02', '2026-09-02', holidays)).toBe(0);

    // Span covering Sunday (2026-12-20) + Holiday Monday (2026-12-21) -> 0 working days
    expect(calculateBusinessDays('2026-12-20', '2026-12-21', new Set(['2026-12-21']))).toBe(0);

    // Holiday falling on a Saturday (2026-05-02) -> 0 working days (not 0.5)
    expect(calculateBusinessDays('2026-05-02', '2026-05-02', new Set(['2026-05-02']))).toBe(0);
  });

  it('matches exact holiday YYYY-MM-DD without shifting backward 1 day in UTC+7', () => {
    const holidays = new Set(['2026-09-02']);

    // Day before holiday (Tue 2026-09-01) MUST count as 1 working day (old UTC+7 bug shifted 09-02 -> 09-01!)
    expect(calculateBusinessDays('2026-09-01', '2026-09-01', holidays)).toBe(1);
    // Holiday itself (Wed 2026-09-02) MUST count as 0 working days
    expect(calculateBusinessDays('2026-09-02', '2026-09-02', holidays)).toBe(0);
    // Day after holiday (Thu 2026-09-03) MUST count as 1 working day (old UTC+7 bug shifted 09-03 -> 09-02!)
    expect(calculateBusinessDays('2026-09-03', '2026-09-03', holidays)).toBe(1);

    // Tue 09-01 through Thu 09-03 = 2 working days (Tue + Thu, skipping Wed 09-02)
    expect(calculateBusinessDays('2026-09-01', '2026-09-03', holidays)).toBe(2);
  });

  it('counts normal Saturdays as 0.5, Mon-Fri as 1, and Mon-Sun week accurately', () => {
    // Saturday 2026-12-19
    expect(calculateBusinessDays('2026-12-19', '2026-12-19')).toBe(0.5);
    // Full week Mon 2026-12-14 to Sun 2026-12-20 without holidays = 5 + 0.5 + 0 = 5.5
    expect(calculateBusinessDays('2026-12-14', '2026-12-20')).toBe(5.5);
    // Full week Mon 2026-08-31 to Sun 2026-09-06 with Wed 2026-09-02 holiday = 4 + 0.5 = 4.5
    expect(calculateBusinessDays('2026-08-31', '2026-09-06', ['2026-09-02'])).toBe(4.5);
  });

  it('calculates inclusive calendar days for Overtime (including Sundays and Holidays)', () => {
    expect(calculateCalendarDays('2026-12-20', '2026-12-20')).toBe(1); // Sunday OT = 1 day
    expect(calculateCalendarDays('2026-12-19', '2026-12-20')).toBe(2); // Sat + Sun OT = 2 days
    expect(calculateCalendarDays('2026-12-21', '2026-12-20')).toBe(0); // end < start
  });
});

describe('IMP-01 HTTP Route Tests — POST /api/leaves on Sundays & Public Holidays', () => {
  const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-ok';
  let empCookie;

  beforeEach(() => {
    process.env.JWT_SECRET = jwtSecret;
    const token = jwt.sign(
      {
        id: 101,
        email: 'worker.prod@fusheng.com.vn',
        role: 'employee',
        name: 'Le Hoang Phuc',
        must_change_password: false,
        token_version: 0
      },
      jwtSecret,
      { expiresIn: '2h' }
    );
    empCookie = `token=${token}`;

    vi.spyOn(User, 'findByPk').mockResolvedValue({
      id: 101,
      status: 'active',
      role: 'employee',
      must_change_password: false,
      token_version: 0
    });

    vi.spyOn(Holiday, 'findAll').mockImplementation(async ({ where } = {}) => {
      const allHolidays = ['2026-09-02', '2026-04-30', '2026-05-01'];
      const range = where?.date?.[ Reflect.ownKeys(where.date)[0] ];
      if (Array.isArray(range) && range.length === 2) {
        return allHolidays
          .filter((d) => d >= range[0] && d <= range[1])
          .map((date) => ({ date }));
      }
      return allHolidays.map((date) => ({ date }));
    });

    vi.spyOn(LeaveBalance, 'findOrCreate').mockResolvedValue([
      {
        user_id: 101,
        year: 2026,
        annual_entitlement: 12,
        used_days: 2,
        remaining_days: 10,
        carried_over_days: 0
      },
      false
    ]);

    vi.spyOn(sequelize, 'transaction').mockImplementation(async (callback) =>
      callback({ LOCK: { UPDATE: 'UPDATE' } })
    );

    vi.spyOn(LeaveRequest, 'findOne').mockResolvedValue(null);
    vi.spyOn(LeaveRequest, 'findAll').mockResolvedValue([]);

    vi.spyOn(LeaveRequest, 'create').mockImplementation(async (payload) => ({
      id: 9001,
      ...payload
    }));

    vi.spyOn(AuditLog, 'create').mockResolvedValue({ id: 1 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects (400) leave request falling on a Sunday instead of charging 0.5 days', async () => {
    const res = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-12-20', // Sunday
        end_date: '2026-12-20',
        reason: 'Xin nghi phep vao ngay Chu nhat cuoi tuan'
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(LeaveRequest.create).not.toHaveBeenCalled();
  });

  it('rejects (400) leave request falling on a Public Holiday (2026-09-02 National Day)', async () => {
    const res = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-09-02',
        end_date: '2026-09-02',
        reason: 'Xin nghi phep trung ngay Quoc khanh 2 thang 9'
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(LeaveRequest.create).not.toHaveBeenCalled();
  });

  it('allows (201) Overtime (request_type = overtime) on Sunday and Public Holiday', async () => {
    const sundayOtRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'overtime',
        leave_type: 'overtime',
        start_date: '2026-12-20', // Sunday
        end_date: '2026-12-20',
        ot_hours: 8,
        reason: 'Tang ca Chu nhat bao tri day chuyen may nen khi'
      });

    expect(sundayOtRes.status).toBe(201);
    expect(sundayOtRes.body.success).toBe(true);
    expect(Number(sundayOtRes.body.request.day_count)).toBe(1);
    expect(Number(sundayOtRes.body.request.ot_hours)).toBe(8);

    const holidayOtRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'overtime',
        leave_type: 'overtime',
        start_date: '2026-09-02', // National Day Holiday
        end_date: '2026-09-02',
        ot_hours: 6,
        reason: 'Truc ky thuat van hanh xuong ngay le Quoc khanh'
      });

    expect(holidayOtRes.status).toBe(201);
    expect(holidayOtRes.body.success).toBe(true);
    expect(Number(holidayOtRes.body.request.day_count)).toBe(1);
    expect(Number(holidayOtRes.body.request.ot_hours)).toBe(6);
  });

  it('deducts exact holiday from multi-day leave span (2026-09-01 to 2026-09-03 => 2 days)', async () => {
    const res = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-09-01',
        end_date: '2026-09-03',
        reason: 'Nghi phep ket hop dip le Quoc khanh ve tham gia dinh'
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(Number(res.body.request.day_count)).toBe(2);
  });
});
