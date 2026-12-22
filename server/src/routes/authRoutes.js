import { Router } from 'express';
import { body } from 'express-validator';
import {
  login,
  logout,
  getMe,
  getCsrfToken,
  parseLoginIdentifier
} from '../controllers/authController.js';
import { verifyToken } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();

router.get('/csrf-token', getCsrfToken);

router.post(
  '/login',
  [
    body('email').custom((value, { req }) => {
      const rawIdentifier = value ?? req.body?.identifier;
      if (typeof rawIdentifier !== 'string' || rawIdentifier.trim().length === 0) {
        throw new Error('Vui lòng nhập Email công vụ hoặc Mã nhân viên.');
      }
      if (!parseLoginIdentifier(rawIdentifier)) {
        throw new Error('Email công vụ hoặc Mã nhân viên không hợp lệ.');
      }
      return true;
    }),
    body('password')
      .isString()
      .notEmpty()
      .withMessage('Mat khau la bat buoc.')
  ],
  validateRequest,
  login
);

router.post('/logout', verifyToken, logout);
router.get('/me', verifyToken, getMe);

export default router;
