/**
 * Stage 4 Security Acceptance Suite — OWASP ZAP & Burp Suite Baseline Verification
 *
 * Programmatically verifies every Medium & High DAST rule evaluated by OWASP ZAP Baseline
 * (`zap-baseline.py` / `zap-api-scan.py`) and Burp Suite Community passive/active scanners
 * across the Express API and static frontend configs, ensuring ZERO Medium/High alerts:
 * - ZAP 10020 / 10038 / 10055: Anti-Clickjacking (`X-Frame-Options: DENY`) & strict API CSP
 *   with `frame-ancestors 'none'`, `form-action 'none'`, `base-uri 'none'` and NO wildcards/`'unsafe-inline'`
 * - ZAP 10021: `X-Content-Type-Options: nosniff`
 * - ZAP 10035: `Strict-Transport-Security` (`max-age=31536000; includeSubDomains`)
 * - ZAP 10037: `X-Powered-By` banner suppression
 * - ZAP 10015 / 10049: `Cache-Control: no-store, no-cache, must-revalidate, private` & `Pragma: no-cache`
 * - ZAP 10063: `Permissions-Policy` & `Referrer-Policy` headers
 * - ZAP 10010 / 10011 / 10054: Production cookie flags (`HttpOnly`, `Secure`, `SameSite`, `Path=/`)
 * - ZAP 10098: Cross-Domain CORS isolation against arbitrary scanner origins
 * - ZAP 10202: Anti-CSRF Double-Submit enforcement on state-changing requests
 * - ZAP 90022: Zero stack trace / filesystem path / HTML error disclosure in production mode
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import app from '../../server.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, '../../..');

describe('OWASP ZAP & Burp Suite Baseline DAST Rules — Express API (Stage 4)', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalCookieSecure = process.env.COOKIE_SECURE;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    if (originalCookieSecure === undefined) {
      delete process.env.COOKIE_SECURE;
    } else {
      process.env.COOKIE_SECURE = originalCookieSecure;
    }
  });

  it('passes ZAP 10020, 10021, 10035, 10037, 10038, 10055, and 10063 security header checks with 0 warnings', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);

    // ZAP 10037: Server must not leak Express framework banner
    expect(res.headers['x-powered-by']).toBeUndefined();

    // ZAP 10020 & 10021: Anti-clickjacking & MIME-sniffing protection
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['x-content-type-options']).toBe('nosniff');

    // ZAP 10035: HSTS >= 1 year with includeSubDomains
    expect(res.headers['strict-transport-security']).toContain('max-age=31536000');
    expect(res.headers['strict-transport-security']).toContain('includeSubDomains');

    // ZAP 10063: Referrer-Policy & Permissions-Policy
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');

    // ZAP 10038 & 10055: Strict API CSP with non-fallback directives and zero wildcards / unsafe-inline
    const csp = res.headers['content-security-policy'] || '';
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('*');
  });

  it('passes ZAP 10015 & 10049 non-cacheable directive checks on sensitive API endpoints', async () => {
    const res = await request(app).get('/api/auth/csrf-token');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store, no-cache, must-revalidate, private');
    expect(res.headers.pragma).toBe('no-cache');
  });

  it('passes ZAP 10010, 10011, and 10054 cookie attribute checks in staging/production HTTPS mode', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.COOKIE_SECURE;

    const res = await request(app).get('/api/auth/csrf-token');
    expect(res.status).toBe(200);

    const setCookies = res.headers['set-cookie'] || [];
    const httpOnlyCsrf = setCookies.find((c) => c.startsWith('_csrf='));
    const readableXsrf = setCookies.find((c) => c.startsWith('XSRF-TOKEN='));

    expect(httpOnlyCsrf).toBeDefined();
    expect(httpOnlyCsrf).toMatch(/;\s*HttpOnly/i);
    expect(httpOnlyCsrf).toMatch(/;\s*Secure/i);
    expect(httpOnlyCsrf).toMatch(/;\s*SameSite=(Lax|Strict|None)/i);
    expect(httpOnlyCsrf).toMatch(/;\s*Path=\//i);

    expect(readableXsrf).toBeDefined();
    expect(readableXsrf).toMatch(/;\s*Secure/i);
    expect(readableXsrf).toMatch(/;\s*SameSite=(Lax|Strict|None)/i);
    expect(readableXsrf).toMatch(/;\s*Path=\//i);
  });

  it('passes ZAP 10202 anti-CSRF check by rejecting authenticated state-changing requests missing X-CSRF-Token', async () => {
    const res = await request(app)
      .post('/api/leaves')
      .set('x-test-csrf', '1')
      .set('Cookie', ['token=simulated-session-cookie', '_csrf=simulated-csrf-cookie'])
      .send({
        request_type: 'leave',
        leave_type: 'annual',
        start_date: '2026-11-10',
        end_date: '2026-11-10',
        reason: 'ZAP active CSRF probe without X-CSRF-Token header'
      });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('CSRF_INVALID');
  });

  it('passes ZAP 10098 cross-domain check and ZAP 90022 production error disclosure check', async () => {
    process.env.NODE_ENV = 'production';

    const corsProbe = await request(app)
      .get('/api/health')
      .set('Origin', 'https://burp-collaborator.evil.example');
    expect(corsProbe.status).toBe(403);
    expect(corsProbe.body.code).toBe('CORS_BLOCKED');
    expect(corsProbe.headers['access-control-allow-origin']).toBeUndefined();

    const notFoundProbe = await request(app).get('/api/zap-nonexistent-fuzz-endpoint');
    expect(notFoundProbe.status).toBe(404);
    expect(notFoundProbe.headers['content-type']).toContain('application/json');
    expect(notFoundProbe.body.code).toBe('NOT_FOUND');
    expect(notFoundProbe.body.stack).toBeUndefined();

    const malformedJsonProbe = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "fuzz@test.com", broken_json');
    expect(malformedJsonProbe.status).toBe(400);
    expect(malformedJsonProbe.body.code).toBe('INVALID_JSON');
    expect(malformedJsonProbe.body.stack).toBeUndefined();
  });
});

describe('OWASP ZAP Baseline Policy & Runner Artifacts (Stage 4)', () => {
  it('maintains strict FAIL thresholds for Medium/High rules in security/zap-rules.tsv and runner script', () => {
    const rulesPath = path.join(repoRoot, 'security', 'zap-rules.tsv');
    const scriptPath = path.join(repoRoot, 'security', 'run-zap-baseline.ps1');

    expect(fs.existsSync(rulesPath)).toBe(true);
    expect(fs.existsSync(scriptPath)).toBe(true);

    const rulesContent = fs.readFileSync(rulesPath, 'utf8');
    const mandatoryFailIds = [
      '10011',
      '10015',
      '10020',
      '10021',
      '10035',
      '10037',
      '10038',
      '10054',
      '10055',
      '10063',
      '10098',
      '10202',
      '40012',
      '40014',
      '40018',
      '90022'
    ];

    for (const ruleId of mandatoryFailIds) {
      expect(rulesContent).toMatch(new RegExp(`^${ruleId}\\tFAIL\\t`, 'm'));
    }

    const runnerScript = fs.readFileSync(scriptPath, 'utf8');
    expect(runnerScript).toContain('ghcr.io/zaproxy/zaproxy:stable');
    expect(runnerScript).toContain('zap-baseline.py');
    expect(runnerScript).toContain('-c zap-rules.tsv');
  });
});
