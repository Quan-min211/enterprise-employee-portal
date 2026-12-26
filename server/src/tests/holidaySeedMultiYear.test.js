/**
 * IMP-07 Backend Unit & HTTP Tests — Year-Aware Vietnam Holiday Seeding (`POST /api/holidays/seed-defaults`)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../server.js';
import { AuditLog, Holiday, User } from '../models/index.js';
import { buildVietnamHolidaysForYear } from '../controllers/holidayController.js';

describe('IMP-07 — Multi-Year Vietnam Holiday Seeding', () => {
  const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-ok';
  let adminCookie;

  beforeEach(() => {
    process.env.JWT_SECRET = jwtSecret;
    adminCookie = `token=${jwt.sign(
      {
        id: 1,
        email: 'admin@fusheng.com.vn',
        role: 'admin',
        name: 'Nguyen Minh Quan',
        must_change_password: false,
        token_version: 0
      },
      jwtSecret,
      { expiresIn: '2h' }
    )}`;

    vi.spyOn(User, 'findByPk').mockResolvedValue({
      id: 1,
      status: 'active',
      role: 'admin',
      must_change_password: false,
      token_version: 0
    });
    vi.spyOn(AuditLog, 'create').mockResolvedValue({ id: 1 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds 12 holidays for 2026, 10 holidays for 2027, and 4 fixed solar holidays for other years', () => {
    expect(buildVietnamHolidaysForYear(2026)).toHaveLength(12);
    expect(buildVietnamHolidaysForYear(2027)).toHaveLength(10);
    expect(buildVietnamHolidaysForYear(2028)).toEqual([
      { date: '2028-01-01', name: 'Tết Dương lịch', type: 'national' },
      { date: '2028-04-30', name: 'Ngày Giải phóng miền Nam', type: 'national' },
      { date: '2028-05-01', name: 'Quốc tế Lao động', type: 'national' },
      { date: '2028-09-02', name: 'Ngày Quốc khánh nước CHXHCN Việt Nam', type: 'national' }
    ]);
  });

  it('seeds holidays for the requested year (e.g. 2027) and writes a holiday.seed audit log', async () => {
    const createdDates = [];
    vi.spyOn(Holiday, 'findOne').mockResolvedValue(null);
    vi.spyOn(Holiday, 'create').mockImplementation(async (item) => {
      createdDates.push(item.date);
      return { id: createdDates.length, ...item };
    });

    const res = await request(app)
      .post('/api/holidays/seed-defaults')
      .set('Cookie', adminCookie)
      .send({ year: 2027 });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.year).toBe(2027);
    expect(res.body.created).toBe(10);
    expect(createdDates[0]).toBe('2027-01-01');
    expect(AuditLog.create).toHaveBeenCalledTimes(1);
  });

  it('rejects out-of-range year (< 2020 or > 2100) with 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/holidays/seed-defaults')
      .set('Cookie', adminCookie)
      .send({ year: 1999 });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
