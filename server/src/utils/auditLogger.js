import { isIP } from 'net';
import { AuditLog } from '../models/index.js';

/**
 * Normalize and validate an IPv4/IPv6 address string (max 45 chars for VARCHAR(45)).
 * Strips IPv4-mapped IPv6 prefix (`::ffff:`), port suffixes, and IPv6 zone indices,
 * and rejects malformed or spoofed non-IP payloads to prevent log injection & DB overflow.
 *
 * @param {unknown} rawIp
 * @returns {string|null}
 */
export const normalizeIp = (rawIp) => {
  if (typeof rawIp !== 'string') return null;

  let candidate = rawIp.trim();
  if (!candidate) return null;

  // Strip bracketed IPv6 with optional port (e.g. "[2001:db8::1]:8443" -> "2001:db8::1")
  const bracketMatch = candidate.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracketMatch) {
    candidate = bracketMatch[1];
  }

  // Strip port suffix from dotted IPv4 (e.g. "203.0.113.195:54321" -> "203.0.113.195")
  const ipv4PortMatch = candidate.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
  if (ipv4PortMatch) {
    candidate = ipv4PortMatch[1];
  }

  // Strip IPv6 link-local zone identifier if present (e.g. "fe80::1%eth0" -> "fe80::1")
  const zoneIdx = candidate.indexOf('%');
  if (zoneIdx !== -1) {
    candidate = candidate.slice(0, zoneIdx);
  }

  // Convert IPv4-mapped IPv6 addresses to canonical IPv4 (e.g. "::ffff:192.168.1.50" -> "192.168.1.50")
  if (/^::ffff:/i.test(candidate)) {
    const mappedV4 = candidate.slice(7);
    if (isIP(mappedV4) === 4) {
      candidate = mappedV4;
    }
  }

  if (candidate.length > 45 || isIP(candidate) === 0) {
    return null;
  }

  return candidate;
};

/**
 * Extract client IP address safely using Express's trust-proxy-evaluated `req.ip` (SEC-10).
 * Never parses raw `req.headers['x-forwarded-for']` directly to prevent IP spoofing,
 * rate-limit bypass, and audit log tampering.
 *
 * @param {import('express').Request|null} req
 * @returns {string|null}
 */
export const extractClientIp = (req) => {
  if (!req) return null;

  if (typeof req.ip === 'string' && req.ip.length > 0) {
    const resolvedFromExpress = normalizeIp(req.ip);
    if (resolvedFromExpress) {
      return resolvedFromExpress;
    }
  }

  return normalizeIp(req.socket?.remoteAddress) || null;
};

/**
 * Extract User-Agent safely from Express request (truncated to 500 characters)
 * @param {import('express').Request|null} req
 * @returns {string|null}
 */
export const extractUserAgent = (req) => {
  if (!req) return null;
  const ua = req.headers?.['user-agent'];
  return typeof ua === 'string' ? ua.slice(0, 500) : null;
};

/**
 * Extract Request / Correlation ID safely from Express request
 * @param {import('express').Request|null} req
 * @returns {string|null}
 */
export const extractRequestId = (req) => {
  if (!req) return null;
  return req.id || req.requestId || req.headers?.['x-request-id'] || null;
};

/**
 * Writes an immutable audit log entry.
 * Automatically resolves client IP, User-Agent, and Request ID if `req` is supplied.
 *
 * @param {Object} options
 * @param {import('express').Request} [options.req] - Express request object for automatic context
 * @param {number|null} [options.userId] - ID of actor (defaults to req.user.id if omitted)
 * @param {string} options.action - Action identifier (e.g. 'auth.login.success')
 * @param {string} options.entityType - Target entity type (e.g. 'user', 'leave_request')
 * @param {number|null} [options.entityId] - Target entity primary key
 * @param {Object|null} [options.details] - Arbitrary contextual metadata JSON
 * @param {string|null} [options.ipAddress] - Explicit IP override
 * @param {string|null} [options.userAgent] - Explicit User-Agent override
 * @param {string|null} [options.requestId] - Explicit Request ID override
 */
export const writeAuditLog = async ({
  req = null,
  userId = null,
  action,
  entityType,
  entityId = null,
  details = null,
  ipAddress = null,
  userAgent = null,
  requestId = null
}) => {
  try {
    const resolvedUserId = userId || req?.user?.id || null;
    const resolvedIp = ipAddress || extractClientIp(req);
    const resolvedUa = userAgent || extractUserAgent(req);
    const resolvedReqId = requestId || extractRequestId(req);

    await AuditLog.create({
      user_id: resolvedUserId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      details,
      ip_address: resolvedIp,
      user_agent: resolvedUa,
      request_id: resolvedReqId
    });
  } catch (error) {
    console.error('Unable to write audit log:', error.message);
  }
};

export default writeAuditLog;
