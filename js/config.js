/**
 * @file config.js
 * @description Central configuration. Every tunable number lives here (no magic numbers elsewhere).
 * @module config
 */

export const EARTH_RADIUS_M = 6371000;
export const METERS_PER_DEG_LAT = 111320;
export const ACCURACY_TARGET_M = 10;
export const AGENT_TIMEOUT_MS = 15000;
export const MAX_REQUEST_BYTES = 50 * 1024;
export const MAX_VISION_BYTES = 4 * 1024 * 1024;
export const FALLBACK_SPEED_KMH = 20;

export const AGENT_NAMES = Object.freeze([
  'interpreter', 'damage', 'spatial', 'prioritiser', 'planner',
]);

export const VISION_AGENT = 'vision';

export const CLASS_COLORS = Object.freeze({
  person: '#d9480f',
  vehicle: '#1971c2',
  building: '#5f3dc4',
  flooded_area: '#0b7285',
});

export const PRIORITY_COLORS = Object.freeze({
  P1: '#c92a2a',
  P2: '#b35c00',
  P3: '#1f4fd8',
});

export const PRIORITY_WEIGHTS = Object.freeze({
  people: 0.5,
  damage: 0.3,
  access: 0.2,
});
