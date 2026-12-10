/**
 * Docker Compose & Container Hardening Security Tests — SEC-13
 *
 * Verifies that:
 * 1. `docker-compose.yml` binds MySQL strictly to host loopback (`127.0.0.1:3306:3306`),
 *    eliminates weak fallback secrets (`:-eep_secret_change_me`, `:-change_this_jwt_secret_in_production`),
 *    enforces required `.env` variables via `${VAR:?...}`, and sets `no-new-privileges:true`.
 * 2. Root `.env.example` supplies all required keys so CI `docker compose config --quiet` stays green.
 * 3. `server/Dockerfile` uses `npm ci --omit=dev`, drops root privileges via `USER node`, and defines `HEALTHCHECK`.
 * 4. `client/Dockerfile` & `client/nginx.conf` use `npm ci`, listen on unprivileged port `8080`,
 *    and drop root privileges via `USER nginx`.
 * 5. Both `.dockerignore` files prevent leaking `.env` secrets or host `node_modules` into build contexts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, '../../..');

const readRepoFile = (relativePath) =>
  fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

describe('Docker Compose Hardening — docker-compose.yml (SEC-13)', () => {
  const composeContent = readRepoFile('docker-compose.yml');
  const rootEnvExample = readRepoFile('.env.example');

  it('binds MySQL port 3306 strictly to 127.0.0.1 instead of 0.0.0.0', () => {
    expect(composeContent).toMatch(/-\s*"127\.0\.0\.1:3306:3306"/);
    expect(composeContent).not.toMatch(/-\s*"3306:3306"/);
    expect(composeContent).not.toMatch(/-\s*"0\.0\.0\.0:3306:3306"/);
  });

  it('enforces mandatory .env secrets via ${VAR:?...} and removes weak fallback defaults', () => {
    expect(composeContent).toMatch(/\$\{DB_PASSWORD:\?[^}]+\}/);
    expect(composeContent).toMatch(/\$\{DB_ROOT_PASSWORD:\?[^}]+\}/);
    expect(composeContent).toMatch(/\$\{JWT_SECRET:\?[^}]+\}/);

    expect(composeContent).not.toContain(':-eep_secret_change_me');
    expect(composeContent).not.toContain(':-root_secret_change_me');
    expect(composeContent).not.toContain(':-change_this_jwt_secret_in_production');
  });

  it('enables no-new-privileges:true and maps client port 5173 to unprivileged 8080', () => {
    const noNewPrivMatches = composeContent.match(/no-new-privileges:true/g) || [];
    expect(noNewPrivMatches.length).toBeGreaterThanOrEqual(2);
    expect(composeContent).toMatch(/-\s*"5173:8080"/);
  });

  it('keeps required variables populated in root .env.example for CI docker compose config validation', () => {
    expect(rootEnvExample).toMatch(/^DB_PASSWORD=.+$/m);
    expect(rootEnvExample).toMatch(/^DB_ROOT_PASSWORD=.+$/m);
    expect(rootEnvExample).toMatch(/^JWT_SECRET=.+$/m);
  });
});

describe('Backend Container Hardening — server/Dockerfile & .dockerignore (SEC-13)', () => {
  const serverDockerfile = readRepoFile('server/Dockerfile');
  const serverDockerignore = readRepoFile('server/.dockerignore');

  it('uses deterministic npm ci --omit=dev instead of npm install', () => {
    expect(serverDockerfile).toMatch(/\bRUN\s+npm\s+ci\s+--omit=dev\b/);
    expect(serverDockerfile).not.toMatch(/\bnpm\s+install\b/);
  });

  it('switches to non-root USER node before CMD and defines HEALTHCHECK', () => {
    const userIdx = serverDockerfile.search(/^USER\s+node\s*$/m);
    const cmdIdx = serverDockerfile.search(/^CMD\s+/m);

    expect(userIdx).toBeGreaterThan(-1);
    expect(cmdIdx).toBeGreaterThan(userIdx);
    expect(serverDockerfile).toMatch(/^HEALTHCHECK\b/m);
  });

  it('excludes .env secrets and host node_modules via server/.dockerignore', () => {
    expect(serverDockerignore).toMatch(/^node_modules\s*$/m);
    expect(serverDockerignore).toMatch(/^\.env\s*$/m);
    expect(serverDockerignore).toMatch(/^\.env\.\*\s*$/m);
  });
});

describe('Frontend Container Hardening — client/Dockerfile, nginx.conf & .dockerignore (SEC-13)', () => {
  const clientDockerfile = readRepoFile('client/Dockerfile');
  const clientNginxConf = readRepoFile('client/nginx.conf');
  const clientDockerignore = readRepoFile('client/.dockerignore');

  it('uses deterministic npm ci in build stage instead of npm install', () => {
    expect(clientDockerfile).toMatch(/\bRUN\s+npm\s+ci\b/);
    expect(clientDockerfile).not.toMatch(/\bnpm\s+install\b/);
  });

  it('runs Nginx as non-root USER nginx on unprivileged port 8080 with /tmp/nginx.pid', () => {
    const userIdx = clientDockerfile.search(/^USER\s+nginx\s*$/m);
    const cmdIdx = clientDockerfile.search(/^CMD\s+/m);

    expect(userIdx).toBeGreaterThan(-1);
    expect(cmdIdx).toBeGreaterThan(userIdx);
    expect(clientDockerfile).toContain('/tmp/nginx.pid');
    expect(clientDockerfile).toMatch(/^EXPOSE\s+8080\s*$/m);
    expect(clientDockerfile).toMatch(/^HEALTHCHECK\b/m);
    expect(clientNginxConf).toMatch(/\blisten\s+8080\s*;/);
  });

  it('excludes .env secrets, dist, and host node_modules via client/.dockerignore', () => {
    expect(clientDockerignore).toMatch(/^node_modules\s*$/m);
    expect(clientDockerignore).toMatch(/^dist\s*$/m);
    expect(clientDockerignore).toMatch(/^\.env\s*$/m);
  });
});
