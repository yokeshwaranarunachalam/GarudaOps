/**
 * @file validate.test.js
 * @description Unit tests for shared request validators in js/validate.js.
 * @module tests/validate
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  AGENT_NAMES,
  MAX_REQUEST_BYTES,
  MAX_VISION_BYTES,
} from '../js/config.js';
import {
  isValidLatLng,
  validateAgentRequest,
  validateVisionRequest,
} from '../js/validate.js';

describe('validate.js', () => {
  it('accepts valid requests for every configured agent', () => {
    for (const agent of AGENT_NAMES) {
      const payload = { agent, data: { zones: [] } };
      const res = validateAgentRequest(payload);
      assert.deepEqual(res, { ok: true, agent, data: payload.data });
    }
  });

  it('rejects null, undefined, primitives and arrays as request body', () => {
    for (const badBody of [null, undefined, 'interpreter', 42, true, []]) {
      const res = validateAgentRequest(badBody);
      assert.equal(res.ok, false);
      assert.equal(res.error, 'Invalid request');
    }
  });

  it('rejects missing or unknown agent names', () => {
    assert.equal(validateAgentRequest({ data: {} }).ok, false);
    assert.equal(validateAgentRequest({ agent: '', data: {} }).ok, false);
    assert.equal(validateAgentRequest({ agent: 'admin', data: {} }).ok, false);
    assert.equal(validateAgentRequest({ agent: 123, data: {} }).ok, false);
  });

  it('rejects non-plain-object data values', () => {
    for (const badData of [null, undefined, [], 'text', 100, false]) {
      const res = validateAgentRequest({ agent: 'interpreter', data: badData });
      assert.equal(res.ok, false);
      assert.equal(res.error, 'Invalid request');
    }
  });

  it('rejects payloads whose serialised UTF-8 byte size exceeds MAX_REQUEST_BYTES', () => {
    const oversized = {
      agent: 'planner',
      data: { blob: 'a'.repeat(MAX_REQUEST_BYTES + 1) },
    };
    const res = validateAgentRequest(oversized);
    assert.deepEqual(res, { ok: false, error: 'Request too large' });
  });

  describe('isValidLatLng', () => {
    it('accepts valid WGS84 coordinates and rejects out-of-range or malformed values', () => {
      assert.equal(isValidLatLng({ lat: 13.08, lon: 80.27 }), true);
      assert.equal(isValidLatLng({ lat: -90, lng: 180 }), true);
      assert.equal(isValidLatLng({ lat: 91, lon: 80 }), false);
      assert.equal(isValidLatLng({ lat: 13, lon: -181 }), false);
      assert.equal(isValidLatLng({ lat: '13', lon: 80 }), false);
      assert.equal(isValidLatLng(null), false);
    });
  });

  describe('validateVisionRequest', () => {
    it('accepts valid JPEG/PNG base64 and rejects unsupported MIME or > 4 MB payload', () => {
      const okJpeg = validateVisionRequest({
        mimeType: 'image/jpeg',
        imageBase64: Buffer.from('hello-jpeg').toString('base64'),
      });
      assert.equal(okJpeg.ok, true);

      assert.equal(
        validateVisionRequest({ mimeType: 'image/webp', imageBase64: 'AAAA' }).ok,
        false,
      );
      assert.equal(
        validateVisionRequest({ mimeType: 'image/png', imageBase64: 'not-valid!' }).ok,
        false,
      );

      // > 4 MB decoded payload
      const tooBigChars = Math.ceil(((MAX_VISION_BYTES + 128) * 4) / 3 / 4) * 4;
      const tooBig = validateVisionRequest({
        mimeType: 'image/png',
        imageBase64: 'A'.repeat(tooBigChars),
      });
      assert.deepEqual(tooBig, { ok: false, error: 'Request too large' });
    });
  });
});
