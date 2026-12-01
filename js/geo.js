/**
 * @file geo.js
 * @description Pure geospatial helpers: NavIC-referenced nadir pinhole georeferencing,
 *              haversine distance, positional-accuracy evaluation, nearest-facility
 *              lookup and local open-source route corridor estimation.
 * @module geo
 */

import {
  ACCURACY_TARGET_M,
  EARTH_RADIUS_M,
  FALLBACK_SPEED_KMH,
  METERS_PER_DEG_LAT,
} from './config.js';

const CORRIDOR_PROXIMITY_M = 250;

/**
 * Converts degrees to radians.
 * @param {number} deg  Angle in degrees
 * @returns {number} Angle in radians
 */
function toRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Computes the pixel centre of a bounding box.
 * @param {[number, number, number, number]} bbox  Bounding box [x, y, w, h] in pixels
 * @returns {{ u: number, v: number }} Centre pixel coordinates
 */
export function bboxCenter([x, y, w, h]) {
  return { u: x + w / 2, v: y + h / 2 };
}

/**
 * Converts an image pixel to ground coordinates using a nadir pinhole camera model
 * referenced to NavIC (IRNSS) UAV position under a flat-ground assumption.
 * @param {import('./data.js').Frame} frame  UAV frame with NavIC position, altitude, heading and focal length
 * @param {number} u                         Pixel column (0 = left)
 * @param {number} v                         Pixel row (0 = top)
 * @returns {{ lat: number, lon: number }} Estimated ground position in WGS84 degrees
 */
export function pixelToGround(frame, u, v) {
  const dxCam = ((u - frame.width / 2) * frame.altitudeM) / frame.focalPx;
  const dyCam = ((frame.height / 2 - v) * frame.altitudeM) / frame.focalPx;
  const theta = toRad(frame.headingDeg);
  // Rotate camera-frame offsets by clockwise heading from north into ENU metres
  const east = dxCam * Math.cos(theta) + dyCam * Math.sin(theta);
  const north = -dxCam * Math.sin(theta) + dyCam * Math.cos(theta);
  const cosLat = Math.cos(toRad(frame.lat));
  return {
    lat: frame.lat + north / METERS_PER_DEG_LAT,
    lon: frame.lon + east / (METERS_PER_DEG_LAT * cosLat),
  };
}

/**
 * Georeferences every detection in a UAV frame and preserves NavIC telemetry metadata.
 * @param {import('./data.js').Frame} frame  UAV survey frame
 * @returns {Array<import('./data.js').Detection & { frameId: string, timestamp: string, lat: number, lon: number, navic: import('./data.js').NavicTelemetry | null }>}
 */
export function georeferenceFrame(frame) {
  return frame.detections.map((det) => {
    const { u, v } = bboxCenter(det.bbox);
    const { lat, lon } = pixelToGround(frame, u, v);
    return {
      ...det,
      frameId: frame.id,
      timestamp: frame.timestamp,
      navic: frame.navic ?? null,
      lat,
      lon,
    };
  });
}

/**
 * Computes great-circle distance in metres between two WGS84 points using the haversine formula.
 * @param {{ lat: number, lon: number }} a  First point
 * @param {{ lat: number, lon: number }} b  Second point
 * @returns {number} Distance in metres
 */
export function haversineMeters(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Evaluates positional error between georeferenced detections and surveyed ground-truth points.
 * @param {Array<{ id?: string, detectionId?: string, lat: number, lon: number }>} estimates  Estimated positions
 * @param {Array<{ id?: string, detectionId?: string, lat: number, lon: number }>} truths     Ground-truth reference points
 * @returns {{ perPoint: Array<{ detectionId: string, errorM: number }>, meanM: number, pass: boolean }}
 */
export function meanPositionalError(estimates, truths) {
  const byId = new Map();
  for (const est of estimates) {
    const key = est.detectionId ?? est.id;
    if (key != null) byId.set(key, est);
  }
  const perPoint = [];
  for (let i = 0; i < truths.length; i += 1) {
    const truth = truths[i];
    const key = truth.detectionId ?? truth.id;
    const est = key != null ? byId.get(key) : estimates[i];
    if (!est) continue;
    perPoint.push({
      detectionId: key ?? String(i),
      errorM: haversineMeters(est, truth),
    });
  }
  const meanM = perPoint.length
    ? perPoint.reduce((sum, item) => sum + item.errorM, 0) / perPoint.length
    : 0;
  return {
    perPoint,
    meanM,
    pass: perPoint.length > 0 && meanM <= ACCURACY_TARGET_M,
  };
}

/**
 * Finds the closest facility (optionally filtered by type) to a given ground coordinate.
 * @param {{ lat: number, lon: number }} point           Reference ground point
 * @param {import('./data.js').Facility[]} facilities    Available facilities
 * @param {'hospital'|'shelter'} [type]                  Optional facility type filter
 * @returns {{ facility: import('./data.js').Facility | null, distanceM: number }}
 */
export function nearestFacility(point, facilities, type) {
  const pool = type ? facilities.filter((f) => f.type === type) : facilities;
  if (!pool.length) return { facility: null, distanceM: Infinity };

  let best = pool[0];
  let bestDist = haversineMeters(point, best);
  for (let i = 1; i < pool.length; i += 1) {
    const dist = haversineMeters(point, pool[i]);
    if (dist < bestDist) {
      best = pool[i];
      bestDist = dist;
    }
  }
  return { facility: best, distanceM: bestDist };
}

/**
 * Computes an open-source local corridor route distance, ETA and blockage check
 * directly in-browser without calling external routing APIs.
 * @param {{ lat: number, lon: number }} origin       Start point
 * @param {{ lat: number, lon: number }} destination  Target zone point
 * @param {import('./data.js').Road[]} [roads=[]]     Survey road segments
 * @returns {{ distanceM: number, durationS: number, polyline: Array<{ lat: number, lon: number }>, isEstimate: boolean, corridorBlocked: boolean }}
 */
export function computeLocalRoute(origin, destination, roads = []) {
  const distanceM = Math.round(haversineMeters(origin, destination));
  const speedMps = (FALLBACK_SPEED_KMH * 1000) / 3600;
  const durationS = Math.round(distanceM / speedMps);
  const corridorBlocked = roads.some(
    (road) =>
      road.status === 'blocked' &&
      Array.isArray(road.coords) &&
      road.coords.some(
        ([lat, lon]) =>
          haversineMeters(destination, { lat, lon }) <= CORRIDOR_PROXIMITY_M,
      ),
  );

  return {
    distanceM,
    durationS,
    polyline: [origin, destination],
    isEstimate: true,
    corridorBlocked,
  };
}
