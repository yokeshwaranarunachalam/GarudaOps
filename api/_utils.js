/**
 * @file _utils.js
 * @description Shared serverless HTTP helpers for JSON responses, body parsing and
 *              best-effort per-IP in-memory rate limiting. Prefixed with _ so Vercel
 *              does not expose it as a public endpoint.
 * @module api/_utils
 */

const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

// Best-effort in-memory store; resets on cold starts and is per serverless instance.
const ipHits = new Map();

/**
 * Writes a JSON response with Cache-Control: no-store.
 * @param {import('node:http').ServerResponse} res  HTTP response object
 * @param {number} status                           HTTP status code
 * @param {object} payload                          JSON response body
 * @returns {void}
 */
export function sendJson(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

/**
 * Safely parses req.body whether provided as an object, JSON string, or undefined.
 * @param {unknown} rawBody  Incoming request body
 * @returns {{ ok: true, body: unknown } | { ok: false }}
 */
export function parseRequestBody(rawBody) {
  if (typeof rawBody === 'string') {
    try {
      return { ok: true, body: JSON.parse(rawBody) };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, body: rawBody };
}

/**
 * Extracts client IP from x-forwarded-for or socket remoteAddress.
 * @param {import('node:http').IncomingMessage} req  HTTP request
 * @returns {string} Client IP identifier
 */
export function getClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return String(forwarded[0]).split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

/**
 * Checks and records an IP hit in the in-memory sliding window.
 * @param {string} ip    Client IP
 * @param {number} [now] Current epoch ms
 * @returns {boolean} True if within quota, false if rate-limited
 */
export function checkRateLimit(ip, now = Date.now()) {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (ipHits.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX) {
    ipHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  return true;
}
