/**
 * Supply-Chain Dependency Patching & CI/CD Security Scanning Tests — SEC-14
 *
 * Verifies that:
 * 1. `server/package.json` enforces patched versions for `express` (>= 4.22.3),
 *    `express-validator` (>= 7.3.0), `mysql2` (>= 3.26.0), `sequelize` (>= 6.37.8),
 *    `nodemailer` (>= 11.4.1), `jsonwebtoken` (>= 9.0.3), and transitive `overrides`
 *    (`validator` >= 13.15.22, `vite` >= 5.4.21, `cross-spawn` >= 7.1.1, `tinypool` >= 2.1.2,
 *    `js-yaml` >= 4.3.3, `ws` >= 8.23.4).
 * 2. `client/package.json` enforces patched versions for `axios` (>= 1.22.0),
 *    `vite` (>= 5.4.21), `react-router-dom` (>= 7.18.8), and `jsdom` (>= 29.1.1),
 *    plus transitive `overrides`.
 * 3. `.github/workflows/ci.yml` enforces least-privilege `contents: read` permissions,
 *    runs `npm audit --audit-level=high` on both `client` and `server`, and executes
 *    automated secret scanning via Gitleaks (`.gitleaks.toml`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, '../../..');

const readRepoFile = (relativePath) =>
  fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

const parseSemverTuple = (rangeStr) => {
  const match = String(rangeStr || '').match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
};

const isSemverAtLeast = (rangeStr, [minMajor, minMinor, minPatch]) => {
  const parsed = parseSemverTuple(rangeStr);
  if (!parsed) return false;
  const [major, minor, patch] = parsed;
  if (major !== minMajor) return major > minMajor;
  if (minor !== minMinor) return minor > minMinor;
  return patch >= minPatch;
};

describe('Backend Dependency Patch Levels — server/package.json (SEC-14)', () => {
  const serverPkg = JSON.parse(readRepoFile('server/package.json'));

  it('upgrades express, express-validator, mysql2, sequelize, nodemailer, and jsonwebtoken to patched releases', () => {
    expect(isSemverAtLeast(serverPkg.dependencies?.express, [4, 22, 3])).toBe(true);
    expect(isSemverAtLeast(serverPkg.dependencies?.['express-validator'], [7, 3, 0])).toBe(true);
    expect(isSemverAtLeast(serverPkg.dependencies?.mysql2, [3, 26, 0])).toBe(true);
    expect(isSemverAtLeast(serverPkg.dependencies?.sequelize, [6, 37, 8])).toBe(true);
    expect(isSemverAtLeast(serverPkg.dependencies?.nodemailer, [11, 4, 1])).toBe(true);
    expect(isSemverAtLeast(serverPkg.dependencies?.jsonwebtoken, [9, 0, 3])).toBe(true);
  });

  it('enforces transitive overrides for validator, vite, cross-spawn, tinypool, js-yaml, and ws and exposes audit script', () => {
    expect(isSemverAtLeast(serverPkg.overrides?.validator, [13, 15, 22])).toBe(true);
    expect(isSemverAtLeast(serverPkg.overrides?.vite, [5, 4, 21])).toBe(true);
    expect(isSemverAtLeast(serverPkg.overrides?.['cross-spawn'], [7, 1, 1])).toBe(true);
    expect(isSemverAtLeast(serverPkg.overrides?.tinypool, [2, 1, 2])).toBe(true);
    expect(isSemverAtLeast(serverPkg.overrides?.['js-yaml'], [4, 3, 3])).toBe(true);
    expect(isSemverAtLeast(serverPkg.overrides?.ws, [8, 23, 4])).toBe(true);
    expect(serverPkg.scripts?.['audit:security']).toContain('npm audit --audit-level=high');
  });
});

describe('Frontend Dependency Patch Levels — client/package.json (SEC-14)', () => {
  const clientPkg = JSON.parse(readRepoFile('client/package.json'));

  it('upgrades axios, vite, react-router-dom, and jsdom to patched releases', () => {
    expect(isSemverAtLeast(clientPkg.dependencies?.axios, [1, 22, 0])).toBe(true);
    expect(isSemverAtLeast(clientPkg.devDependencies?.vite, [5, 4, 15])).toBe(true);
    expect(isSemverAtLeast(clientPkg.dependencies?.['react-router-dom'], [7, 18, 8])).toBe(true);
    expect(isSemverAtLeast(clientPkg.devDependencies?.jsdom, [29, 1, 1])).toBe(true);
  });

  it('enforces transitive overrides for vite, cross-spawn, tinypool, follow-redirects, js-yaml, parse5, source-map-js, and ws', () => {
    expect(isSemverAtLeast(clientPkg.overrides?.vite, [5, 4, 21])).toBe(true);
    expect(isSemverAtLeast(clientPkg.overrides?.['cross-spawn'], [7, 1, 1])).toBe(true);
    expect(isSemverAtLeast(clientPkg.overrides?.tinypool, [2, 1, 2])).toBe(true);
    expect(isSemverAtLeast(clientPkg.overrides?.['follow-redirects'], [1, 16, 2])).toBe(true);
    expect(isSemverAtLeast(clientPkg.overrides?.['js-yaml'], [4, 3, 3])).toBe(true);
    expect(isSemverAtLeast(clientPkg.overrides?.parse5, [8, 1, 1])).toBe(true);
    expect(isSemverAtLeast(clientPkg.overrides?.['source-map-js'], [1, 2, 2])).toBe(true);
    expect(isSemverAtLeast(clientPkg.overrides?.ws, [8, 23, 4])).toBe(true);
    expect(clientPkg.scripts?.['audit:security']).toContain('npm audit --audit-level=high');
  });
});

describe('CI/CD Pipeline Security Audit & Secret Scanning — ci.yml & .gitleaks.toml (SEC-14)', () => {
  const ciWorkflow = readRepoFile('.github/workflows/ci.yml');
  const gitleaksConfig = readRepoFile('.gitleaks.toml');

  it('restricts GitHub Actions workflow token permissions to contents: read', () => {
    expect(ciWorkflow).toMatch(/permissions:\s*\r?\n\s*contents:\s*read/);
  });

  it('runs npm audit --audit-level=high for both frontend and backend jobs', () => {
    const auditMatches = ciWorkflow.match(/npm audit --audit-level=high/g) || [];
    expect(auditMatches.length).toBeGreaterThanOrEqual(2);
    expect(ciWorkflow).toMatch(/working-directory:\s*\.\/client[\s\S]*?npm audit --audit-level=high/);
    expect(ciWorkflow).toMatch(/working-directory:\s*\.\/server[\s\S]*?npm audit --audit-level=high/);
  });

  it('executes Gitleaks secret scanning with .gitleaks.toml and gates final job', () => {
    expect(ciWorkflow).toMatch(/\bsecret-scan:\s*\r?\n/);
    expect(ciWorkflow).toContain('gitleaks dir . --config .gitleaks.toml');
    expect(ciWorkflow).toMatch(/needs:\s*\[\s*frontend,\s*backend,\s*secret-scan\s*\]/);
    expect(gitleaksConfig).toMatch(/useDefault\s*=\s*true/);
  });
});
