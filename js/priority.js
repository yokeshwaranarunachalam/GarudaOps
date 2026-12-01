/**
 * @file priority.js
 * @description Pure rule-based damage assessment, road-access scoring, explainable zone
 *              prioritisation and greedy resource-allocation fallback planner.
 * @module priority
 */

import { PRIORITY_WEIGHTS } from './config.js';
import { haversineMeters, nearestFacility } from './geo.js';

const DAMAGE_WEIGHTS = Object.freeze({
  none: 0,
  minor: 0.33,
  major: 0.66,
  destroyed: 1,
});

const ROAD_ZONE_RADIUS_M = 350;
const DEFAULT_MAX_PEOPLE = 5;

/**
 * Computes average structural/flood damage score in [0, 1] for a list of detections.
 * @param {Array<Pick<import('./data.js').Detection, 'damage'>>} detections  Detections to score
 * @returns {number} Mean damage score between 0 and 1
 */
export function damageScore(detections) {
  if (!detections || detections.length === 0) return 0;
  const total = detections.reduce(
    (sum, det) => sum + (DAMAGE_WEIGHTS[det.damage] ?? 0),
    0,
  );
  return total / detections.length;
}

/**
 * Filters roads associated with a zone by explicit zoneId or spatial proximity.
 * @param {import('./data.js').FloodZone} zone  Target flood zone
 * @param {import('./data.js').Road[]} roads    All survey road segments
 * @returns {import('./data.js').Road[]} Roads serving the zone
 */
function roadsForZone(zone, roads) {
  if (!roads || roads.length === 0) return [];
  const hasSpatialMeta = roads.some(
    (r) => r.zoneId != null || Array.isArray(r.coords),
  );
  // Allow minimal { status } road stubs in isolated unit tests
  if (!hasSpatialMeta) return roads;

  return roads.filter((road) => {
    if (road.zoneId != null) return road.zoneId === zone.id;
    if (!Array.isArray(road.coords) || zone.lat == null || zone.lon == null) {
      return false;
    }
    return road.coords.some(
      ([lat, lon]) => haversineMeters(zone, { lat, lon }) <= ROAD_ZONE_RADIUS_M,
    );
  });
}

/**
 * Computes road accessibility score in [0, 1] (1 = all roads open, 0 = all blocked).
 * @param {import('./data.js').FloodZone} zone  Target flood zone
 * @param {import('./data.js').Road[]} roads    Road segments
 * @returns {number} Access score between 0 and 1
 */
export function accessScore(zone, roads) {
  const relevant = roadsForZone(zone, roads);
  if (relevant.length === 0) return 1;
  const openCount = relevant.filter((r) => r.status === 'open').length;
  return openCount / relevant.length;
}

/**
 * Filters detections belonging to a zone when zoneId tags are present.
 * @param {import('./data.js').FloodZone} zone
 * @param {import('./data.js').Detection[]} detections
 * @returns {import('./data.js').Detection[]}
 */
function detectionsForZone(zone, detections) {
  if (!detections || detections.length === 0) return [];
  const hasZoneTags = detections.some((d) => d.zoneId != null);
  if (!hasZoneTags || !zone?.id) return detections;
  return detections.filter((d) => d.zoneId === zone.id);
}

/**
 * Computes weighted priority score for a single zone.
 * @param {import('./data.js').FloodZone} zone        Target flood zone
 * @param {import('./data.js').Detection[]} detections Detections in the zone (or mission)
 * @param {import('./data.js').Road[]} roads           Road segments
 * @param {number} [maxPeople=5]                       Normalisation denominator for people count
 * @returns {number} Priority score in [0, 1]
 */
export function zonePriority(
  zone,
  detections,
  roads,
  maxPeople = DEFAULT_MAX_PEOPLE,
) {
  const zoneDets = detectionsForZone(zone, detections);
  const peopleCount = zoneDets.filter((d) => d.cls === 'person').length;
  const peopleNorm = Math.min(1, peopleCount / Math.max(1, maxPeople));
  const damage = damageScore(zoneDets);
  const access = accessScore(zone, roads);
  const score =
    peopleNorm * PRIORITY_WEIGHTS.people +
    damage * PRIORITY_WEIGHTS.damage +
    (1 - access) * PRIORITY_WEIGHTS.access;
  return Number(score.toFixed(4));
}

/**
 * Builds human-readable justification strings for a zone's priority score.
 * @param {object} metrics  Computed zone metrics
 * @returns {string[]} Non-empty list of explainable reasons
 */
function buildZoneReasons({
  people,
  damagedBuildings,
  damage,
  access,
  blockedCount,
  floodDeltaPct,
  floodedPrePct,
  floodedPostPct,
}) {
  const reasons = [];
  if (people > 0) {
    reasons.push(
      `${people} stranded ${people === 1 ? 'person' : 'people'} detected`,
    );
  }
  if (damage > 0) {
    reasons.push(
      `Damage score ${damage.toFixed(2)} (${damagedBuildings} damaged buildings)`,
    );
  }
  if (access < 1) {
    reasons.push(
      `${blockedCount} access ${blockedCount === 1 ? 'road' : 'roads'} blocked (${Math.round(access * 100)}% open)`,
    );
  } else {
    reasons.push('Access roads open');
  }
  if (floodDeltaPct > 0) {
    reasons.push(
      `Satellite flood extent +${floodDeltaPct}% (${floodedPrePct}% to ${floodedPostPct}%)`,
    );
  }
  return reasons;
}

/**
 * Computes metrics and explainable priority entry for one flood zone.
 * @param {import('./data.js').FloodZone} zone              Target flood zone
 * @param {Array<import('./data.js').Detection>} dets      Detections in this zone
 * @param {import('./data.js').Mission} mission            Mission context
 * @param {number} maxPeople                               Normalisation denominator
 * @returns {object} Scored zone record (before rank assignment)
 */
function scoreZoneEntry(zone, dets, mission, maxPeople) {
  const people = dets.filter((d) => d.cls === 'person').length;
  const damagedBuildings = dets.filter(
    (d) => d.cls === 'building' && d.damage !== 'none',
  ).length;
  const damage = damageScore(dets);
  const access = accessScore(zone, mission.roads);
  const blockedCount = roadsForZone(zone, mission.roads).filter(
    (r) => r.status === 'blocked',
  ).length;
  const floodDeltaPct = zone.floodedPostPct - zone.floodedPrePct;
  const nearest = nearestFacility(zone, mission.facilities);

  return {
    zoneId: zone.id,
    name: zone.name,
    lat: zone.lat,
    lon: zone.lon,
    score: zonePriority(zone, dets, mission.roads, maxPeople),
    people,
    vehicles: dets.filter((d) => d.cls === 'vehicle').length,
    buildings: dets.filter((d) => d.cls === 'building').length,
    floodedAreas: dets.filter((d) => d.cls === 'flooded_area').length,
    damage,
    access,
    floodDeltaPct,
    nearestFacility: nearest.facility?.name ?? 'None',
    distanceM: Math.round(nearest.distanceM),
    reasons: buildZoneReasons({
      people,
      damagedBuildings,
      damage,
      access,
      blockedCount,
      floodDeltaPct,
      floodedPrePct: zone.floodedPrePct,
      floodedPostPct: zone.floodedPostPct,
    }),
  };
}

/**
 * Ranks all mission zones from highest to lowest emergency priority with explainable reasons.
 * @param {import('./data.js').Mission} mission                  Full survey mission
 * @param {Array<import('./data.js').Detection>} [geoDetections] Flattened georeferenced detections
 * @returns {Array<object>} Sorted zone assessment entries
 */
export function rankZones(mission, geoDetections) {
  const allDets =
    geoDetections ?? mission.frames.flatMap((frame) => frame.detections);
  const byZone = new Map(
    mission.zones.map((z) => [z.id, allDets.filter((d) => d.zoneId === z.id)]),
  );
  const maxPeople = Math.max(
    1,
    ...mission.zones.map(
      (z) => byZone.get(z.id).filter((d) => d.cls === 'person').length,
    ),
  );

  const scored = mission.zones.map((zone) =>
    scoreZoneEntry(zone, byZone.get(zone.id), mission, maxPeople),
  );
  scored.sort(
    (a, b) => b.score - a.score || b.people - a.people || b.damage - a.damage,
  );
  return scored.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

/**
 * Allocates available emergency resources for a single ranked zone.
 * @param {object} zone                              Ranked zone entry
 * @param {(type: string, desired: number) => number} take  Bounded resource allocator
 * @returns {Array<{ type: string, count: number }>} Assigned resource allocations
 */
function allocateZoneResources(zone, take) {
  const assigned = [];
  // Blocked corridors require boats before road-based assets
  if (zone.access < 1) {
    const boatNeed = zone.people > 0 ? Math.min(2, Math.ceil(zone.people / 2)) : 1;
    const boats = take('rescue_boat', boatNeed);
    if (boats > 0) assigned.push({ type: 'rescue_boat', count: boats });
  }
  if (zone.people > 0 || zone.damage >= 0.4) {
    const medNeed = zone.rank === 1 && zone.people >= 3 ? 2 : 1;
    const meds = take('medical_team', medNeed);
    if (meds > 0) assigned.push({ type: 'medical_team', count: meds });
  }
  if (zone.access > 0) {
    const truckNeed = zone.rank <= 2 ? 2 : 1;
    const trucks = take('supply_truck', truckNeed);
    if (trucks > 0) assigned.push({ type: 'supply_truck', count: trucks });
  }
  return assigned;
}

/**
 * Formats a concise access-aware route note for a zone's deployment entry.
 * @param {object} zone  Ranked zone entry
 * @returns {string} Route guidance string
 */
function buildRouteNote(zone) {
  if (zone.access === 0) {
    return `All local roads blocked; deploy boat corridor to ${zone.nearestFacility} (${zone.distanceM} m).`;
  }
  if (zone.access < 1) {
    return `Partial road blockage; use open corridor near ${zone.nearestFacility} (${zone.distanceM} m).`;
  }
  return `Roads open; dispatch directly via ${zone.nearestFacility} (${zone.distanceM} m).`;
}

/**
 * Builds a greedy, resource-bounded fallback deployment plan when AI is unavailable.
 * @param {import('./data.js').Mission} mission  Mission containing available resources
 * @param {Array<object>} ranked                 Sorted zone array from rankZones
 * @returns {{ plan: Array<object>, summary: string }}
 */
export function buildFallbackPlan(mission, ranked) {
  const remaining = new Map();
  for (const res of mission.resources) {
    remaining.set(res.type, (remaining.get(res.type) ?? 0) + res.count);
  }

  const take = (type, desired) => {
    const avail = remaining.get(type) ?? 0;
    const count = Math.min(avail, Math.max(0, desired));
    remaining.set(type, avail - count);
    return count;
  };

  let totalUnits = 0;
  const plan = ranked.map((zone) => {
    const resources = allocateZoneResources(zone, take);
    totalUnits += resources.reduce((sum, item) => sum + item.count, 0);
    return {
      zoneId: zone.zoneId,
      rank: zone.rank,
      resources,
      reason: zone.reasons.slice(0, 2).join('; '),
      routeNote: buildRouteNote(zone),
    };
  });

  return {
    plan,
    summary: `Rule-based plan allocated ${totalUnits} units across ${plan.length} zones.`,
  };
}
