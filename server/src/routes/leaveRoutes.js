import { Router } from 'express';
import { body, param, query } from 'express-validator';
import {
  cancelLeaveRequest,
  createLeaveRequest,
  exportLeaveRequests,
  getLeaveApprovalLogs,
  getLeaveRequests,
  getLeaveStats,
  updateLeaveStatus
} from '../controllers/leaveController.js';
import { verifyToken, checkRole, checkMustChangePassword } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();
router.use(verifyToken, checkMustChangePassword);


router.post(
  '/',
  verifyToken,
  [
    body('request_type').optional().isIn(['leave', 'overtime']).withMessage('Loai yeu cau khong hop le.'),
    body('leave_type').optional().isIn(['annual', 'sick', 'unpaid', 'overtime', 'other']).withMessage('Loai phep khong hop le.'),
    body('start_date').isISO8601().withMessage('Ngay bat dau khong hop le.'),
    body('end_date')
      .isISO8601()
      .withMessage('Ngay ket thuc khong hop le.')
      .bail()
      .custom((endDate, { req }) => {
        const startDate = req.body?.start_date;
        if (!startDate) return true;
        const startMs = Date.parse(String(startDate).slice(0, 10));
        const endMs = Date.parse(String(endDate).slice(0, 10));
        if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs < startMs) {
          throw new Error('Ngay ket thuc phai lon hon hoac bang ngay bat dau.');
        }
        return true;
      }),
    body('ot_hours')
      .optional({ nullable: true })
      .custom((value, { req }) => {
        if (value === '') return true;

        const effectiveRequestType = req.body?.request_type || 'leave';
        if (effectiveRequestType === 'leave') {
          throw new Error('Khong duoc truyen ot_hours khi loai yeu cau la nghi phep.');
        }

        if (
          typeof value === 'boolean' ||
          typeof value === 'object' ||
          (typeof value === 'string' && value.trim() === '')
        ) {
          throw new Error('So gio OT phai la so hop le tu 0.5 den 24.');
        }

        const hours = Number(value);
        if (!Number.isFinite(hours) || hours < 0.5 || hours > 24) {
          throw new Error('So gio OT phai nam trong khoang tu 0.5 den 24 gio.');
        }

        return true;
      }),
    body('day_session')
      .optional()
      .isIn(['full_day', 'morning', 'afternoon'])
      .withMessage('Buoi nghi khong hop le.')
      .bail()
      .custom((sessionValue, { req }) => {
        if (sessionValue === 'full_day') return true;
        const effectiveRequestType = req.body?.request_type || 'leave';
        if (effectiveRequestType === 'overtime') {
          throw new Error('Don tang ca khong ap dung che do nghi nua buoi.');
        }
        const startStr = String(req.body?.start_date || '').trim().slice(0, 10);
        const endStr = String(req.body?.end_date || '').trim().slice(0, 10);
        if (startStr && endStr && startStr !== endStr) {
          throw new Error(
            'Che do nghi nua ngay (Buoi sang / Buoi chieu) chi ap dung trong cung mot ngay.'
          );
        }
        return true;
      }),
    body('work_shift')
      .optional()
      .isIn(['office', 'shift_1', 'shift_2', 'shift_3'])
      .withMessage('Ca lam viec khong hop le.'),
    body('reason').trim().isLength({ min: 10, max: 1000 }).withMessage('Ly do tu 10 den 1000 ky tu.')
  ],
  validateRequest,
  createLeaveRequest
);

router.get(
  '/',
  verifyToken,
  [
    query('status').optional().isIn(['pending', 'approved', 'rejected', 'cancelled']).withMessage('Trang thai khong hop le.'),
    query('request_type').optional().isIn(['leave', 'overtime']).withMessage('Nhom yeu cau khong hop le.'),
    query('leave_type').optional().isIn(['annual', 'sick', 'unpaid', 'overtime', 'other']).withMessage('Loai phep khong hop le.'),
    query('work_shift').optional().isIn(['office', 'shift_1', 'shift_2', 'shift_3']).withMessage('Ca lam viec khong hop le.'),
    query('day_session').optional().isIn(['full_day', 'morning', 'afternoon']).withMessage('Buoi nghi khong hop le.'),
    query('department_id').optional().isInt({ min: 1 }).withMessage('Phong ban khong hop le.'),
    query('user_id').optional().isInt({ min: 1 }).withMessage('Nhan vien khong hop le.'),
    query('search').optional().trim().isLength({ max: 100 }).withMessage('Tu khoa tim kiem toi da 100 ky tu.'),
    query('date_from').optional().isISO8601().withMessage('Ngay bat dau loc khong hop le.'),
    query('date_to').optional().isISO8601().withMessage('Ngay ket thuc loc khong hop le.'),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 50 })
  ],
  validateRequest,
  getLeaveRequests
);

router.get(
  '/export',
  verifyToken,
  checkRole(['admin', 'manager']),
  [
    query('status').optional().isIn(['pending', 'approved', 'rejected', 'cancelled']).withMessage('Trang thai khong hop le.'),
    query('request_type').optional().isIn(['leave', 'overtime']).withMessage('Nhom yeu cau khong hop le.'),
    query('leave_type').optional().isIn(['annual', 'sick', 'unpaid', 'overtime', 'other']).withMessage('Loai phep khong hop le.'),
    query('work_shift').optional().isIn(['office', 'shift_1', 'shift_2', 'shift_3']).withMessage('Ca lam viec khong hop le.'),
    query('day_session').optional().isIn(['full_day', 'morning', 'afternoon']).withMessage('Buoi nghi khong hop le.'),
    query('department_id').optional().isInt({ min: 1 }).withMessage('Phong ban khong hop le.'),
    query('user_id').optional().isInt({ min: 1 }).withMessage('Nhan vien khong hop le.'),
    query('search').optional().trim().isLength({ max: 100 }).withMessage('Tu khoa tim kiem toi da 100 ky tu.'),
    query('date_from').optional().isISO8601().withMessage('Ngay bat dau loc khong hop le.'),
    query('date_to').optional().isISO8601().withMessage('Ngay ket thuc loc khong hop le.')
  ],
  validateRequest,
  exportLeaveRequests
);

router.get(
  '/stats',
  verifyToken,
  [query('year').optional().isInt({ min: 2020, max: 2100 }).withMessage('Nam thong ke khong hop le.')],
  validateRequest,
  getLeaveStats
);

router.patch(
  '/:id/status',
  verifyToken,
  checkRole(['admin', 'manager']),
  [
    param('id').isInt({ min: 1 }).withMessage('Ma don khong hop le.'),
    body('status').isIn(['approved', 'rejected']).withMessage('Trang thai chi co the la approved hoac rejected.'),
    body('manager_comment').optional({ nullable: true }).trim().isLength({ max: 1000 }).withMessage('Ghi chu toi da 1000 ky tu.')
  ],
  validateRequest,
  updateLeaveStatus
);

// Lấy lịch sử phê duyệt của một đơn
router.get(
  '/:id/logs',
  verifyToken,
  [
    param('id').isInt({ min: 1 }).withMessage('Ma don khong hop le.')
  ],
  validateRequest,
  getLeaveApprovalLogs
);

// Nhân viên hủy đơn của chính mình khi còn pending
router.patch(
  '/:id/cancel',
  verifyToken,
  [
    param('id').isInt({ min: 1 }).withMessage('Ma don khong hop le.')
  ],
  validateRequest,
  cancelLeaveRequest
);

export default router;

