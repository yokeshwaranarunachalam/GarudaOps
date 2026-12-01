/**
 * @file main.js
 * @description Dashboard entry point wiring NavIC-referenced georeferencing, procedural UAV
 *              playback, open-source Leaflet/OSM layers, 5-agent assessment, local corridor
 *              routing, GeoJSON/CSV exports and Gemini Vision photo detection.
 * @module main
 */

import {
  buildCompactContext,
  runAgentChain,
} from './agents.js';
import {
  AGENT_NAMES,
  CLASS_COLORS,
  MAX_VISION_BYTES,
  VISION_AGENT,
} from './config.js';
import { MISSION } from './data.js';
import { downloadFile, toCSV, toGeoJSON } from './export.js';
import {
  computeLocalRoute,
  georeferenceFrame,
  meanPositionalError,
  nearestFacility,
} from './geo.js';
import {
  drawRoute,
  initMap,
  renderDetections,
  renderPriorityZones,
} from './map.js';
import { rankZones } from './priority.js';
import {
  renderAccuracy,
  renderAgentCard,
  renderDetectionsTable,
  renderKpis,
  renderPlan,
  setModeBadge,
  setStatus,
  setStep,
} from './ui.js';
import { validateVisionRequest } from './validate.js';
import { createVideoPlayer } from './video.js';

const ALLOWED_MIMES = Object.freeze(['image/jpeg', 'image/png']);

/**
 * Updates the pipeline stepper based on individual agent progress events.
 * @param {string} agent                                 Agent identifier
 * @param {'running'|'done'|'fallback'} status           Agent step status
 * @returns {void}
 */
function handleAgentStep(agent, status) {
  renderAgentCard(agent, status);
  if (agent === 'interpreter' || agent === 'damage' || agent === 'spatial') {
    setStep('analyse', status);
  } else if (agent === 'prioritiser') {
    setStep('prioritise', status);
  } else if (agent === 'planner') {
    setStep('plan', status);
  }
}

/**
 * Wires the UAV frame playback buttons to the video player instance.
 * @param {ReturnType<typeof createVideoPlayer>} player  Canvas player controller
 * @returns {void}
 */
function bindVideoControls(player) {
  const prevBtn = document.getElementById('btn-prev-frame');
  const playBtn = document.getElementById('btn-play-pause');
  const nextBtn = document.getElementById('btn-next-frame');

  const syncPlayLabel = () => {
    if (!playBtn) return;
    const playing = player.isPlaying();
    playBtn.textContent = playing ? '⏸ Pause' : '▶ Play';
    playBtn.setAttribute('aria-label', playing ? 'Pause UAV frames' : 'Play UAV frames');
  };

  prevBtn?.addEventListener('click', () => player.prev());
  nextBtn?.addEventListener('click', () => player.next());
  playBtn?.addEventListener('click', () => {
    player.togglePlay();
    syncPlayLabel();
  });
}

/**
 * Draws an image onto #vision-canvas and overlays returned Vision detection boxes.
 * @param {HTMLCanvasElement} canvas                  Target vision canvas
 * @param {HTMLImageElement} img                      Loaded aerial image
 * @param {Array<{ cls: string, bbox: number[], confidence?: number }>} [detections=[]]
 * @returns {void}
 */
function drawVisionOverlay(canvas, img, detections = []) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = img.naturalWidth || 960;
  canvas.height = img.naturalHeight || 540;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  ctx.font = 'bold 14px ui-monospace, SFMono-Regular, Consolas, monospace';
  for (const det of detections) {
    const [x, y, w, h] = det.bbox ?? [0, 0, 0, 0];
    const color = CLASS_COLORS[det.cls] ?? '#ffb703';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);

    const conf = typeof det.confidence === 'number'
      ? ` ${Math.round(det.confidence * 100)}%`
      : '';
    const label = `${det.cls}${conf}`;
    const labelW = ctx.measureText(label).width + 10;
    const labelY = Math.max(22, y);
    ctx.fillStyle = color;
    ctx.fillRect(x, labelY - 22, labelW, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, x + 5, labelY - 6);
  }
}

/**
 * Loads an image data URL into an HTMLImageElement.
 * @param {string} dataUrl  Image data URL
 * @returns {Promise<HTMLImageElement>}
 */
function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image decode failed'));
    img.src = dataUrl;
  });
}

/**
 * Synthesises an aerial flood JPEG sample on an offscreen canvas (zero binary files in Git).
 * @returns {string} JPEG data URL
 */
function createSyntheticAerialDataUrl() {
  const offscreen = document.createElement('canvas');
  offscreen.width = 960;
  offscreen.height = 540;
  const ctx = offscreen.getContext('2d');
  ctx.fillStyle = '#3d4a3f';
  ctx.fillRect(0, 0, 960, 540);
  ctx.fillStyle = '#262d36';
  ctx.fillRect(0, 210, 960, 64);
  ctx.fillStyle = 'rgba(11, 114, 133, 0.72)';
  ctx.fillRect(280, 170, 620, 350);
  ctx.fillStyle = '#6c757d';
  ctx.fillRect(110, 80, 180, 110);
  ctx.fillStyle = '#1971c2';
  ctx.fillRect(420, 224, 72, 34);
  ctx.fillStyle = '#d9480f';
  ctx.fillRect(185, 115, 16, 24);
  return offscreen.toDataURL('image/jpeg', 0.85);
}

/**
 * Submits a validated aerial image data URL to Gemini Vision and draws overlays.
 * @param {string} dataUrl  Image data URL
 * @param {string} mimeType Image MIME type
 * @returns {Promise<void>}
 */
async function runVisionDetection(dataUrl, mimeType) {
  const statusEl = document.getElementById('vision-status');
  const canvas = document.getElementById('vision-canvas');
  const setVisionStatus = (msg) => {
    if (statusEl) statusEl.textContent = msg;
  };

  try {
    const img = await loadImage(dataUrl);
    if (canvas) drawVisionOverlay(canvas, img, []);

    const base64 = dataUrl.split(',')[1] ?? '';
    const check = validateVisionRequest({ mimeType, imageBase64: base64 });
    if (!check.ok) {
      setVisionStatus('Image exceeds 4 MB limit or has an unsupported format.');
      return;
    }

    setVisionStatus('Running Gemini Vision detection…');
    const res = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent: VISION_AGENT,
        data: { mimeType: check.mimeType, imageBase64: check.imageBase64 },
      }),
    });

    if (!res.ok) {
      setVisionStatus('Vision AI unavailable (missing GEMINI_API_KEY or service offline). Image preview rendered.');
      return;
    }
    const payload = await res.json();
    const detections = Array.isArray(payload?.result?.detections)
      ? payload.result.detections
      : [];
    if (canvas) drawVisionOverlay(canvas, img, detections);
    setVisionStatus(`Detected ${detections.length} objects via Gemini Vision.`);
  } catch {
    setVisionStatus('Could not process aerial image. Please try a valid JPEG or PNG file.');
  }
}

/**
 * Binds file upload and synthetic sample button for the Aerial Vision Detection card.
 * @returns {void}
 */
function bindVisionControls() {
  const input = document.getElementById('vision-upload');
  const sampleBtn = document.getElementById('vision-sample-btn');
  const statusEl = document.getElementById('vision-status');

  input?.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!ALLOWED_MIMES.includes(file.type)) {
      if (statusEl) statusEl.textContent = 'Unsupported file type. Please choose a JPEG or PNG image.';
      return;
    }
    if (file.size > MAX_VISION_BYTES) {
      if (statusEl) statusEl.textContent = 'File too large. Maximum allowed image size is 4 MB.';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        runVisionDetection(reader.result, file.type);
      }
    };
    reader.readAsDataURL(file);
  });

  sampleBtn?.addEventListener('click', () => {
    const sampleUrl = createSyntheticAerialDataUrl();
    runVisionDetection(sampleUrl, 'image/jpeg');
  });
}

/**
 * Binds GeoJSON and CSV export buttons to georeferenced detections.
 * @param {Array<object>} geoDetections  Georeferenced detection objects
 * @returns {void}
 */
function bindExports(geoDetections) {
  document.getElementById('export-geojson-btn')?.addEventListener('click', () => {
    const text = JSON.stringify(toGeoJSON(geoDetections), null, 2);
    downloadFile(`garudaops-${MISSION.id}-detections.geojson`, text, 'application/geo+json');
  });

  document.getElementById('export-csv-btn')?.addEventListener('click', () => {
    downloadFile(`garudaops-${MISSION.id}-detections.csv`, toCSV(geoDetections), 'text/csv');
  });
}

/**
 * Enriches response plan entries with open-source local Haversine / road-corridor routes.
 * @param {Array<object>} planEntries  Plan entries from planner agent
 * @param {Array<object>} ranked       Ranked zone summaries
 * @returns {Array<object>} Enriched plan rows
 */
function enrichPlanWithRoutes(planEntries, ranked) {
  const zoneById = new Map(MISSION.zones.map((z) => [z.id, z]));
  const rankById = new Map(ranked.map((r) => [r.zoneId, r]));

  return planEntries.map((entry) => {
    const zone = zoneById.get(entry.zoneId);
    const rankedZone = rankById.get(entry.zoneId);
    let route = null;

    if (zone) {
      const nearest = nearestFacility(zone, MISSION.facilities);
      const origin = nearest.facility
        ? { lat: nearest.facility.lat, lon: nearest.facility.lon }
        : { lat: MISSION.resources[0].baseLat, lon: MISSION.resources[0].baseLon };
      route = computeLocalRoute(origin, { lat: zone.lat, lon: zone.lon }, MISSION.roads);
    }

    return {
      ...entry,
      zoneName: zone?.name ?? rankedZone?.name ?? entry.zoneId,
      route,
    };
  });
}

/**
 * Application bootstrap executed on DOMContentLoaded.
 * @returns {void}
 */
function init() {
  const missionTitle = document.getElementById('mission-name');
  if (missionTitle) missionTitle.textContent = MISSION.name;

  setStep('detect', 'done');
  setModeBadge('standby');

  const geoDetections = MISSION.frames.flatMap((frame) => georeferenceFrame(frame));
  setStep('georeference', 'done');

  const accuracy = meanPositionalError(geoDetections, MISSION.groundTruth);
  const people = geoDetections.filter((d) => d.cls === 'person').length;
  const vehicles = geoDetections.filter((d) => d.cls === 'vehicle').length;
  const damagedBuildings = geoDetections.filter(
    (d) => d.cls === 'building' && d.damage !== 'none',
  ).length;

  renderKpis({
    people,
    vehicles,
    damagedBuildings,
    zones: MISSION.zones.length,
    meanErrorM: accuracy.meanM,
  });
  renderDetectionsTable(geoDetections);
  renderAccuracy(accuracy, 'NavIC (IRNSS) Positioning · Flat-ground pinhole model');

  const canvas = document.getElementById('uav-canvas');
  const counterEl = document.getElementById('frame-counter');
  if (canvas) {
    const player = createVideoPlayer(canvas, MISSION.frames, (idx) => {
      if (counterEl) counterEl.textContent = `Frame ${idx + 1}/${MISSION.frames.length}`;
    });
    bindVideoControls(player);
  }

  const mapEl = document.getElementById('map');
  initMap(mapEl, MISSION);
  renderDetections(geoDetections);

  bindExports(geoDetections);
  bindVisionControls();

  const runBtn = document.getElementById('run-assessment-btn');
  runBtn?.addEventListener('click', async () => {
    runBtn.disabled = true;
    setStatus('Running 5-agent disaster assessment…');
    for (const agent of AGENT_NAMES) renderAgentCard(agent, 'pending');

    try {
      const context = buildCompactContext(MISSION, geoDetections);
      const result = await runAgentChain(context, handleAgentStep);

      for (const agent of AGENT_NAMES) {
        const cardStatus = result.mode === 'ai' ? 'done' : 'fallback';
        renderAgentCard(agent, cardStatus, result.outputs[agent]);
      }

      const ranked = rankZones(MISSION, geoDetections);
      renderPriorityZones(ranked, MISSION.zones);

      const plannerOut = result.outputs.planner ?? { plan: [], summary: '' };
      const planRows = enrichPlanWithRoutes(plannerOut.plan ?? [], ranked);

      renderPlan(
        planRows,
        (selected) => {
          if (selected.route) {
            drawRoute(selected.route.polyline, selected.route.isEstimate);
          }
        },
        plannerOut.summary,
      );

      if (planRows[0]?.route) {
        drawRoute(planRows[0].route.polyline, planRows[0].route.isEstimate);
      }

      setModeBadge(result.mode);
      setStatus(
        result.mode === 'ai'
          ? 'AI assessment complete. Click any response plan row to inspect its dispatch route.'
          : 'AI unavailable — using deterministic offline rules mode. Click any plan row to inspect route.',
      );
    } finally {
      runBtn.disabled = false;
    }
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    init();
  });
}
