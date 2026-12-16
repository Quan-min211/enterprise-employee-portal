/**
 * Stage 4 Security Pentest & Acceptance Suite — Strict CORS Allowlist & Anti-Subdomain-Bypass (SEC-01)
 *
 * Proves that even when production `CLIENT_URL` is configured with the official Vercel frontend
 * (`https://enterprise-employee-portal.vercel.app`), cross-origin requests from `https://evil.vercel.app`
 * and all subdomain/prefix/suffix/protocol/null-origin spoofing variants are strictly rejected with
 * HTTP 403 (`code: 'CORS_BLOCKED'`) and ZERO `Access-Control-Allow-Origin` / `Allow-Credentials` headers,
 * preventing cross-tenant CSRF token harvesting and authenticated profile exfiltration.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import app, { isOriginAllowed, parseAllowedOrigins } from '../../server.js';

describe('CORS Origin Allowlist Unit Helpers (SEC-01)', () => {
  it('normalizes comma-separated origins and strips trailing slashes and wildcard "*"', () => {
    const origins = parseAllowedOrigins(
      'https://enterprise-employee-portal.vercel.app/, http://localhost:5173 , * '
    );
    expect(origins).toEqual([
      'https://enterprise-employee-portal.vercel.app',
      'http://localhost:5173'
    ]);
  });

  it('allows exact configured origins and server-to-server requests with no Origin header', () => {
    const allowed = ['https://enterprise-employee-portal.vercel.app', 'http://localhost:5173'];

    expect(isOriginAllowed(undefined, allowed)).toBe(true);
    expect(isOriginAllowed('https://enterprise-employee-portal.vercel.app', allowed)).toBe(true);
    expect(isOriginAllowed('https://enterprise-employee-portal.vercel.app/', allowed)).toBe(true);
    expect(isOriginAllowed('http://localhost:5173', allowed)).toBe(true);
  });

  it('rejects https://evil.vercel.app and spoofing variants when official vercel.app domain is configured', () => {
    const allowed = ['https://enterprise-employee-portal.vercel.app'];

    expect(isOriginAllowed('https://evil.vercel.app', allowed)).toBe(false);
    expect(isOriginAllowed('https://evil-phishing.vercel.app', allowed)).toBe(false);
    expect(isOriginAllowed('https://enterprise-employee-portal-evil.vercel.app', allowed)).toBe(false);
    expect(isOriginAllowed('https://enterprise-employee-portal.vercel.app.evil.com', allowed)).toBe(false);
    expect(isOriginAllowed('https://sub.enterprise-employee-portal.vercel.app', allowed)).toBe(false);
    expect(isOriginAllowed('http://enterprise-employee-portal.vercel.app', allowed)).toBe(false);
    expect(isOriginAllowed('null', allowed)).toBe(false);
  });
});

describe('Live Express Pentest PoC — Rejecting https://evil.vercel.app (SEC-01 / Stage 4)', () => {
  const originalClientUrl = process.env.CLIENT_URL;

  beforeEach(() => {
    process.env.CLIENT_URL = 'https://enterprise-employee-portal.vercel.app,http://localhost:5173';
  });

  afterEach(() => {
    if (originalClientUrl === undefined) {
      delete process.env.CLIENT_URL;
    } else {
      process.env.CLIENT_URL = originalClientUrl;
    }
  });

  it('blocks https://evil.vercel.app from reading /api/auth/me or harvesting /api/auth/csrf-token (403 CORS_BLOCKED)', async () => {
    // 1. PoC step: attacker page at https://evil.vercel.app attempts credentialed fetch to /api/auth/me
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Origin', 'https://evil.vercel.app')
      .set('Cookie', 'token=victim-jwt-cookie-value');

    expect(meRes.status).toBe(403);
    expect(meRes.body.success).toBe(false);
    expect(meRes.body.code).toBe('CORS_BLOCKED');
    expect(meRes.headers['access-control-allow-origin']).toBeUndefined();
    expect(meRes.headers['access-control-allow-credentials']).toBeUndefined();
    expect(meRes.body.csrfToken).toBeUndefined();
    expect(meRes.body.user).toBeUndefined();

    // 2. PoC step: attacker page attempts to fetch a fresh CSRF token from /api/auth/csrf-token
    const csrfRes = await request(app)
      .get('/api/auth/csrf-token')
      .set('Origin', 'https://evil.vercel.app');

    expect(csrfRes.status).toBe(403);
    expect(csrfRes.body.success).toBe(false);
    expect(csrfRes.body.code).toBe('CORS_BLOCKED');
    expect(csrfRes.headers['access-control-allow-origin']).toBeUndefined();
    expect(csrfRes.body.csrfToken).toBeUndefined();
  });

  it('blocks CORS preflight OPTIONS requests from https://evil.vercel.app targeting state-changing APIs', async () => {
    const preflightRes = await request(app)
      .options('/api/leaves')
      .set('Origin', 'https://evil.vercel.app')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type, X-CSRF-Token');

    expect(preflightRes.status).toBe(403);
    expect(preflightRes.body.code).toBe('CORS_BLOCKED');
    expect(preflightRes.headers['access-control-allow-origin']).toBeUndefined();
    expect(preflightRes.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('blocks lookalike prefix/suffix/HTTP-downgrade/null origins on live endpoints', async () => {
    const spoofedOrigins = [
      'https://enterprise-employee-portal-preview.vercel.app',
      'https://enterprise-employee-portal.vercel.app.attacker.io',
      'http://enterprise-employee-portal.vercel.app',
      'null'
    ];

    for (const badOrigin of spoofedOrigins) {
      const res = await request(app)
        .get('/api/health')
        .set('Origin', badOrigin);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('CORS_BLOCKED');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('permits the exact official Vercel origin https://enterprise-employee-portal.vercel.app with credentials', async () => {
    const officialOrigin = 'https://enterprise-employee-portal.vercel.app';

    const res = await request(app)
      .get('/api/health')
      .set('Origin', officialOrigin);

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(officialOrigin);
    expect(res.headers['access-control-allow-credentials']).toBe('true');

    const preflightRes = await request(app)
      .options('/api/leaves')
      .set('Origin', officialOrigin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type, X-CSRF-Token');

    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers['access-control-allow-origin']).toBe(officialOrigin);
    expect(preflightRes.headers['access-control-allow-credentials']).toBe('true');
  });
});
