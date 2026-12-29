import { Router } from 'express';
import { param, query } from 'express-validator';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../controllers/notificationController.js';
import { checkMustChangePassword, verifyToken } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();
router.use(verifyToken, checkMustChangePassword);

router.get(
  '/',
  verifyToken,
  [
    query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Gioi han tu 1 den 50.'),
    query('unread_only').optional().isIn(['true', 'false', '1', '0']).withMessage('Tham so unread_only khong hop le.')
  ],
  validateRequest,
  getMyNotifications
);

router.patch('/read-all', verifyToken, markAllNotificationsRead);

router.patch(
  '/:id/read',
  verifyToken,
  [param('id').isInt({ min: 1 }).withMessage('ID thong bao khong hop le.')],
  validateRequest,
  markNotificationRead
);

export default router;
