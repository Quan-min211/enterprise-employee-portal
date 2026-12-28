import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { body, param, query } from 'express-validator';
import {
  changeMyPassword,
  createEmployee,
  deactivateEmployee,
  exportEmployees,
  getEmployeeById,
  getEmployees,
  updateEmployee,
  updateMyProfile
} from '../controllers/employeeController.js';
import { checkMustChangePassword, checkRole, verifyToken } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { passwordValidator } from '../utils/passwordPolicy.js';

const router = Router();

// Strict HTTP/HTTPS protocol validator for avatar URLs (allows null or empty string to clear) — SEC-12
const avatarUrlValidator = () =>
  body('avatar_url')
    .optional({ nullable: true })
    .custom((value) => {
      if (typeof value !== 'string') {
        throw new Error('Avatar phai la URL hop le voi giao thuc http hoac https.');
      }
      return true;
    })
    .bail()
    .trim()
    .if((value) => value.length > 0)
    .isURL({ protocols: ['http', 'https'], require_protocol: true })
    .withMessage('Avatar phai la URL hop le voi giao thuc http hoac https.');

// Strict per-user rate limiter for password change (5 attempts / 15 minutes) — SEC-09
export const passwordChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => `pwd-change:user:${req.user?.id || 'anon'}`,
  skip: (req) => process.env.NODE_ENV === 'test' && !req.headers['x-test-rate-limit'],
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Qua nhieu lan thu doi mat khau. Vui long thu lai sau 15 phut.'
  }
});

router.get(
  '/',
  verifyToken,
  checkMustChangePassword,
  [
    query('search').optional().trim().isLength({ max: 100 }).withMessage('Tu khoa tim kiem toi da 100 ky tu.'),
    query('page').optional().isInt({ min: 1 }).withMessage('Trang khong hop le.'),
    query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Gioi han tu 1 den 50.'),
    query('department_id').optional().isInt({ min: 1 }).withMessage('Phong ban khong hop le.'),
    query('work_shift').optional().isIn(['office', 'shift_1', 'shift_2', 'shift_3']).withMessage('Ca lam viec khong hop le.')
  ],
  validateRequest,
  getEmployees
);

router.post(
  '/',
  verifyToken,
  checkMustChangePassword,
  checkRole(['admin']),
  [
    body('employee_code').trim().isLength({ min: 3, max: 20 }).withMessage('Ma nhan vien tu 3 den 20 ky tu.'),
    body('full_name').trim().isLength({ min: 2, max: 100 }).withMessage('Ho ten tu 2 den 100 ky tu.'),
    body('email').isEmail().withMessage('Email khong hop le.').normalizeEmail(),
    passwordValidator('password', false),
    body('role').optional().isIn(['admin', 'manager', 'employee']).withMessage('Vai tro khong hop le.'),
    body('work_shift').optional().isIn(['office', 'shift_1', 'shift_2', 'shift_3']).withMessage('Ca lam viec khong hop le.'),
    body('department_id').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Phong ban khong hop le.'),
    body('hire_date').optional({ nullable: true }).isISO8601().withMessage('Ngay vao lam khong hop le.'),
    avatarUrlValidator(),
    body('status').optional().isIn(['active', 'inactive']).withMessage('Trang thai khong hop le.'),
    body('must_change_password').optional().isBoolean().withMessage('must_change_password phai la boolean.')
  ],
  validateRequest,
  createEmployee
);

router.put(
  '/me',
  verifyToken,
  checkMustChangePassword,
  [
    body('full_name').optional().trim().isLength({ min: 2, max: 100 }).withMessage('Ho ten tu 2 den 100 ky tu.'),
    body('phone').optional({ nullable: true }).trim().isLength({ max: 20 }).withMessage('So dien thoai toi da 20 ky tu.'),
    avatarUrlValidator()
  ],
  validateRequest,
  updateMyProfile
);

router.put(
  '/me/password',
  verifyToken,
  passwordChangeLimiter,
  [
    body('current_password').notEmpty().withMessage('Mat khau hien tai la bat buoc.'),
    passwordValidator('new_password', false)
  ],
  validateRequest,
  changeMyPassword
);

router.get(
  '/export',
  verifyToken,
  checkMustChangePassword,
  checkRole(['admin', 'manager']),
  [
    query('search').optional().trim().isLength({ max: 100 }).withMessage('Tu khoa tim kiem toi da 100 ky tu.'),
    query('department_id').optional().isInt({ min: 1 }).withMessage('Phong ban khong hop le.'),
    query('work_shift').optional().isIn(['office', 'shift_1', 'shift_2', 'shift_3']).withMessage('Ca lam viec khong hop le.'),
    query('status').optional().isIn(['active', 'inactive', 'all']).withMessage('Trang thai khong hop le.')
  ],
  validateRequest,
  exportEmployees
);

router.get(
  '/:id',
  verifyToken,
  checkMustChangePassword,
  [param('id').isInt({ min: 1 }).withMessage('Ma nhan vien khong hop le.')],
  validateRequest,
  getEmployeeById
);

router.put(
  '/:id',
  verifyToken,
  checkMustChangePassword,
  checkRole(['admin']),
  [
    param('id').isInt({ min: 1 }).withMessage('Ma nhan vien khong hop le.'),
    body('employee_code').optional().trim().isLength({ min: 3, max: 20 }).withMessage('Ma nhan vien tu 3 den 20 ky tu.'),
    body('full_name').optional().trim().isLength({ min: 2, max: 100 }).withMessage('Ho ten tu 2 den 100 ky tu.'),
    body('email').optional().isEmail().withMessage('Email khong hop le.').normalizeEmail(),
    passwordValidator('password', true),
    body('role').optional().isIn(['admin', 'manager', 'employee']).withMessage('Vai tro khong hop le.'),
    body('work_shift').optional().isIn(['office', 'shift_1', 'shift_2', 'shift_3']).withMessage('Ca lam viec khong hop le.'),
    body('department_id').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Phong ban khong hop le.'),
    body('hire_date').optional({ nullable: true }).isISO8601().withMessage('Ngay vao lam khong hop le.'),
    avatarUrlValidator(),
    body('status').optional().isIn(['active', 'inactive']).withMessage('Trang thai khong hop le.'),
    body('must_change_password').optional().isBoolean().withMessage('must_change_password phai la boolean.'),
    body('unlock').optional().isBoolean().withMessage('unlock phai la boolean.')
  ],
  validateRequest,
  updateEmployee
);

router.delete(
  '/:id',
  verifyToken,
  checkMustChangePassword,
  checkRole(['admin']),
  [param('id').isInt({ min: 1 }).withMessage('Ma nhan vien khong hop le.')],
  validateRequest,
  deactivateEmployee
);

export default router;
