/**
 * X-Forwarded-For Anti-Spoofing & Trust Proxy Security Tests — SEC-10
 *
 * Verifies that:
 * 1. `resolveTrustProxy` safely parses TRUST_PROXY env configs and never enables permissive boolean `true`.
 * 2. `normalizeIp` & `extractClientIp` strictly use Express's trust-proxy-evaluated `req.ip` (or socket fallback),
 *    never parse raw `req.headers['x-forwarded-for']`, and reject malformed/oversized strings.
 * 3. Behind 1 reverse proxy (`trust proxy = 1`), spoofed left-most `X-Forwarded-For` values cannot poison
 *    `AuditLog.ip_address` or bypass `loginLimiter` IP rate limiting.
 * 4. When `trust proxy = false` (direct exposure without reverse proxy), `X-Forwarded-For` is completely ignored
 *    across `requestLogger`, `errorHandler`, and `extractClientIp`.
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcryptjs';
import app, { resolveTrustProxy } from '../../server.js';
import { sequelize } from '../config/database.js';
import { Department, User, AuditLog } from '../models/index.js';
import { extractClientIp, normalizeIp } from '../utils/auditLogger.js';
import { requestLogger } from '../middleware/requestLogger.js';
import { errorHandler } from '../middleware/errorHandler.js';

let testUser = null;

beforeAll(async () => {
  await sequelize.sync({ force: true });

  const dept = await Department.create({
    code: 'SEC10_DEPT',
    name: 'Phong Bao Mat Ha Tang',
    description: 'Testing X-Forwarded-For anti-spoofing'
  });

  testUser = await User.create({
    employee_code: 'SEC-IP-01',
    full_name: 'Client IP Security Tester',
    email: 'sec10.tester@fusheng.com.vn',
    password: await bcrypt.hash('StrongPass@123', 10),
    role: 'employee',
    department_id: dept.id,
    status: 'active'
  });
});

describe('resolveTrustProxy Configuration Hardening (SEC-10)', () => {
  it('defaults to 1 reverse-proxy hop when TRUST_PROXY is unset or blank', () => {
    expect(resolveTrustProxy(undefined)).toBe(1);
    expect(resolveTrustProxy(null)).toBe(1);
    expect(resolveTrustProxy('')).toBe(1);
    expect(resolveTrustProxy('   ')).toBe(1);
  });

  it('disables proxy trust completely when set to false, 0, off, or none', () => {
    expect(resolveTrustProxy('false')).toBe(false);
    expect(resolveTrustProxy('FALSE')).toBe(false);
    expect(resolveTrustProxy('0')).toBe(false);
    expect(resolveTrustProxy('off')).toBe(false);
    expect(resolveTrustProxy('none')).toBe(false);
    expect(resolveTrustProxy(false)).toBe(false);
    expect(resolveTrustProxy(0)).toBe(false);
    expect(resolveTrustProxy(-1)).toBe(false);
  });

  it('never returns permissive boolean true (coerces "true" safely to 1 hop)', () => {
    expect(resolveTrustProxy('true')).toBe(1);
    expect(resolveTrustProxy('TRUE')).toBe(1);
    expect(resolveTrustProxy(true)).toBe(1);
  });

  it('parses multi-hop counts and explicit subnet/CIDR strings accurately', () => {
    expect(resolveTrustProxy('2')).toBe(2);
    expect(resolveTrustProxy(3)).toBe(3);
    expect(resolveTrustProxy('loopback, uniquelocal')).toBe('loopback, uniquelocal');
    expect(resolveTrustProxy(' 127.0.0.1, 172.16.0.0/12 ')).toBe('127.0.0.1, 172.16.0.0/12');
  });
});

describe('normalizeIp & extractClientIp Sanitization (SEC-10)', () => {
  it('normalizes IPv4-mapped IPv6, port suffixes, bracketed IPv6, and zone indices', () => {
    expect(normalizeIp('::ffff:192.168.10.25')).toBe('192.168.10.25');
    expect(normalizeIp('203.0.113.195:54321')).toBe('203.0.113.195');
    expect(normalizeIp('[2001:db8::1]:8443')).toBe('2001:db8::1');
    expect(normalizeIp('fe80::1%eth0')).toBe('fe80::1');
    expect(normalizeIp('2001:db8::ff00:42:8329')).toBe('2001:db8::ff00:42:8329');
    expect(normalizeIp('::1')).toBe('::1');
  });

  it('rejects malformed, log-injection, or oversized (>45 chars) strings', () => {
    expect(normalizeIp('')).toBeNull();
    expect(normalizeIp(null)).toBeNull();
    expect(normalizeIp('spoofed-host\n[FAKE AUDIT ENTRY]')).toBeNull();
    expect(normalizeIp('999.999.999.999')).toBeNull();
    expect(normalizeIp('A'.repeat(60))).toBeNull();
  });

  it('never trusts raw x-forwarded-for header and falls back to socket IP if req.ip is malformed', () => {
    const rawHeaderOnlyReq = {
      headers: { 'x-forwarded-for': '10.0.0.1, 10.0.0.2' }
    };
    expect(extractClientIp(rawHeaderOnlyReq)).toBeNull();

    const malformedReqIp = {
      ip: 'MALFORMED_XFF_PAYLOAD\r\nINJECTED',
      headers: { 'x-forwarded-for': 'MALFORMED_XFF_PAYLOAD\r\nINJECTED' },
      socket: { remoteAddress: '::ffff:127.0.0.1' }
    };
    expect(extractClientIp(malformedReqIp)).toBe('127.0.0.1');
  });
});

describe('End-to-End Anti-Spoofing Pentest Scenarios (SEC-10)', () => {
  it('ignores attacker-spoofed left-most X-Forwarded-For and records the proxy-appended IP in AuditLog', async () => {
    const traceId = 'sec10-audit-spoof-test-001';
    // Attacker sends fake "1.1.1.1", trusted reverse proxy (hop 1) appends real client IP "203.0.113.88"
    const res = await request(app)
      .post('/api/auth/login')
      .set('X-Request-Id', traceId)
      .set('X-Forwarded-For', '1.1.1.1, 203.0.113.88')
      .send({
        email: testUser.email,
        password: 'StrongPass@123'
      });

    expect(res.status).toBe(200);

    const log = await AuditLog.findOne({
      where: {
        action: 'auth.login',
        user_id: testUser.id,
        request_id: traceId
      }
    });

    expect(log).not.toBeNull();
    expect(log.ip_address).toBe('203.0.113.88');
    expect(log.ip_address).not.toBe('1.1.1.1');
  });

  it('prevents bypassing loginLimiter by rotating spoofed X-Forwarded-For headers', async () => {
    const realAttackerIp = '198.51.100.77';

    // Attempts 1..5 rotate fake left-most X-Forwarded-For values while proxy appends realAttackerIp
    for (let i = 1; i <= 5; i += 1) {
      const res = await request(app)
        .post('/api/auth/login')
        .set('x-test-rate-limit', '1')
        .set('X-Forwarded-For', `10.99.0.${i}, ${realAttackerIp}`)
        .send({
          email: `nonexistent.${i}@fusheng.com.vn`,
          password: 'WrongPassword@123'
        });

      expect(res.status).toBe(401);
    }

    // 6th attempt with a brand-new spoofed left-most IP is STILL blocked with HTTP 429
    const sixthRes = await request(app)
      .post('/api/auth/login')
      .set('x-test-rate-limit', '1')
      .set('X-Forwarded-For', `10.99.0.250, ${realAttackerIp}`)
      .send({
        email: 'nonexistent.6@fusheng.com.vn',
        password: 'WrongPassword@123'
      });

    expect(sixthRes.status).toBe(429);
    expect(sixthRes.body.success).toBe(false);
    expect(sixthRes.body.code).toBe('RATE_LIMIT_EXCEEDED');

    // A legitimate user from a different real IP is not affected
    const otherClientRes = await request(app)
      .post('/api/auth/login')
      .set('x-test-rate-limit', '1')
      .set('X-Forwarded-For', '203.0.113.200')
      .send({
        email: testUser.email,
        password: 'StrongPass@123'
      });

    expect(otherClientRes.status).toBe(200);
  });

  it('falls back safely to socket IP and still writes AuditLog when X-Forwarded-For is oversized/malformed', async () => {
    const traceId = 'sec10-oversized-xff-002';
    const oversizedGarbage = 'X'.repeat(90);

    const res = await request(app)
      .post('/api/auth/login')
      .set('X-Request-Id', traceId)
      .set('X-Forwarded-For', oversizedGarbage)
      .send({
        email: testUser.email,
        password: 'StrongPass@123'
      });

    expect(res.status).toBe(200);

    const log = await AuditLog.findOne({
      where: {
        action: 'auth.login',
        user_id: testUser.id,
        request_id: traceId
      }
    });

    expect(log).not.toBeNull();
    expect(['127.0.0.1', '::1']).toContain(log.ip_address);
  });

  it('completely ignores X-Forwarded-For in requestLogger and errorHandler when TRUST_PROXY=false', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalLogEnabled = process.env.REQUEST_LOG_ENABLED;
    process.env.NODE_ENV = 'production';
    process.env.REQUEST_LOG_ENABLED = 'true';

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const directApp = express();
      directApp.set('trust proxy', resolveTrustProxy('false'));
      directApp.use(requestLogger);
      directApp.get('/direct-ok', (req, res) => {
        res.status(200).json({ resolvedIp: extractClientIp(req) });
      });
      directApp.get('/direct-err', (_req, _res, next) => {
        next(new Error('Simulated internal failure'));
      });
      directApp.use(errorHandler);

      const okRes = await request(directApp)
        .get('/direct-ok')
        .set('X-Forwarded-For', '8.8.8.8');

      expect(okRes.status).toBe(200);
      expect(['127.0.0.1', '::1']).toContain(okRes.body.resolvedIp);
      expect(okRes.body.resolvedIp).not.toBe('8.8.8.8');

      expect(logSpy).toHaveBeenCalled();
      const parsedLog = JSON.parse(logSpy.mock.calls[0][0]);
      expect(['127.0.0.1', '::1']).toContain(parsedLog.ip);
      expect(parsedLog.ip).not.toBe('8.8.8.8');

      const errRes = await request(directApp)
        .get('/direct-err')
        .set('X-Forwarded-For', '8.8.4.4');

      expect(errRes.status).toBe(500);
      const apiErrorLine = errorSpy.mock.calls
        .map((call) => String(call[0]))
        .find((line) => line.includes('[API Error]'));

      expect(apiErrorLine).toBeDefined();
      expect(apiErrorLine).not.toContain('8.8.4.4');
      expect(apiErrorLine).toMatch(/IP: (127\.0\.0\.1|::1)/);
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
      if (originalLogEnabled === undefined) {
        delete process.env.REQUEST_LOG_ENABLED;
      } else {
        process.env.REQUEST_LOG_ENABLED = originalLogEnabled;
      }
      logSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
