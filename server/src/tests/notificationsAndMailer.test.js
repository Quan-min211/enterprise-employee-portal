/**
 * IMP-10 Backend Tests — In-App Notification Center (`/api/notifications`) & Automated Nodemailer Dispatch
 *
 * Verifies:
 * 1. `buildLeaveDecisionEmail` & `escapeHtml` generate accurate subject/text/HTML templates and
 *    strictly escape XSS payloads (`<script>`) in user names and manager comments.
 * 2. `sendMailSafe` / `sendLeaveDecisionEmail` return `{ sent: false, skipped: true }` when `SMTP_HOST`
 *    is unset, send via the injected Nodemailer transporter when configured, and isolate SMTP failures
 *    so approval HTTP calls never fail with 500.
 * 3. `PATCH /api/leaves/:id/status` creates an In-App `Notification` (`leave_approved` / `leave_rejected`)
 *    for the applicant AND dispatches the Nodemailer decision email!
 * 4. `GET /api/notifications`, `PATCH /api/notifications/:id/read` (with BOLA/IDOR protection across users),
 *    and `PATCH /api/notifications/read-all` work end-to-end.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../server.js';
import { sequelize } from '../config/database.js';
import {
  AuditLog,
  LeaveApprovalLog,
  LeaveBalance,
  LeaveRequest,
  Notification,
  User
} from '../models/index.js';
import {
  buildLeaveDecisionEmail,
  escapeHtml,
  sendLeaveDecisionEmail,
  setMailTransporterForTests
} from '../services/mailService.js';

describe('IMP-10 Unit Tests — Mail Service Templates, XSS Escaping & SMTP Fallback', () => {
  afterEach(() => {
    setMailTransporterForTests(null);
    delete process.env.SMTP_HOST;
  });

  it('escapes HTML special characters in applicant name and manager comment to prevent email HTML injection', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
    );

    const built = buildLeaveDecisionEmail({
      applicant: { full_name: 'Phúc <img src=x onerror=alert(1)>' },
      approverName: 'Trần Thị Thu Hà',
      request: {
        id: 501,
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-10-15',
        end_date: '2026-10-16',
        day_count: 2
      },
      status: 'approved',
      managerComment: 'Đồng ý <script>evil()</script>',
      portalUrl: 'https://portal.fusheng.com.vn'
    });

    expect(built.subject).toContain('Đơn #501');
    expect(built.subject).toContain('đã được phê duyệt');
    expect(built.html).toContain('ĐÃ PHÊ DUYỆT');
    expect(built.html).not.toContain('<script>evil()</script>');
    expect(built.html).toContain('&lt;script&gt;evil()&lt;/script&gt;');
  });

  it('gracefully skips sending when SMTP_HOST is unset and isolates transporter errors without throwing', async () => {
    delete process.env.SMTP_HOST;

    const skippedRes = await sendLeaveDecisionEmail({
      applicant: { full_name: 'Le Hoang Phuc', email: 'employee@fusheng.com.vn' },
      approverName: 'Admin',
      request: {
        id: 502,
        request_type: 'overtime',
        leave_type: 'overtime',
        start_date: '2026-12-20',
        end_date: '2026-12-20',
        day_count: 1,
        ot_hours: 4
      },
      status: 'rejected',
      managerComment: 'Chưa có kế hoạch tăng ca Chủ nhật tuần này.'
    });

    expect(skippedRes).toEqual({
      sent: false,
      skipped: true,
      reason: 'smtp_not_configured'
    });

    // Inject failing SMTP transporter -> caught cleanly, returns sent: false without throwing
    setMailTransporterForTests({
      sendMail: vi.fn().mockRejectedValue(new Error('SMTP connection refused'))
    });

    const failedSmtpRes = await sendLeaveDecisionEmail({
      applicant: { full_name: 'Le Hoang Phuc', email: 'employee@fusheng.com.vn' },
      approverName: 'Admin',
      request: { id: 503, start_date: '2026-12-21', end_date: '2026-12-21', day_count: 1 },
      status: 'approved'
    });

    expect(failedSmtpRes.sent).toBe(false);
    expect(failedSmtpRes.error).toContain('SMTP connection refused');
  });
});

describe('IMP-10 HTTP Route Tests — /api/notifications & Leave Decision Email + In-App Dispatch', () => {
  const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-ok';
  let adminCookie;
  let empCookie;
  let storedNotifications = [];
  let mockSendMail;

  beforeEach(() => {
    process.env.JWT_SECRET = jwtSecret;
    storedNotifications = [
      {
        id: 1,
        user_id: 128,
        actor_id: 1,
        type: 'announcement_urgent',
        title: 'Thông báo khẩn: Bảo trì điện xưởng 2',
        message: 'Tạm ngắt điện từ 13:00 đến 15:00.',
        link: '/announcements',
        is_read: false,
        read_at: null,
        created_at: '2026-12-28T08:00:00.000Z',
        save: vi.fn(async function saveNotif() {
          return this;
        })
      },
      {
        id: 2,
        user_id: 999, // Belongs to a DIFFERENT employee
        actor_id: 1,
        type: 'leave_approved',
        title: 'Đơn #90 đã được duyệt',
        message: 'Thông báo của người khác.',
        link: '/leaves',
        is_read: false,
        read_at: null,
        created_at: '2026-12-28T09:00:00.000Z',
        save: vi.fn(async function saveOtherNotif() {
          return this;
        })
      }
    ];

    const signRole = (id, role, email, name) =>
      `token=${jwt.sign(
        { id, email, role, name, must_change_password: false, token_version: 0 },
        jwtSecret,
        { expiresIn: '2h' }
      )}`;

    adminCookie = signRole(1, 'admin', 'admin@fusheng.com.vn', 'Nguyễn Minh Quân');
    empCookie = signRole(128, 'employee', 'employee@fusheng.com.vn', 'Lê Hoàng Phúc');

    mockSendMail = vi.fn().mockResolvedValue({ messageId: '<msg-imp10@fusheng.com.vn>' });
    setMailTransporterForTests({ sendMail: mockSendMail });

    vi.spyOn(sequelize, 'transaction').mockImplementation(async (cb) =>
      cb({ LOCK: { UPDATE: 'UPDATE' } })
    );

    vi.spyOn(User, 'findByPk').mockImplementation(async (id) => {
      const numId = Number(id);
      if (numId === 1) {
        return {
          id: 1,
          full_name: 'Nguyễn Minh Quân',
          email: 'admin@fusheng.com.vn',
          status: 'active',
          role: 'admin',
          must_change_password: false,
          token_version: 0
        };
      }
      return {
        id: 128,
        full_name: 'Lê Hoàng Phúc',
        employee_code: 'FSV-PROD-128',
        email: 'employee@fusheng.com.vn',
        status: 'active',
        role: 'employee',
        must_change_password: false,
        token_version: 0
      };
    });

    vi.spyOn(Notification, 'count').mockImplementation(async ({ where } = {}) =>
      storedNotifications.filter(
        (n) => n.user_id === where?.user_id && (where?.is_read === undefined || n.is_read === where.is_read)
      ).length
    );

    vi.spyOn(Notification, 'findAndCountAll').mockImplementation(async ({ where } = {}) => {
      const rows = storedNotifications.filter(
        (n) => n.user_id === where?.user_id && (where?.is_read === undefined || n.is_read === where.is_read)
      );
      return { count: rows.length, rows };
    });

    vi.spyOn(Notification, 'findOne').mockImplementation(async ({ where } = {}) =>
      storedNotifications.find((n) => n.id === where?.id && n.user_id === where?.user_id) || null
    );

    vi.spyOn(Notification, 'update').mockImplementation(async (values, { where } = {}) => {
      let updated = 0;
      storedNotifications.forEach((n) => {
        if (n.user_id === where?.user_id && n.is_read === where?.is_read) {
          Object.assign(n, values);
          updated += 1;
        }
      });
      return [updated];
    });

    vi.spyOn(Notification, 'create').mockImplementation(async (payload) => {
      const created = {
        id: storedNotifications.length + 10,
        ...payload,
        created_at: new Date().toISOString(),
        save: vi.fn(async function saveCreated() {
          return this;
        })
      };
      storedNotifications.unshift(created);
      return created;
    });

    vi.spyOn(AuditLog, 'create').mockResolvedValue({ id: 1 });
    vi.spyOn(LeaveApprovalLog, 'create').mockResolvedValue({ id: 1 });
  });

  afterEach(() => {
    setMailTransporterForTests(null);
    vi.restoreAllMocks();
  });

  it('creates an In-App Notification AND sends an automated Nodemailer email when a leave request is approved', async () => {
    const pendingReq = {
      id: 601,
      user_id: 128,
      request_type: 'leave',
      leave_type: 'annual',
      day_session: 'full_day',
      start_date: '2026-11-10',
      end_date: '2026-11-11',
      day_count: 2,
      status: 'pending',
      save: vi.fn(async function saveReq() {
        return this;
      })
    };

    vi.spyOn(LeaveRequest, 'findByPk').mockResolvedValue(pendingReq);
    vi.spyOn(LeaveRequest, 'findOne').mockResolvedValue(null);
    vi.spyOn(LeaveBalance, 'findOne').mockResolvedValue({
      user_id: 128,
      year: 2026,
      annual_entitlement: 12,
      used_days: 2,
      remaining_days: 10,
      save: vi.fn(async function saveBal() {
        return this;
      })
    });

    const approveRes = await request(app)
      .patch('/api/leaves/601/status')
      .set('Cookie', adminCookie)
      .send({
        status: 'approved',
        manager_comment: 'Đã bố trí người thay ca, duyệt nghỉ phép.'
      });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.emailNotification).toEqual({ sent: true, skipped: false });

    // 1. Verify Nodemailer email sent to employee@fusheng.com.vn
    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const sentMailArgs = mockSendMail.mock.calls[0][0];
    expect(sentMailArgs.to).toBe('employee@fusheng.com.vn');
    expect(sentMailArgs.subject).toContain('#601');
    expect(sentMailArgs.html).toContain('Đã bố trí người thay ca, duyệt nghỉ phép.');

    // 2. Verify employee sees the new unread In-App Notification in GET /api/notifications
    const listRes = await request(app)
      .get('/api/notifications')
      .set('Cookie', empCookie);

    expect(listRes.status).toBe(200);
    expect(listRes.body.unreadCount).toBe(2);
    expect(listRes.body.notifications[0].type).toBe('leave_approved');
    expect(listRes.body.notifications[0].title).toContain('#601 đã được duyệt');
  });

  it('scopes notifications per user (prevents IDOR on PATCH /:id/read) and supports mark-all-read', async () => {
    // Employee 128 trying to mark Employee 999's notification (#2) as read -> 404 NOT_FOUND
    const idorAttempt = await request(app)
      .patch('/api/notifications/2/read')
      .set('Cookie', empCookie);
    expect(idorAttempt.status).toBe(404);

    // Employee 128 marks their own notification (#1) as read -> 200
    const singleReadRes = await request(app)
      .patch('/api/notifications/1/read')
      .set('Cookie', empCookie);
    expect(singleReadRes.status).toBe(200);
    expect(singleReadRes.body.notification.is_read).toBe(true);

    // Add one more unread notification for Employee 128, then call PATCH /api/notifications/read-all
    storedNotifications.push({
      id: 3,
      user_id: 128,
      type: 'leave_rejected',
      title: 'Đơn #605 đã bị từ chối',
      message: 'Trùng lịch kiểm kê cuối năm.',
      is_read: false
    });

    const readAllRes = await request(app)
      .patch('/api/notifications/read-all')
      .set('Cookie', empCookie);
    expect(readAllRes.status).toBe(200);
    expect(readAllRes.body.updatedCount).toBe(1);
  });
});
