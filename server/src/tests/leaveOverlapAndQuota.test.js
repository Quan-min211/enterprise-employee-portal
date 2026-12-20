/**
 * IMP-02 — Overlapping Leave/OT Request Prevention & Cumulative Pending Quota Enforcement Tests
 *
 * Verifies:
 * 1. `POST /api/leaves` blocks (`409 LEAVE_DATE_OVERLAP`) duplicate or partially overlapping
 *    `pending` / `approved` requests of the same `request_type` (exact match, partial left/right
 *    overlap, containment, boundary single-day touch).
 * 2. Previously `cancelled` or `rejected` requests do NOT block re-submitting on the same dates,
 *    and Sunday Overtime (`overtime`) does NOT falsely block a Friday-Monday `leave` span.
 * 3. `POST /api/leaves` aggregates existing `pending` annual-leave days (`pending_days`) and rejects
 *    (`400 INSUFFICIENT_LEAVE_BALANCE`) when `pending_days + day_count > remaining_days`, while
 *    non-annual leave types (`sick`, `unpaid`) remain unaffected by annual quota.
 * 4. `PATCH /api/leaves/:id/status` (`approved`) re-validates both `LEAVE_DATE_OVERLAP` (`409`) and
 *    `INSUFFICIENT_LEAVE_BALANCE` (`400`) inside the row-locked transaction so balances can never go negative.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../server.js';
import { sequelize } from '../config/database.js';
import {
  AuditLog,
  Holiday,
  LeaveApprovalLog,
  LeaveBalance,
  LeaveRequest,
  User
} from '../models/index.js';

describe('IMP-02 — Overlapping Leave Detection & Pending Annual Leave Quota Guards', () => {
  const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-ok';
  let empCookie;
  let adminCookie;

  // In-memory store simulating `leave_requests` and `leave_balances` across sequential requests
  let storedRequests = [];
  let storedBalance = null;
  let nextId = 500;

  const matchesDateOverlap = (item, startDate, endDate) =>
    item.start_date <= endDate && item.end_date >= startDate;

  beforeEach(() => {
    process.env.JWT_SECRET = jwtSecret;
    storedRequests = [];
    nextId = 500;
    storedBalance = {
      id: 1,
      user_id: 101,
      year: 2026,
      annual_entitlement: 12,
      used_days: 9,
      remaining_days: 3,
      carried_over_days: 0,
      save: vi.fn(async function saveBalance() {
        return this;
      })
    };

    const empToken = jwt.sign(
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
    empCookie = `token=${empToken}`;

    const adminToken = jwt.sign(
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
    );
    adminCookie = `token=${adminToken}`;

    vi.spyOn(sequelize, 'transaction').mockImplementation(async (callback) =>
      callback({ LOCK: { UPDATE: 'UPDATE' } })
    );

    vi.spyOn(User, 'findByPk').mockImplementation(async (id) => {
      if (Number(id) === 1) {
        return {
          id: 1,
          status: 'active',
          role: 'admin',
          must_change_password: false,
          token_version: 0
        };
      }
      return {
        id: 101,
        status: 'active',
        role: 'employee',
        department_id: 3,
        must_change_password: false,
        token_version: 0
      };
    });

    vi.spyOn(Holiday, 'findAll').mockResolvedValue([]);

    vi.spyOn(LeaveBalance, 'findOrCreate').mockImplementation(async () => [storedBalance, false]);
    vi.spyOn(LeaveBalance, 'findOne').mockImplementation(async () => storedBalance);

    vi.spyOn(LeaveRequest, 'findOne').mockImplementation(async ({ where } = {}) => {
      const userId = where?.user_id;
      const requestType = where?.request_type;
      const statusSymbols = where?.status ? Reflect.ownKeys(where.status) : [];
      const allowedStatuses = statusSymbols.length > 0 ? where.status[statusSymbols[0]] : null;

      const startSymbols = where?.start_date ? Reflect.ownKeys(where.start_date) : [];
      const maxStart = startSymbols.length > 0 ? where.start_date[startSymbols[0]] : null;

      const endSymbols = where?.end_date ? Reflect.ownKeys(where.end_date) : [];
      const minEnd = endSymbols.length > 0 ? where.end_date[endSymbols[0]] : null;

      const idSymbols = where?.id ? Reflect.ownKeys(where.id) : [];
      const excludedId = idSymbols.length > 0 ? where.id[idSymbols[0]] : null;

      const found = storedRequests.find((item) => {
        if (userId !== undefined && item.user_id !== userId) return false;
        if (requestType !== undefined && item.request_type !== requestType) return false;
        if (Array.isArray(allowedStatuses) && !allowedStatuses.includes(item.status)) return false;
        if (excludedId !== null && item.id === excludedId) return false;
        if (maxStart && minEnd && !matchesDateOverlap(item, minEnd, maxStart)) return false;
        return true;
      });

      return found || null;
    });

    vi.spyOn(LeaveRequest, 'findAll').mockImplementation(async ({ where } = {}) => {
      return storedRequests.filter((item) => {
        if (where?.user_id !== undefined && item.user_id !== where.user_id) return false;
        if (where?.request_type !== undefined && item.request_type !== where.request_type) return false;
        if (where?.leave_type !== undefined && item.leave_type !== where.leave_type) return false;
        if (where?.status !== undefined && item.status !== where.status) return false;
        if (where?.start_date) {
          const syms = Reflect.ownKeys(where.start_date);
          const bounds = syms.map((s) => where.start_date[s]);
          if (bounds.length === 2 && (item.start_date < bounds[0] || item.start_date > bounds[1])) {
            return false;
          }
        }
        return true;
      });
    });

    vi.spyOn(LeaveRequest, 'findByPk').mockImplementation(async (id) => {
      return storedRequests.find((item) => item.id === Number(id)) || null;
    });

    vi.spyOn(LeaveRequest, 'create').mockImplementation(async (payload) => {
      nextId += 1;
      const created = {
        id: nextId,
        ...payload,
        save: vi.fn(async function saveReq() {
          return this;
        })
      };
      storedRequests.push(created);
      return created;
    });

    vi.spyOn(LeaveApprovalLog, 'create').mockResolvedValue({ id: 1 });
    vi.spyOn(AuditLog, 'create').mockResolvedValue({ id: 1 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks (409 LEAVE_DATE_OVERLAP) exact duplicate, partial overlap, contained, and boundary-touching leave dates', async () => {
    // Existing pending leave: Wed 2026-10-14 to Fri 2026-10-16 (3 days, fits remaining_days = 3)
    const firstRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'sick',
        start_date: '2026-10-14',
        end_date: '2026-10-16',
        reason: 'Nghi om co giay xac nhan cua benh vien da khoa'
      });
    expect(firstRes.status).toBe(201);

    const overlappingRanges = [
      ['2026-10-14', '2026-10-16'], // Exact duplicate
      ['2026-10-13', '2026-10-15'], // Left partial overlap
      ['2026-10-15', '2026-10-19'], // Right partial overlap
      ['2026-10-15', '2026-10-15'], // Strictly contained single day
      ['2026-10-12', '2026-10-20'], // Superset wrapping existing leave
      ['2026-10-16', '2026-10-19']  // Boundary single-day touch on 2026-10-16
    ];

    for (const [start_date, end_date] of overlappingRanges) {
      const conflictRes = await request(app)
        .post('/api/leaves')
        .set('Cookie', empCookie)
        .send({
          request_type: 'leave',
          leave_type: 'unpaid',
          start_date,
          end_date,
          reason: 'Nop don trung khoang ngay voi don dang cho duyet'
        });

      expect(conflictRes.status).toBe(409);
      expect(conflictRes.body.code).toBe('LEAVE_DATE_OVERLAP');
      expect(conflictRes.body.conflict.id).toBe(firstRes.body.request.id);
    }
  });

  it('allows re-submitting on dates of cancelled or rejected requests and allows Sunday OT inside a Fri-Mon leave span', async () => {
    storedRequests.push(
      {
        id: 401,
        user_id: 101,
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-11-02',
        end_date: '2026-11-03',
        day_count: 2,
        status: 'cancelled'
      },
      {
        id: 402,
        user_id: 101,
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-11-02',
        end_date: '2026-11-03',
        day_count: 2,
        status: 'rejected'
      },
      {
        id: 403,
        user_id: 101,
        request_type: 'overtime',
        leave_type: 'overtime',
        start_date: '2026-11-08', // Sunday OT
        end_date: '2026-11-08',
        day_count: 1,
        ot_hours: 8,
        status: 'approved'
      }
    );

    // 1. Re-submit on cancelled/rejected dates -> 201 Created
    const retryRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-11-02',
        end_date: '2026-11-03',
        reason: 'Nop lai don nghi phep sau khi don cu da huy'
      });
    expect(retryRes.status).toBe(201);

    // 2. Submit sick leave Fri 2026-11-06 to Mon 2026-11-09 crossing Sunday OT (2026-11-08) -> 201 Created
    const crossWeekendLeaveRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'sick',
        start_date: '2026-11-06',
        end_date: '2026-11-09',
        reason: 'Nghi om tu thu Sau qua thu Hai khong bi chan boi OT Chu nhat'
      });
    expect(crossWeekendLeaveRes.status).toBe(201);

    // 3. Duplicate Sunday OT on 2026-11-08 IS blocked with 409 LEAVE_DATE_OVERLAP
    const dupOtRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'overtime',
        leave_type: 'overtime',
        start_date: '2026-11-08',
        end_date: '2026-11-08',
        ot_hours: 4,
        reason: 'Dang ky trung tang ca Chu nhat da duoc duyet'
      });
    expect(dupOtRes.status).toBe(409);
    expect(dupOtRes.body.code).toBe('LEAVE_DATE_OVERLAP');
  });

  it('blocks (400 INSUFFICIENT_LEAVE_BALANCE) cumulative pending annual leave requests exceeding remaining_days', async () => {
    // Employee has remaining_days = 3 in 2026.
    // Request #1: Mon 2026-10-05 to Tue 2026-10-06 = 2 days -> Pending (available becomes 1 day)
    const req1 = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-10-05',
        end_date: '2026-10-06',
        reason: 'Nghi phep nam dot 1 giai quyet viec gia dinh'
      });
    expect(req1.status).toBe(201);

    // Request #2 (non-overlapping dates!): Mon 2026-10-19 to Tue 2026-10-20 = 2 days
    // 2 pending + 2 new = 4 > 3 remaining_days -> MUST reject with 400 INSUFFICIENT_LEAVE_BALANCE!
    const req2 = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-10-19',
        end_date: '2026-10-20',
        reason: 'Co tinh gui nhieu don pending de vuot quy phep nam'
      });

    expect(req2.status).toBe(400);
    expect(req2.body.code).toBe('INSUFFICIENT_LEAVE_BALANCE');
    expect(req2.body.balance).toMatchObject({
      year: 2026,
      remaining_days: 3,
      pending_days: 2,
      available_days: 1
    });

    // Request #3: Single day Wed 2026-10-21 = 1 day -> 2 pending + 1 new = 3 <= 3 remaining -> 201 Created!
    const req3 = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-10-21',
        end_date: '2026-10-21',
        reason: 'Xin nghi not 1 ngay phep nam kha dung con lai'
      });
    expect(req3.status).toBe(201);

    // Unpaid leave on another date still succeeds even when available annual days === 0
    const unpaidRes = await request(app)
      .post('/api/leaves')
      .set('Cookie', empCookie)
      .send({
        request_type: 'leave',
        leave_type: 'unpaid',
        start_date: '2026-10-26',
        end_date: '2026-10-27',
        reason: 'Xin nghi khong luong khi da dung het phep nam'
      });
    expect(unpaidRes.status).toBe(201);
  });

  it('re-validates remaining_days and approved overlap at approval time (PATCH /api/leaves/:id/status)', async () => {
    // Seed a 2-day pending annual leave request, then simulate Admin lowering remaining_days to 1 before approval
    const pendingReq = {
      id: 777,
      user_id: 101,
      request_type: 'leave',
      leave_type: 'annual',
      start_date: '2026-11-16',
      end_date: '2026-11-17',
      day_count: 2,
      status: 'pending',
      save: vi.fn(async function savePending() {
        return this;
      })
    };
    storedRequests.push(pendingReq);
    storedBalance.remaining_days = 1;

    const insufficientApproveRes = await request(app)
      .patch('/api/leaves/777/status')
      .set('Cookie', adminCookie)
      .send({ status: 'approved', manager_comment: 'Duyet don' });

    expect(insufficientApproveRes.status).toBe(400);
    expect(insufficientApproveRes.body.code).toBe('INSUFFICIENT_LEAVE_BALANCE');
    expect(pendingReq.status).toBe('pending');
    expect(storedBalance.remaining_days).toBe(1);

    // Restore remaining_days = 5, but add an already-approved overlapping request on 2026-11-17
    storedBalance.remaining_days = 5;
    storedRequests.push({
      id: 778,
      user_id: 101,
      request_type: 'leave',
      leave_type: 'sick',
      start_date: '2026-11-17',
      end_date: '2026-11-18',
      day_count: 2,
      status: 'approved'
    });

    const overlapApproveRes = await request(app)
      .patch('/api/leaves/777/status')
      .set('Cookie', adminCookie)
      .send({ status: 'approved', manager_comment: 'Duyet don bi trung' });

    expect(overlapApproveRes.status).toBe(409);
    expect(overlapApproveRes.body.code).toBe('LEAVE_DATE_OVERLAP');
    expect(pendingReq.status).toBe('pending');
  });
});
