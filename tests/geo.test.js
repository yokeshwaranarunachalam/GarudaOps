/**
 * @file geo.test.js
 * @description Unit tests for pure geospatial helpers in js/geo.js against MISSION data.
 * @module tests/geo
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ACCURACY_TARGET_M, EARTH_RADIUS_M } from '../js/config.js';
import { MISSION } from '../js/data.js';
import {
  bboxCenter,
  georeferenceFrame,
  haversineMeters,
  meanPositionalError,
  nearestFacility,
  pixelToGround,
} from '../js/geo.js';

describe('geo.js', () => {
  const sampleFrame = {
    id: 'TEST-F1',
    timestamp: '2026-12-01T08:00:00Z',
    lat: 13.08,
    lon: 80.27,
    altitudeM: 100,
    headingDeg: 0,
    focalPx: 800,
    width: 960,
    height: 540,
    detections: [
      { id: 'T-D1', cls: 'person', bbox: [460, 250, 40, 40], damage: 'none', zoneId: 'Z1' },
      { id: 'T-D2', cls: 'vehicle', bbox: [200, 120, 80, 50], damage: 'major', zoneId: 'Z1' },
    ],
  };

  describe('pixelToGround', () => {
    it('returns the exact drone position for the centre pixel', () => {
      const pos = pixelToGround(sampleFrame, sampleFrame.width / 2, sampleFrame.height / 2);
      assert.ok(Math.abs(pos.lat - sampleFrame.lat) < 1e-9);
      assert.ok(Math.abs(pos.lon - sampleFrame.lon) < 1e-9);
    });

    it('shifts latitude north and keeps longitude unchanged at heading 0 deg when v < H/2', () => {
      const pos = pixelToGround(sampleFrame, sampleFrame.width / 2, sampleFrame.height / 2 - 80);
      assert.ok(pos.lat > sampleFrame.lat, 'expected latitude to shift north');
      assert.ok(Math.abs(pos.lon - sampleFrame.lon) < 1e-9, 'expected longitude unchanged');
    });

    it('rotates forward offset east at heading 90 deg when v < H/2', () => {
      const eastFrame = { ...sampleFrame, headingDeg: 90 };
      const pos = pixelToGround(eastFrame, eastFrame.width / 2, eastFrame.height / 2 - 80);
      assert.ok(pos.lon > eastFrame.lon, 'expected longitude to shift east');
      assert.ok(Math.abs(pos.lat - eastFrame.lat) < 1e-9, 'expected latitude ~constant');
    });
  });

  describe('bboxCenter', () => {
    it('returns exact { u, v } midpoint for [x, y, w, h]', () => {
      assert.deepEqual(bboxCenter([100, 200, 50, 30]), { u: 125, v: 215 });
      assert.deepEqual(bboxCenter([0, 0, 11, 21]), { u: 5.5, v: 10.5 });
    });
  });

  describe('georeferenceFrame', () => {
    it('preserves all detection fields and attaches valid numeric lat/lon', () => {
      const result = georeferenceFrame(sampleFrame);
      assert.equal(result.length, sampleFrame.detections.length);
      for (let i = 0; i < result.length; i += 1) {
        const src = sampleFrame.detections[i];
        const out = result[i];
        assert.equal(out.id, src.id);
        assert.equal(out.cls, src.cls);
        assert.deepEqual(out.bbox, src.bbox);
        assert.equal(out.damage, src.damage);
        assert.equal(out.zoneId, src.zoneId);
        assert.equal(out.frameId, sampleFrame.id);
        assert.equal(out.timestamp, sampleFrame.timestamp);
        assert.equal(typeof out.lat, 'number');
        assert.equal(typeof out.lon, 'number');
        assert.ok(Number.isFinite(out.lat) && Number.isFinite(out.lon));
      }
    });
  });

  describe('haversineMeters', () => {
    it('returns 0 for identical coordinates', () => {
      const pt = { lat: 13.0827, lon: 80.2707 };
      assert.equal(haversineMeters(pt, pt), 0);
    });

    it('matches expected spherical distance for 1 degree of latitude within +-1 m', () => {
      const expectedM = (2 * Math.PI * EARTH_RADIUS_M) / 360; // ~111,194.9 m
      const dist = haversineMeters({ lat: 0, lon: 80 }, { lat: 1, lon: 80 });
      assert.ok(Math.abs(dist - expectedM) <= 1, `got ${dist}, expected ~${expectedM}`);
    });
  });

  describe('meanPositionalError', () => {
    it('passes the <= 10 m target across MISSION frames and groundTruth', () => {
      const estimates = MISSION.frames.flatMap(georeferenceFrame);
      const report = meanPositionalError(estimates, MISSION.groundTruth);
      assert.equal(report.perPoint.length, MISSION.groundTruth.length);
      assert.ok(report.meanM <= ACCURACY_TARGET_M, `mean ${report.meanM} m exceeded target`);
      assert.equal(report.pass, true);
    });

    it('returns pass === false when estimates are offset by > 10 m', () => {
      const estimates = MISSION.frames.flatMap(georeferenceFrame).map((det) => ({
        ...det,
        lat: det.lat + 0.0005, // ~55.6 m north
      }));
      const report = meanPositionalError(estimates, MISSION.groundTruth);
      assert.ok(report.meanM > ACCURACY_TARGET_M);
      assert.equal(report.pass, false);
    });
  });

  describe('nearestFacility', () => {
    const origin = { lat: 13.0745, lon: 80.2710 }; // Z1 Chintadripet

    it('picks the closest facility overall regardless of type', () => {
      const { facility, distanceM } = nearestFacility(origin, MISSION.facilities);
      assert.ok(facility !== null);
      assert.equal(facility.id, 'FAC-4'); // May Day Park Community Shelter
      assert.ok(distanceM > 0 && distanceM < 1000);
    });

    it('respects optional type filter (hospital vs shelter)', () => {
      const hosp = nearestFacility(origin, MISSION.facilities, 'hospital');
      const shelter = nearestFacility(origin, MISSION.facilities, 'shelter');
      assert.equal(hosp.facility?.type, 'hospital');
      assert.equal(shelter.facility?.type, 'shelter');
      assert.notEqual(hosp.facility?.id, shelter.facility?.id);
    });
  });
});
