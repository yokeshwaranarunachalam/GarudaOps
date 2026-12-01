/**
 * @file priority.test.js
 * @description Unit tests for rule-based damage, access, prioritisation and fallback planning.
 * @module tests/priority
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { PRIORITY_WEIGHTS } from '../js/config.js';
import { MISSION } from '../js/data.js';
import { georeferenceFrame } from '../js/geo.js';
import {
  accessScore,
  buildFallbackPlan,
  damageScore,
  rankZones,
  zonePriority,
} from '../js/priority.js';

describe('priority.js', () => {
  describe('damageScore', () => {
    it('returns 0 for an empty array and for all-none detections', () => {
      assert.equal(damageScore([]), 0);
      assert.equal(damageScore([{ damage: 'none' }, { damage: 'none' }]), 0);
    });

    it('returns 1 for all-destroyed detections and keeps mixed scores in [0, 1]', () => {
      assert.equal(damageScore([{ damage: 'destroyed' }, { damage: 'destroyed' }]), 1);
      const mixed = damageScore([
        { damage: 'none' },
        { damage: 'minor' },
        { damage: 'major' },
        { damage: 'destroyed' },
      ]);
      assert.ok(mixed > 0 && mixed < 1);
      assert.ok(Math.abs(mixed - (0 + 0.33 + 0.66 + 1) / 4) < 1e-9);
    });
  });

  describe('accessScore', () => {
    const zone = { id: 'Z-TEST', lat: 13.08, lon: 80.27 };

    it('returns 1 when all roads are open and 0 when all roads are blocked', () => {
      assert.equal(accessScore(zone, [{ status: 'open' }, { status: 'open' }]), 1);
      assert.equal(accessScore(zone, [{ status: 'blocked' }, { status: 'blocked' }]), 0);
    });

    it('lowers the score when blocked roads are present', () => {
      const openScore = accessScore(zone, [{ status: 'open' }, { status: 'open' }]);
      const mixedScore = accessScore(zone, [
        { status: 'open' },
        { status: 'blocked' },
        { status: 'blocked' },
      ]);
      assert.ok(mixedScore > 0 && mixedScore < openScore);
    });
  });

  describe('zonePriority', () => {
    const zone = { id: 'Z-TEST', lat: 13.08, lon: 80.27 };
    const openRoads = [{ status: 'open' }];
    const blockedRoads = [{ status: 'blocked' }];

    it('scores zones with more people higher when damage and access are equal', () => {
      const lowPeople = [
        { cls: 'person', damage: 'none' },
        { cls: 'building', damage: 'major' },
      ];
      const highPeople = [
        { cls: 'person', damage: 'none' },
        { cls: 'person', damage: 'none' },
        { cls: 'person', damage: 'none' },
        { cls: 'building', damage: 'major' },
      ];
      const sLow = zonePriority(zone, lowPeople, openRoads, 5);
      const sHigh = zonePriority(zone, highPeople, openRoads, 5);
      assert.ok(sHigh > sLow);
    });

    it('weights damage and blocked access per PRIORITY_WEIGHTS', () => {
      const detLowDmg = [{ cls: 'building', damage: 'none' }];
      const detHighDmg = [{ cls: 'building', damage: 'destroyed' }];

      const base = zonePriority(zone, detLowDmg, openRoads, 5);
      const withDamage = zonePriority(zone, detHighDmg, openRoads, 5);
      const withBlocked = zonePriority(zone, detLowDmg, blockedRoads, 5);

      assert.ok(Math.abs((withDamage - base) - PRIORITY_WEIGHTS.damage) < 1e-4);
      assert.ok(Math.abs((withBlocked - base) - PRIORITY_WEIGHTS.access) < 1e-4);
    });
  });

  describe('rankZones', () => {
    it('sorts zones descending by score and includes >= 1 explainable reason per zone', () => {
      const geoDets = MISSION.frames.flatMap(georeferenceFrame);
      const ranked = rankZones(MISSION, geoDets);

      assert.equal(ranked.length, MISSION.zones.length);
      for (let i = 0; i < ranked.length; i += 1) {
        const entry = ranked[i];
        assert.equal(entry.rank, i + 1);
        assert.ok(Array.isArray(entry.reasons) && entry.reasons.length >= 1);
        for (const reason of entry.reasons) {
          assert.equal(typeof reason, 'string');
          assert.ok(reason.length > 0);
        }
        if (i > 0) {
          assert.ok(ranked[i - 1].score >= entry.score);
        }
      }
    });
  });

  describe('buildFallbackPlan', () => {
    it('never assigns more resources than available and includes required plan fields', () => {
      const geoDets = MISSION.frames.flatMap(georeferenceFrame);
      const ranked = rankZones(MISSION, geoDets);
      const result = buildFallbackPlan(MISSION, ranked);

      assert.equal(result.plan.length, ranked.length);
      const assignedTotals = new Map();

      for (const entry of result.plan) {
        assert.equal(typeof entry.zoneId, 'string');
        assert.equal(typeof entry.rank, 'number');
        assert.ok(Array.isArray(entry.resources));
        assert.equal(typeof entry.reason, 'string');
        assert.equal(typeof entry.routeNote, 'string');

        for (const item of entry.resources) {
          assignedTotals.set(
            item.type,
            (assignedTotals.get(item.type) ?? 0) + item.count,
          );
        }
      }

      for (const res of MISSION.resources) {
        const used = assignedTotals.get(res.type) ?? 0;
        assert.ok(used <= res.count, `assigned ${used} ${res.type}, max is ${res.count}`);
      }
    });

    it('prioritises rescue_boat for zones with blocked road access even under scarcity', () => {
      const scarceMission = {
        ...MISSION,
        resources: [
          { id: 'R-B', type: 'rescue_boat', count: 1, baseLat: 13.08, baseLon: 80.27 },
          { id: 'R-M', type: 'medical_team', count: 1, baseLat: 13.08, baseLon: 80.27 },
          { id: 'R-T', type: 'supply_truck', count: 1, baseLat: 13.08, baseLon: 80.27 },
        ],
      };
      const geoDets = scarceMission.frames.flatMap(georeferenceFrame);
      const ranked = rankZones(scarceMission, geoDets);
      const { plan } = buildFallbackPlan(scarceMission, ranked);

      const topEntry = plan[0];
      assert.equal(ranked[0].access, 0);
      assert.ok(topEntry.resources.some((r) => r.type === 'rescue_boat' && r.count === 1));
      assert.ok(!topEntry.resources.some((r) => r.type === 'supply_truck'));
    });
  });
});
