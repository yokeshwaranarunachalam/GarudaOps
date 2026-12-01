/**
 * @file map.js
 * @description Open-source Leaflet + OpenStreetMap / OpenTopoMap tactical map with
 *              ISRO Bhuvan WMS architectural hook, DOM-only popups and offline fallback.
 * @module map
 */

import { CLASS_COLORS, PRIORITY_COLORS } from './config.js';

/**
 * Architectural hook for ISRO Bhuvan WMS flood/SAR overlays (enable when Bhuvan endpoint is configured).
 */
export const BHUVAN_WMS_CONFIG = Object.freeze({
  url: 'https://bhuvan-vec1.nrsc.gov.in/bhuvan/wms',
  layers: 'india3',
  format: 'image/png',
  transparent: true,
  attribution: 'ISRO Bhuvan',
});

let mapInstance = null;
let detectionsLayer = null;
let zonesLayer = null;
let routeLayer = null;

/**
 * Builds an accessible popup DOM node using createElement and textContent only.
 * @param {string} title    Popup heading
 * @param {string[]} lines  Detail lines
 * @returns {HTMLElement} DOM element for Leaflet bindPopup
 */
function buildPopupNode(title, lines) {
  const wrap = document.createElement('div');
  const heading = document.createElement('strong');
  heading.textContent = title;
  wrap.appendChild(heading);

  for (const line of lines) {
    const row = document.createElement('div');
    row.textContent = line;
    wrap.appendChild(row);
  }
  return wrap;
}

/**
 * Renders an accessible fallback message inside the map container if Leaflet is unavailable.
 * @param {HTMLElement} el  Map container element
 * @returns {void}
 */
function showMapFallback(el) {
  el.replaceChildren();
  const msg = document.createElement('p');
  msg.className = 'map-fallback';
  msg.textContent = 'Map unavailable — see detections table below';
  el.appendChild(msg);
}

/**
 * Renders base mission roads and facilities onto the Leaflet map.
 * @param {import('leaflet')} L                  Leaflet global namespace
 * @param {import('./data.js').Mission} mission  Survey mission
 * @returns {void}
 */
function renderMissionBaseLayers(L, mission) {
  const roadsGroup = L.layerGroup().addTo(mapInstance);
  for (const road of mission.roads) {
    const blocked = road.status === 'blocked';
    const line = L.polyline(road.coords, {
      color: blocked ? '#c92a2a' : '#475569',
      weight: blocked ? 4 : 3,
      dashArray: blocked ? '8 8' : null,
      opacity: blocked ? 0.9 : 0.75,
    });
    line.bindPopup(buildPopupNode(road.name, [`Status: ${road.status.toUpperCase()}`]));
    line.addTo(roadsGroup);
  }

  const facilitiesGroup = L.layerGroup().addTo(mapInstance);
  for (const fac of mission.facilities) {
    const marker = L.circleMarker([fac.lat, fac.lon], {
      radius: 8,
      color: '#ffffff',
      weight: 2,
      fillColor: '#2b8a3e',
      fillOpacity: 1,
    });
    marker.bindPopup(
      buildPopupNode(fac.name, [
        `Type: ${fac.type}`,
        `Capacity: ${fac.capacity}`,
      ]),
    );
    marker.addTo(facilitiesGroup);
  }
}

/**
 * Initialises the Leaflet map with OpenStreetMap and OpenTopoMap base layers.
 * @param {HTMLElement | null} el                Map container element
 * @param {import('./data.js').Mission} mission  Survey mission
 * @returns {boolean} True if initialised, false if Leaflet failed to load
 */
export function initMap(el, mission) {
  if (!el) return false;
  const L = window.L;
  if (!L || typeof L.map !== 'function') {
    mapInstance = null;
    showMapFallback(el);
    return false;
  }

  const centerZone = mission.zones[0] ?? { lat: 13.08, lon: 80.27 };
  mapInstance = L.map(el, {
    center: [centerZone.lat, centerZone.lon],
    zoom: 15,
  });

  const osmStandard = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    },
  );
  const openTopo = L.tileLayer(
    'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    {
      maxZoom: 17,
      attribution: '&copy; OpenStreetMap contributors, SRTM | OpenTopoMap',
    },
  );

  osmStandard.addTo(mapInstance);

  detectionsLayer = L.layerGroup().addTo(mapInstance);
  zonesLayer = L.layerGroup().addTo(mapInstance);
  routeLayer = L.layerGroup().addTo(mapInstance);

  renderMissionBaseLayers(L, mission);

  L.control.layers(
    {
      'OpenStreetMap': osmStandard,
      'OpenTopoMap (Relief)': openTopo,
    },
    {
      'Detections': detectionsLayer,
      'Priority Zones': zonesLayer,
      'Dispatch Route': routeLayer,
    },
  ).addTo(mapInstance);

  return true;
}

/**
 * Renders georeferenced detections as class-coloured Leaflet circle markers.
 * @param {Array<object>} geoDetections  Georeferenced detection objects
 * @returns {void}
 */
export function renderDetections(geoDetections) {
  const L = window.L;
  if (!mapInstance || !detectionsLayer || !L) return;
  detectionsLayer.clearLayers();

  for (const det of geoDetections) {
    const color = CLASS_COLORS[det.cls] ?? '#1f4fd8';
    const marker = L.circleMarker([det.lat, det.lon], {
      radius: 7,
      color: '#ffffff',
      weight: 1.5,
      fillColor: color,
      fillOpacity: 0.9,
    });
    const navicInfo = det.navic
      ? `NavIC: ${det.navic.bands} (${det.navic.satellitesTracked} SVs)`
      : 'NavIC: L5 + S-band';
    marker.bindPopup(
      buildPopupNode(`${det.id} (${det.cls})`, [
        `Frame: ${det.frameId}`,
        `Damage: ${det.damage}`,
        `Coords: ${det.lat.toFixed(5)}, ${det.lon.toFixed(5)}`,
        navicInfo,
      ]),
    );
    marker.addTo(detectionsLayer);
  }
}

/**
 * Renders prioritised flood zones as colour-coded circles (P1, P2, P3+).
 * @param {Array<object>} rankedZones                  Sorted ranked zone entries
 * @param {import('./data.js').FloodZone[]} [zones=[]] Raw zone definitions
 * @returns {void}
 */
export function renderPriorityZones(rankedZones, zones = []) {
  const L = window.L;
  if (!mapInstance || !zonesLayer || !L) return;
  zonesLayer.clearLayers();

  const zoneMap = new Map(zones.map((z) => [z.id, z]));
  for (const entry of rankedZones) {
    const raw = zoneMap.get(entry.zoneId);
    const lat = entry.lat ?? raw?.lat;
    const lon = entry.lon ?? raw?.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;

    const pKey = entry.rank === 1 ? 'P1' : entry.rank === 2 ? 'P2' : 'P3';
    const color = PRIORITY_COLORS[pKey];
    const circle = L.circle([lat, lon], {
      radius: 210,
      color,
      weight: 2,
      opacity: 0.85,
      fillColor: color,
      fillOpacity: 0.16,
    });
    circle.bindPopup(
      buildPopupNode(`${pKey}: ${entry.name ?? entry.zoneId}`, [
        `Score: ${entry.score ?? '—'}`,
        ...(entry.reasons ?? []).slice(0, 2),
      ]),
    );
    circle.addTo(zonesLayer);
  }
}

/**
 * Draws a local dispatch route polyline on the Leaflet map.
 * @param {Array<{ lat: number, lon?: number, lng?: number }>} points  Route vertices
 * @param {boolean} [isEstimate=true]                                True for dashed corridor estimate
 * @returns {void}
 */
export function drawRoute(points, isEstimate = true) {
  const L = window.L;
  if (!mapInstance || !routeLayer || !L) return;
  routeLayer.clearLayers();

  if (!Array.isArray(points) || points.length < 2) return;
  const latLngs = points.map((p) => [p.lat, p.lon ?? p.lng]);

  const line = L.polyline(latLngs, {
    color: isEstimate ? '#1f4fd8' : '#2b8a3e',
    weight: 5,
    opacity: 0.9,
    dashArray: isEstimate ? '10 8' : null,
  });
  line.addTo(routeLayer);
  mapInstance.fitBounds(line.getBounds(), { padding: [36, 36] });
}
