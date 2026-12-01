/**
 * @file validate.js
 * @description Shared pure request validators used by both the frontend and
 *              the serverless Gemini proxy (5-agent chain + Vision detection).
 * @module validate
 */

import {
  AGENT_NAMES,
  MAX_REQUEST_BYTES,
  MAX_VISION_BYTES,
} from './config.js';

const encoder = new TextEncoder();
const ALLOWED_VISION_MIMES = Object.freeze(['image/jpeg', 'image/png']);
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Checks whether a value is a non-null plain object (not an array or class instance).
 * @param {unknown} value
 * @returns {boolean}
 */
function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Checks whether a value is a valid WGS84 { lat, lon } coordinate object.
 * @param {unknown} p  Candidate coordinate object
 * @returns {boolean} True when latitude is in [-90, 90] and longitude is in [-180, 180]
 */
export function isValidLatLng(p) {
  if (!isPlainObject(p)) return false;
  const lon = p.lon ?? p.lng;
  return (
    typeof p.lat === 'number' &&
    Number.isFinite(p.lat) &&
    p.lat >= -90 &&
    p.lat <= 90 &&
    typeof lon === 'number' &&
    Number.isFinite(lon) &&
    lon >= -180 &&
    lon <= 180
  );
}

/**
 * Validates an agent request body against allowed agent names, object structure and payload size.
 * @param {unknown} body  Parsed JSON request payload
 * @returns {{ ok: true, agent: string, data: object } | { ok: false, error: string }}
 */
export function validateAgentRequest(body) {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request' };
  }
  if (typeof body.agent !== 'string' || !AGENT_NAMES.includes(body.agent)) {
    return { ok: false, error: 'Invalid request' };
  }
  if (!isPlainObject(body.data)) {
    return { ok: false, error: 'Invalid request' };
  }

  let serialized;
  try {
    serialized = JSON.stringify(body);
  } catch {
    return { ok: false, error: 'Invalid request' };
  }

  if (encoder.encode(serialized).length > MAX_REQUEST_BYTES) {
    return { ok: false, error: 'Request too large' };
  }

  return { ok: true, agent: body.agent, data: body.data };
}

/**
 * Validates an aerial image vision detection payload (JPEG/PNG base64 <= 4 MB decoded).
 * @param {unknown} body  Parsed vision data object
 * @returns {{ ok: true, mimeType: string, imageBase64: string } | { ok: false, error: string }}
 */
export function validateVisionRequest(body) {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request' };
  }
  if (typeof body.mimeType !== 'string' || !ALLOWED_VISION_MIMES.includes(body.mimeType)) {
    return { ok: false, error: 'Invalid request' };
  }
  const raw = body.imageBase64 ?? body.data;
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Invalid request' };
  }
  const cleaned = raw.replace(/^data:image\/(?:jpeg|png);base64,/i, '').replace(/\s+/g, '');
  if (!cleaned || cleaned.length % 4 !== 0 || !BASE64_RE.test(cleaned)) {
    return { ok: false, error: 'Invalid request' };
  }

  const padding = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  const decodedBytes = (cleaned.length * 3) / 4 - padding;
  if (decodedBytes > MAX_VISION_BYTES) {
    return { ok: false, error: 'Request too large' };
  }

  return { ok: true, mimeType: body.mimeType, imageBase64: cleaned };
}
