/**
 * Frontend Security Headers Configuration Tests — SEC-11
 *
 * Verifies that both Docker Nginx (`client/nginx.conf`) and Vercel (`client/vercel.json`)
 * enforce strict HTTP Security Headers (X-Frame-Options, X-Content-Type-Options,
 * Referrer-Policy, Permissions-Policy, HSTS, and Content-Security-Policy) without
 * breaking SPA routing, Google Fonts, React inline styles, or HTTPS avatar/API requests.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(currentDir, '../..');
const nginxConfPath = path.join(clientRoot, 'nginx.conf');
const vercelJsonPath = path.join(clientRoot, 'vercel.json');

const parseCspDirectives = (cspValue) => {
  const directives = {};
  for (const rawPart of cspValue.split(';')) {
    const part = rawPart.trim();
    if (!part) continue;
    const [name, ...sources] = part.split(/\s+/);
    directives[name] = sources;
  }
  return directives;
};

describe('Frontend Security Headers — client/nginx.conf (SEC-11)', () => {
  const nginxConf = fs.readFileSync(nginxConfPath, 'utf8');

  it('disables server version banner (server_tokens off)', () => {
    expect(nginxConf).toMatch(/\bserver_tokens\s+off\s*;/);
  });

  it('defines all mandatory security headers at server level with `always`', () => {
    expect(nginxConf).toMatch(/add_header\s+X-Frame-Options\s+"DENY"\s+always\s*;/);
    expect(nginxConf).toMatch(/add_header\s+X-Content-Type-Options\s+"nosniff"\s+always\s*;/);
    expect(nginxConf).toMatch(/add_header\s+Referrer-Policy\s+"strict-origin-when-cross-origin"\s+always\s*;/);
    expect(nginxConf).toMatch(
      /add_header\s+Permissions-Policy\s+"camera=\(\), microphone=\(\), geolocation=\(\)"\s+always\s*;/
    );
    expect(nginxConf).toMatch(
      /add_header\s+Strict-Transport-Security\s+"max-age=31536000; includeSubDomains"\s+always\s*;/
    );
  });

  it('does not place add_header inside location blocks (which would drop server-level headers)', () => {
    const firstLocationIdx = nginxConf.indexOf('location ');
    expect(firstLocationIdx).toBeGreaterThan(-1);
    const locationBlocks = nginxConf.slice(firstLocationIdx);
    expect(locationBlocks).not.toMatch(/\badd_header\b/);
  });

  it('hides upstream Helmet security headers in /api/ proxy to avoid duplicates or conflicts', () => {
    const apiBlockMatch = nginxConf.match(/location\s+\/api\/\s*\{([\s\S]*?)\}/);
    expect(apiBlockMatch).not.toBeNull();
    const apiBlock = apiBlockMatch[1];

    expect(apiBlock).toMatch(/proxy_hide_header\s+X-Frame-Options\s*;/);
    expect(apiBlock).toMatch(/proxy_hide_header\s+X-Content-Type-Options\s*;/);
    expect(apiBlock).toMatch(/proxy_hide_header\s+Referrer-Policy\s*;/);
    expect(apiBlock).toMatch(/proxy_hide_header\s+Permissions-Policy\s*;/);
    expect(apiBlock).toMatch(/proxy_hide_header\s+Strict-Transport-Security\s*;/);
    expect(apiBlock).toMatch(/proxy_hide_header\s+Content-Security-Policy\s*;/);
  });

  it('enforces a strict, functional Content-Security-Policy for Nginx', () => {
    const cspMatch = nginxConf.match(/add_header\s+Content-Security-Policy\s+"([^"]+)"\s+always\s*;/);
    expect(cspMatch).not.toBeNull();

    const directives = parseCspDirectives(cspMatch[1]);
    expect(directives['default-src']).toEqual(["'self'"]);
    expect(directives['script-src']).toEqual(["'self'"]);
    expect(directives['script-src']).not.toContain("'unsafe-inline'");
    expect(directives['script-src']).not.toContain("'unsafe-eval'");
    expect(directives['style-src']).toEqual(
      expect.arrayContaining(["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'])
    );
    expect(directives['font-src']).toEqual(
      expect.arrayContaining(["'self'", 'https://fonts.gstatic.com', 'data:'])
    );
    expect(directives['img-src']).toEqual(expect.arrayContaining(["'self'", 'data:', 'blob:', 'https:']));
    expect(directives['img-src']).not.toContain('http:');
    expect(directives['connect-src']).toEqual(["'self'"]);
    expect(directives['object-src']).toEqual(["'none'"]);
    expect(directives['base-uri']).toEqual(["'self'"]);
    expect(directives['form-action']).toEqual(["'self'"]);
    expect(directives['frame-ancestors']).toEqual(["'none'"]);
    // Local Docker Nginx listens on HTTP port 8080; upgrade-insecure-requests must NOT be forced here
    expect(directives['upgrade-insecure-requests']).toBeUndefined();
  });
});

describe('Frontend Security Headers — client/vercel.json (SEC-11)', () => {
  const vercelConfig = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));

  it('preserves SPA fallback rewrite to /index.html', () => {
    expect(Array.isArray(vercelConfig.rewrites)).toBe(true);
    expect(vercelConfig.rewrites).toContainEqual({
      source: '/(.*)',
      destination: '/index.html'
    });
  });

  it('configures all mandatory HTTP security headers for /(.*)', () => {
    expect(Array.isArray(vercelConfig.headers)).toBe(true);
    const rootRule = vercelConfig.headers.find((rule) => rule.source === '/(.*)');
    expect(rootRule).toBeDefined();

    const headerMap = Object.fromEntries(rootRule.headers.map((h) => [h.key, h.value]));
    expect(headerMap['X-Frame-Options']).toBe('DENY');
    expect(headerMap['X-Content-Type-Options']).toBe('nosniff');
    expect(headerMap['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headerMap['Permissions-Policy']).toBe('camera=(), microphone=(), geolocation=()');
    expect(headerMap['Strict-Transport-Security']).toBe('max-age=31536000; includeSubDomains');
    expect(typeof headerMap['Content-Security-Policy']).toBe('string');

    const directives = parseCspDirectives(headerMap['Content-Security-Policy']);
    expect(directives['default-src']).toEqual(["'self'"]);
    expect(directives['script-src']).toEqual(["'self'"]);
    expect(directives['connect-src']).toEqual(expect.arrayContaining(["'self'", 'https:']));
    expect(directives['object-src']).toEqual(["'none'"]);
    expect(directives['frame-ancestors']).toEqual(["'none'"]);
    expect(directives['upgrade-insecure-requests']).toEqual([]);
  });
});
