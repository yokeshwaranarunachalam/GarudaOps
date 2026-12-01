/**
 * @file agents.js
 * @description Sequential 5-agent orchestrator with compact context building,
 *              request validation, AbortController timeouts, deterministic rules fallback
 *              and in-memory result caching.
 * @module agents
 */

import { AGENT_NAMES, AGENT_TIMEOUT_MS } from './config.js';
import { nearestFacility } from './geo.js';
import {
  accessScore,
  buildFallbackPlan,
  damageScore,
  rankZones,
} from './priority.js';
import { validateAgentRequest } from './validate.js';

let lastResult = null;

/**
 * Summarises a mission and its georeferenced detections into a compact context
 * suitable for LLM prompts (omitting raw frames and pixel bounding boxes).
 * @param {import('./data.js').Mission} mission                  Survey mission
 * @param {Array<import('./data.js').Detection>} [geoDetections] Georeferenced detections
 * @returns {object} Compact mission summary
 */
export function buildCompactContext(mission, geoDetections) {
  const allDets =
    geoDetections ?? mission.frames.flatMap((frame) => frame.detections);

  const zones = mission.zones.map((zone) => {
    const dets = allDets.filter((d) => d.zoneId === zone.id);
    return {
      id: zone.id,
      name: zone.name,
      lat: zone.lat,
      lon: zone.lon,
      floodedPrePct: zone.floodedPrePct,
      floodedPostPct: zone.floodedPostPct,
      counts: {
        person: dets.filter((d) => d.cls === 'person').length,
        vehicle: dets.filter((d) => d.cls === 'vehicle').length,
        building: dets.filter((d) => d.cls === 'building').length,
        flooded_area: dets.filter((d) => d.cls === 'flooded_area').length,
      },
      damageScore: Number(damageScore(dets).toFixed(3)),
      accessScore: Number(accessScore(zone, mission.roads).toFixed(3)),
      detSummary: dets.map((d) => ({
        cls: d.cls,
        damage: d.damage,
        zoneId: d.zoneId,
      })),
    };
  });

  return {
    missionId: mission.id,
    missionName: mission.name,
    zones,
    facilities: mission.facilities.map((f) => ({
      id: f.id,
      type: f.type,
      name: f.name,
      lat: f.lat,
      lon: f.lon,
      capacity: f.capacity,
    })),
    roads: mission.roads.map((r) => ({
      id: r.id,
      name: r.name,
      coords: r.coords,
      status: r.status,
    })),
    resources: mission.resources.map((r) => ({
      id: r.id,
      type: r.type,
      count: r.count,
    })),
  };
}

/**
 * Reconstructs detection stubs from a compact context for deterministic rules scoring.
 * @param {object} context  Compact mission context
 * @returns {Array<{ cls: string, damage: string, zoneId: string }>}
 */
function extractDetections(context) {
  const zones = Array.isArray(context?.zones) ? context.zones : [];
  const dets = [];
  for (const zone of zones) {
    if (Array.isArray(zone.detSummary)) {
      dets.push(...zone.detSummary);
      continue;
    }
    const counts = zone.counts ?? {};
    for (const cls of ['person', 'vehicle', 'building', 'flooded_area']) {
      const n = counts[cls] ?? 0;
      for (let i = 0; i < n; i += 1) {
        dets.push({ cls, damage: 'minor', zoneId: zone.id });
      }
    }
  }
  return dets;
}

/**
 * Maps numeric damage score and flood extent to a categorical severity level.
 * @param {number} damage         Damage score in [0, 1]
 * @param {number} floodDeltaPct  Post minus pre flood percentage
 * @returns {'low'|'medium'|'severe'} Severity classification
 */
function classifyDamageLevel(damage, floodDeltaPct) {
  if (damage >= 0.45 || floodDeltaPct >= 50) return 'severe';
  if (damage >= 0.2 || floodDeltaPct >= 25) return 'medium';
  return 'low';
}

/**
 * Generates deterministic rule-based outputs matching all 5 agent JSON schemas.
 * @param {object} context  Compact mission context
 * @returns {Record<string, object>} Complete fallback outputs keyed by agent name
 */
function buildRuleOutputs(context) {
  const missionLike = {
    id: context?.missionId ?? 'MISSION',
    name: context?.missionName ?? 'Disaster Survey',
    zones: Array.isArray(context?.zones) ? context.zones : [],
    facilities: Array.isArray(context?.facilities) ? context.facilities : [],
    roads: Array.isArray(context?.roads) ? context.roads : [],
    resources: Array.isArray(context?.resources) ? context.resources : [],
    frames: [],
  };
  const detections = extractDetections(context);
  const ranked = rankZones(missionLike, detections);
  const byZone = new Map(ranked.map((z) => [z.zoneId, z]));

  const interpreter = {
    summary: `Assessed ${ranked.length} zones (${detections.length} detections) using deterministic rules.`,
    zones: missionLike.zones.map((z) => {
      const r = byZone.get(z.id);
      return {
        zoneId: z.id,
        people: r?.people ?? 0,
        vehicles: r?.vehicles ?? 0,
        buildings: r?.buildings ?? 0,
        flooded: r?.floodedAreas ?? 0,
        notes: `${r?.people ?? 0} people, ${r?.floodedAreas ?? 0} flooded sectors`,
      };
    }),
  };

  const damage = {
    zones: missionLike.zones.map((z) => {
      const r = byZone.get(z.id);
      const delta = (z.floodedPostPct ?? 0) - (z.floodedPrePct ?? 0);
      return {
        zoneId: z.id,
        level: classifyDamageLevel(r?.damage ?? 0, delta),
        evidence: r?.reasons ?? ['Rule-based damage estimate'],
      };
    }),
  };

  const spatial = {
    zones: missionLike.zones.map((z) => {
      const r = byZone.get(z.id);
      const nearest = nearestFacility(z, missionLike.facilities);
      return {
        zoneId: z.id,
        accessible: (r?.access ?? 1) > 0,
        nearestFacility: nearest.facility?.name ?? 'None',
        distanceM: Number.isFinite(nearest.distanceM) ? Math.round(nearest.distanceM) : 0,
        routeNote: (r?.access ?? 1) < 1 ? 'Blocked roads present; boat access advised' : 'Roads open',
      };
    }),
  };

  const prioritiser = {
    ranking: ranked.map((r) => ({
      zoneId: r.zoneId,
      rank: r.rank,
      score: r.score,
      reasons: r.reasons,
    })),
  };

  const planner = buildFallbackPlan(missionLike, ranked);

  return { interpreter, damage, spatial, prioritiser, planner };
}

/**
 * Calls a single agent endpoint with validation and an AbortController timeout.
 * @param {string} agent               Agent name
 * @param {object} context             Compact mission context
 * @param {Record<string, object>} previousOutputs  Outputs from prior agents
 * @param {typeof fetch} fetchFn       Fetch implementation
 * @returns {Promise<object>} Parsed agent result object
 */
async function invokeAgent(agent, context, previousOutputs, fetchFn) {
  const payload = {
    agent,
    data: {
      context,
      previousOutputs: { ...previousOutputs },
    },
  };
  const check = validateAgentRequest(payload);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS);

  try {
    const response = await fetchFn('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response || !response.ok) {
      throw new Error('Agent request failed');
    }
    const json = await response.json();
    if (!json || typeof json.result !== 'object' || json.result === null) {
      throw new Error('Invalid agent response');
    }
    return json.result;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Runs the 5-agent chain sequentially. Each agent receives the mission context plus all
 * previous outputs. Falls back to rule-based results (priority.js) if any call fails.
 * @param {object} context  Compact mission summary (no raw frames)
 * @param {(step: string, status: 'running'|'done'|'fallback') => void} [onStep]  UI progress callback
 * @param {typeof fetch} [fetchFn=fetch]  Injectable for tests
 * @returns {Promise<{ mode: 'ai'|'rules', outputs: Record<string, object> }>}
 */
export async function runAgentChain(context, onStep, fetchFn = fetch) {
  const outputs = {};

  for (let i = 0; i < AGENT_NAMES.length; i += 1) {
    const agent = AGENT_NAMES[i];
    onStep?.(agent, 'running');
    try {
      outputs[agent] = await invokeAgent(agent, context, outputs, fetchFn);
      onStep?.(agent, 'done');
    } catch {
      // Switch the entire chain to rules mode so all 5 cards stay internally consistent
      for (let j = i; j < AGENT_NAMES.length; j += 1) {
        onStep?.(AGENT_NAMES[j], 'fallback');
      }
      lastResult = { mode: 'rules', outputs: buildRuleOutputs(context) };
      return lastResult;
    }
  }

  lastResult = { mode: 'ai', outputs };
  return lastResult;
}

/**
 * Returns the cached result from the most recent runAgentChain execution.
 * @returns {{ mode: 'ai'|'rules', outputs: Record<string, object> } | null}
 */
export function getLastResult() {
  return lastResult;
}
