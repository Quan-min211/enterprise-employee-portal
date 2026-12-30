/**
 * IMP-11 Performance & Query-Complexity Tests — O(1) SQL Aggregation in `reportController.js`
 * & Batch `bulkCreate` in `leaveBalanceController.js` (Eliminating N+1 & 220-Query Burst)
 *
 * Verifies:
 * 1. `GET /api/reports/monthly-summary` across 8 factory departments executes strictly O(1) queries
 *    (1 `Department.findAll` + 1 grouped `User.findAll` + 1 grouped `LeaveRequest.findAll` = 3 queries total,
 *    with ZERO `User.count` loop calls), while accurately computing per-department & grand-total metrics.
 * 2. `GET /api/leave-balances` across 220 active factory employees executes ZERO `LeaveBalance.findOrCreate`
 *    calls — using at most 1 `LeaveBalance.bulkCreate` + `LeaveBalance.findAll` instead of 220 parallel queries!
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../server.js';
import { Department, LeaveBalance, LeaveRequest, User } from '../models/index.js';

describe('IMP-11 — O(1) Query Complexity for Departmental Reports & 220-Employee Leave Balances', () => {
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
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('aggregates monthly report across 8 departments in exactly 3 ORM queries (zero N+1 loop calls)', async () => {
    const eightDepartments = [
      { id: 1, code: 'ACCT', name: 'Phòng Kế toán' },
      { id: 2, code: 'ENG', name: 'Phòng Kỹ thuật R&D' },
      { id: 3, code: 'HR', name: 'Phòng Hành chính Nhân sự' },
      { id: 4, code: 'IT', name: 'Phòng CNTT' },
      { id: 5, code: 'LOG', name: 'Phòng Kho vận' },
      { id: 6, code: 'PROD', name: 'Khối Sản xuất' },
      { id: 7, code: 'QC', name: 'Phòng Kiểm soát Chất lượng' },
      { id: 8, code: 'SALES', name: 'Phòng Kinh doanh' }
    ];

    const deptFindAllSpy = vi
      .spyOn(Department, 'findAll')
      .mockResolvedValue(eightDepartments);

    const userCountSpy = vi.spyOn(User, 'count');

    const userFindAllSpy = vi.spyOn(User, 'findAll').mockResolvedValue([
      { department_id: 4, staff_count: '8' },
      { department_id: 6, staff_count: '120' }
    ]);

    const leaveFindAllSpy = vi.spyOn(LeaveRequest, 'findAll').mockResolvedValue([
      {
        department_id: 6,
        status: 'approved',
        request_type: 'leave',
        request_count: '10',
        sum_days: '18.5',
        sum_ot_hours: '0'
      },
      {
        department_id: 6,
        status: 'approved',
        request_type: 'overtime',
        request_count: '6',
        sum_days: '6',
        sum_ot_hours: '28.5'
      },
      {
        department_id: 6,
        status: 'rejected',
        request_type: 'leave',
        request_count: '4',
        sum_days: '5',
        sum_ot_hours: '0'
      },
      {
        department_id: 6,
        status: 'pending',
        request_type: 'leave',
        request_count: '2',
        sum_days: '3',
        sum_ot_hours: '0'
      }
    ]);

    const res = await request(app)
      .get('/api/reports/monthly-summary?year=2026')
      .set('Cookie', adminCookie);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.summary).toHaveLength(8);

    // Strictly O(1) query complexity regardless of department count!
    expect(deptFindAllSpy).toHaveBeenCalledTimes(1);
    expect(userFindAllSpy).toHaveBeenCalledTimes(1);
    expect(leaveFindAllSpy).toHaveBeenCalledTimes(1);
    expect(userCountSpy).not.toHaveBeenCalled();

    const prodRow = res.body.summary.find((d) => d.code === 'PROD');
    expect(prodRow).toEqual({
      id: 6,
      code: 'PROD',
      name: 'Khối Sản xuất',
      totalStaff: 120,
      totalRequests: 22,
      approvedCount: 16,
      rejectedCount: 4,
      pendingCount: 2,
      cancelledCount: 0,
      approvedLeaveDays: 18.5,
      approvedOtHours: 28.5,
      approvalRate: '80.0%' // 16 / (16 + 4) = 80.0%
    });

    expect(res.body.grandTotal).toMatchObject({
      totalStaff: 128,
      totalRequests: 22,
      approvedCount: 16,
      rejectedCount: 4,
      pendingCount: 2,
      approvedLeaveDays: 18.5,
      approvedOtHours: 28.5,
      approvalRate: '80.0%'
    });
  });

  it('initializes and loads 220 factory employee leave balances with ZERO findOrCreate burst calls', async () => {
    const bulkUsers = Array.from({ length: 220 }, (_, index) => {
      const id = index + 1;
      return {
        id,
        full_name: `Công nhân Nhà máy ${id}`,
        employee_code: `FSV-W-${String(id).padStart(3, '0')}`,
        department_id: 6,
        department: { id: 6, code: 'PROD', name: 'Khối Sản xuất' }
      };
    });

    // Simulate 100 users already having 2026 balances, and 120 users missing balances
    const existingRows = bulkUsers.slice(0, 100).map((u) => ({
      id: u.id,
      user_id: u.id,
      year: 2026,
      annual_entitlement: 12,
      used_days: 2,
      remaining_days: 10,
      carried_over_days: 0
    }));

    let insertedRows = [];

    vi.spyOn(User, 'findAll').mockResolvedValue(bulkUsers);
    const findOrCreateSpy = vi.spyOn(LeaveBalance, 'findOrCreate');
    const bulkCreateSpy = vi
      .spyOn(LeaveBalance, 'bulkCreate')
      .mockImplementation(async (rows) => {
        insertedRows = rows.map((r, i) => ({ id: 1000 + i, ...r }));
        return insertedRows;
      });

    let findAllCallCount = 0;
    const balanceFindAllSpy = vi
      .spyOn(LeaveBalance, 'findAll')
      .mockImplementation(async () => {
        findAllCallCount += 1;
        return findAllCallCount === 1 ? existingRows : insertedRows;
      });

    const res = await request(app)
      .get('/api/leave-balances?year=2026')
      .set('Cookie', adminCookie);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(220);
    expect(res.body.balances).toHaveLength(220);

    // Zero findOrCreate calls (eliminated 220-query burst!); 1 bulkCreate for the 120 missing users
    expect(findOrCreateSpy).not.toHaveBeenCalled();
    expect(bulkCreateSpy).toHaveBeenCalledTimes(1);
    expect(bulkCreateSpy.mock.calls[0][0]).toHaveLength(120);
    expect(balanceFindAllSpy).toHaveBeenCalledTimes(2);

    // When all 220 users already exist, only 1 LeaveBalance.findAll runs (0 bulkCreate)
    bulkCreateSpy.mockClear();
    balanceFindAllSpy.mockClear();
    balanceFindAllSpy.mockResolvedValueOnce([...existingRows, ...insertedRows]);

    const secondRes = await request(app)
      .get('/api/leave-balances?year=2026')
      .set('Cookie', adminCookie);

    expect(secondRes.status).toBe(200);
    expect(secondRes.body.total).toBe(220);
    expect(bulkCreateSpy).not.toHaveBeenCalled();
    expect(balanceFindAllSpy).toHaveBeenCalledTimes(1);
  });
});
