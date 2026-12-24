/**
 * IMP-06 — Expired Announcements Filtering (`expires_at < CURDATE()`) & Admin Flag Tests
 *
 * Verifies:
 * 1. `isAnnouncementExpired` treats `null`, future dates, and TODAY (`expires_at === today`) as active,
 *    and dates strictly before today (`expires_at < today`) as expired.
 * 2. `GET /api/announcements` hides expired announcements by default for all roles, ignores
 *    `?include_expired=true` for non-admin users (`employee`, `manager`), and returns expired items
 *    tagged with `is_expired: true` when requested by `admin` (`?include_expired=true`).
 * 3. `GET /api/dashboard/summary` excludes expired announcements from both `recentAnnouncements`
 *    and manager `urgentAnnouncements`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../server.js';
import {
  Announcement,
  Department,
  Holiday,
  LeaveBalance,
  LeaveRequest,
  User
} from '../models/index.js';
import {
  buildActiveAnnouncementWhere,
  getCurrentDateString,
  isAnnouncementExpired
} from '../controllers/announcementController.js';

const shiftDays = (baseDateStr, deltaDays) => {
  const d = new Date(`${baseDateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
};

describe('IMP-06 Unit Tests — Announcement Expiration Helpers', () => {
  it('evaluates expires_at < CURDATE() accurately (today remains active until end of day)', () => {
    const refToday = '2026-12-24';

    expect(isAnnouncementExpired(null, refToday)).toBe(false);
    expect(isAnnouncementExpired('2026-12-25', refToday)).toBe(false);
    expect(isAnnouncementExpired(new Date('2026-12-24T00:00:00.000Z'), refToday)).toBe(false);
    expect(isAnnouncementExpired('2026-12-24', refToday)).toBe(false);
    expect(isAnnouncementExpired('2026-12-23', refToday)).toBe(true);
    expect(isAnnouncementExpired(new Date('2026-12-23T00:00:00.000Z'), refToday)).toBe(true);
  });

  it('formats getCurrentDateString as YYYY-MM-DD and builds active Sequelize where filter', () => {
    const formatted = getCurrentDateString(new Date('2026-12-23T18:30:00.000Z'), 'Asia/Ho_Chi_Minh');
    // 18:30 UTC on Dec 23 is 01:30 AM Dec 24 in Vietnam (UTC+7)
    expect(formatted).toBe('2026-12-24');

    const activeWhere = buildActiveAnnouncementWhere('2026-12-24');
    expect(activeWhere.status).toBe('published');
    expect(Reflect.ownKeys(activeWhere).length).toBeGreaterThanOrEqual(2);
  });
});

describe('IMP-06 HTTP Route Tests — GET /api/announcements & GET /api/dashboard/summary', () => {
  const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-ok';
  let empCookie;
  let managerCookie;
  let adminCookie;
  let dataset;

  const matchesWhereClause = (row, where = {}) => {
    if (where.priority && typeof where.priority === 'string' && row.priority !== where.priority) {
      return false;
    }
    if (where.priority && typeof where.priority === 'object') {
      const syms = Reflect.ownKeys(where.priority);
      const allowed = syms.length > 0 ? where.priority[syms[0]] : null;
      if (Array.isArray(allowed) && !allowed.includes(row.priority)) return false;
    }
    if (where.status && row.status !== where.status) {
      return false;
    }

    // Evaluate [Op.or] expiration predicate if present
    const topSymbols = Reflect.ownKeys(where).filter((k) => typeof k === 'symbol');
    for (const sym of topSymbols) {
      const clauses = where[sym];
      if (Array.isArray(clauses)) {
        const matchedAny = clauses.some((clause) => {
          if ('expires_at' in clause && clause.expires_at === null) {
            return row.expires_at === null;
          }
          if (clause.expires_at && typeof clause.expires_at === 'object') {
            const opSyms = Reflect.ownKeys(clause.expires_at);
            const minDate = opSyms.length > 0 ? clause.expires_at[opSyms[0]] : null;
            if (minDate instanceof Date) {
              return row.expires_at !== null && new Date(row.expires_at) >= minDate;
            }
          }
          return false;
        });
        if (!matchedAny) return false;
      }
    }

    return true;
  };

  beforeEach(() => {
    process.env.JWT_SECRET = jwtSecret;
    const todayStr = getCurrentDateString();
    const yesterdayStr = shiftDays(todayStr, -1);
    const tomorrowStr = shiftDays(todayStr, 1);

    dataset = [
      {
        id: 1,
        title: 'Thong bao khong co ngay het han',
        content: 'Noi dung thong bao thuong xuyen cho toan nha may.',
        priority: 'normal',
        status: 'published',
        expires_at: null,
        created_at: '2026-12-10T08:00:00.000Z',
        author: { id: 1, full_name: 'Nguyen Minh Quan', role: 'admin' }
      },
      {
        id: 2,
        title: 'Thong bao het han dung hom nay (con hieu luc)',
        content: 'Noi dung thong bao van con hieu luc trong ngay hom nay.',
        priority: 'important',
        status: 'published',
        expires_at: new Date(`${todayStr}T00:00:00.000Z`),
        created_at: '2026-12-15T08:00:00.000Z',
        author: { id: 2, full_name: 'Tran Thi Thu Ha', role: 'manager' }
      },
      {
        id: 3,
        title: 'Thong bao khan cap con han den ngay mai',
        content: 'Bao tri dien xuong san xuat so 2 vao cuoi tuan.',
        priority: 'urgent',
        status: 'published',
        expires_at: new Date(`${tomorrowStr}T00:00:00.000Z`),
        created_at: '2026-12-18T08:00:00.000Z',
        author: { id: 1, full_name: 'Nguyen Minh Quan', role: 'admin' }
      },
      {
        id: 4,
        title: 'Thong bao khan cap DA HET HAN tu hom qua',
        content: 'Thong bao cu da qua han va phai an khoi bang tin nhan vien.',
        priority: 'urgent',
        status: 'published',
        expires_at: new Date(`${yesterdayStr}T00:00:00.000Z`),
        created_at: '2026-12-01T08:00:00.000Z',
        author: { id: 1, full_name: 'Nguyen Minh Quan', role: 'admin' }
      }
    ];

    const signRoleCookie = (id, role, email) =>
      `token=${jwt.sign(
        { id, email, role, name: role, must_change_password: false, token_version: 0 },
        jwtSecret,
        { expiresIn: '2h' }
      )}`;

    adminCookie = signRoleCookie(1, 'admin', 'admin@fusheng.com.vn');
    managerCookie = signRoleCookie(2, 'manager', 'manager@fusheng.com.vn');
    empCookie = signRoleCookie(3, 'employee', 'employee@fusheng.com.vn');

    vi.spyOn(User, 'findByPk').mockImplementation(async (id) => {
      const numericId = Number(id);
      const roleMap = { 1: 'admin', 2: 'manager', 3: 'employee' };
      return {
        id: numericId,
        status: 'active',
        role: roleMap[numericId] || 'employee',
        department_id: 2,
        must_change_password: false,
        token_version: 0
      };
    });

    vi.spyOn(Announcement, 'findAndCountAll').mockImplementation(async ({ where } = {}) => {
      const filtered = dataset.filter((row) => matchesWhereClause(row, where));
      return { count: filtered.length, rows: filtered };
    });

    vi.spyOn(Announcement, 'findAll').mockImplementation(async ({ where } = {}) =>
      dataset.filter((row) => matchesWhereClause(row, where))
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides expired announcements on GET /api/announcements for employee & manager even if ?include_expired=true is passed', async () => {
    const empDefaultRes = await request(app)
      .get('/api/announcements')
      .set('Cookie', empCookie);

    expect(empDefaultRes.status).toBe(200);
    expect(empDefaultRes.body.total).toBe(3);
    expect(empDefaultRes.body.announcements.map((a) => a.id)).toEqual([1, 2, 3]);
    expect(empDefaultRes.body.announcements.every((a) => a.is_expired === false)).toBe(true);

    // Employee trying to force ?include_expired=true is strictly ignored
    const empBypassAttempt = await request(app)
      .get('/api/announcements?include_expired=true')
      .set('Cookie', empCookie);
    expect(empBypassAttempt.status).toBe(200);
    expect(empBypassAttempt.body.announcements.some((a) => a.id === 4)).toBe(false);

    // Manager also only sees active announcements
    const mgrBypassAttempt = await request(app)
      .get('/api/announcements?include_expired=true')
      .set('Cookie', managerCookie);
    expect(mgrBypassAttempt.status).toBe(200);
    expect(mgrBypassAttempt.body.announcements.some((a) => a.id === 4)).toBe(false);
  });

  it('hides expired announcements by default for Admin, and returns them flagged is_expired=true when ?include_expired=true', async () => {
    const adminDefaultRes = await request(app)
      .get('/api/announcements')
      .set('Cookie', adminCookie);

    expect(adminDefaultRes.status).toBe(200);
    expect(adminDefaultRes.body.total).toBe(3);
    expect(adminDefaultRes.body.announcements.some((a) => a.id === 4)).toBe(false);

    const adminWithExpiredRes = await request(app)
      .get('/api/announcements?include_expired=true')
      .set('Cookie', adminCookie);

    expect(adminWithExpiredRes.status).toBe(200);
    expect(adminWithExpiredRes.body.total).toBe(4);

    const expiredItem = adminWithExpiredRes.body.announcements.find((a) => a.id === 4);
    const activeTodayItem = adminWithExpiredRes.body.announcements.find((a) => a.id === 2);
    expect(expiredItem).toBeDefined();
    expect(expiredItem.is_expired).toBe(true);
    expect(activeTodayItem.is_expired).toBe(false);
  });

  it('excludes expired announcements from Dashboard recentAnnouncements and Manager urgentAnnouncements', async () => {
    vi.spyOn(User, 'count').mockResolvedValue(42);
    vi.spyOn(User, 'findAll').mockResolvedValue([]);
    vi.spyOn(Department, 'count').mockResolvedValue(5);
    vi.spyOn(Department, 'findAll').mockResolvedValue([
      { id: 2, name: 'Phong Hanh chinh Nhan su', code: 'HR' }
    ]);
    vi.spyOn(Department, 'findByPk').mockResolvedValue({
      id: 2,
      name: 'Phong Hanh chinh Nhan su',
      code: 'HR',
      description: 'HR'
    });
    vi.spyOn(LeaveRequest, 'count').mockResolvedValue(0);
    vi.spyOn(LeaveRequest, 'findAll').mockResolvedValue([]);
    vi.spyOn(LeaveBalance, 'findAll').mockResolvedValue([]);
    vi.spyOn(Holiday, 'count').mockResolvedValue(0);
    vi.spyOn(Holiday, 'findAll').mockResolvedValue([]);

    const dashRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Cookie', managerCookie);

    expect(dashRes.status).toBe(200);
    const recentIds = dashRes.body.summary.recentAnnouncements.map((a) => a.id);
    const urgentIds = dashRes.body.summary.urgentAnnouncements.map((a) => a.id);

    expect(recentIds).not.toContain(4);
    expect(urgentIds).toEqual([2, 3]);
    expect(urgentIds).not.toContain(4);
  });
});
