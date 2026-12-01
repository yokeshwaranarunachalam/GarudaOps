/**
 * @file navic-route.test.js
 * @description Unit tests for Indian NavIC (IRNSS) telemetry preservation in georeferencing
 *              and open-source in-browser Haversine / corridor routing.
 * @module tests/navic-route
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { FALLBACK_SPEED_KMH } from '../js/config.js';
import { MISSION } from '../js/data.js';
import {
  computeLocalRoute,
  georeferenceFrame,
  haversineMeters,
} from '../js/geo.js';

describe('NavIC positioning & open-source local routing', () => {
  describe('NavIC telemetry preservation', () => {
    it('includes NavIC (IRNSS) metadata on every MISSION frame and georeferenced detection', () => {
      for (const frame of MISSION.frames) {
        assert.equal(frame.navic.constellation, 'NavIC (IRNSS)');
        assert.equal(frame.navic.bands, 'L5 + S-band');
        assert.ok(frame.navic.satellitesTracked >= 4);
        assert.ok(frame.navic.hdop > 0);

        const geoDets = georeferenceFrame(frame);
        for (const det of geoDets) {
          assert.deepEqual(det.navic, frame.navic);
        }
      }
    });
  });

  describe('computeLocalRoute', () => {
    it('computes Haversine distance, 20 km/h ETA and polyline locally without external APIs', () => {
      const origin = { lat: MISSION.facilities[0].lat, lon: MISSION.facilities[0].lon };
      const dest = { lat: MISSION.zones[0].lat, lon: MISSION.zones[0].lon };
      const route = computeLocalRoute(origin, dest, MISSION.roads);

      const expectedDist = Math.round(haversineMeters(origin, dest));
      const expectedEta = Math.round(expectedDist / ((FALLBACK_SPEED_KMH * 1000) / 3600));

      assert.equal(route.distanceM, expectedDist);
      assert.equal(route.durationS, expectedEta);
      assert.equal(route.isEstimate, true);
      assert.equal(route.corridorBlocked, true);
      assert.deepEqual(route.polyline, [origin, dest]);
    });

    it('reports corridorBlocked === false when nearby roads are open', () => {
      const origin = { lat: 13.0882, lon: 80.2615 };
      const dest = { lat: MISSION.zones[3].lat, lon: MISSION.zones[3].lon }; // Z4 open corridor
      const route = computeLocalRoute(origin, dest, MISSION.roads);

      assert.equal(route.corridorBlocked, false);
      assert.ok(route.distanceM > 0);
    });
  });
});
