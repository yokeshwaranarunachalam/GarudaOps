/**
 * @file video.js
 * @description Procedural HTML5 Canvas UAV survey player with class-coloured bounding
 *              boxes, telemetry HUD, keyboard navigation and dynamic aria-label updates.
 * @module video
 */

import { CLASS_COLORS } from './config.js';

const PLAY_INTERVAL_MS = 1000;

/**
 * Summarises detection counts by class for accessible canvas aria-label text.
 * @param {import('./data.js').Frame} frame  UAV frame
 * @param {number} index                     Zero-based frame index
 * @param {number} total                     Total frame count
 * @returns {string} Accessible frame summary
 */
function formatAriaSummary(frame, index, total) {
  const counts = { person: 0, vehicle: 0, building: 0, flooded_area: 0 };
  for (const det of frame.detections) {
    if (det.cls in counts) counts[det.cls] += 1;
  }
  const parts = [];
  if (counts.person) parts.push(`${counts.person} ${counts.person === 1 ? 'person' : 'people'}`);
  if (counts.vehicle) parts.push(`${counts.vehicle} ${counts.vehicle === 1 ? 'vehicle' : 'vehicles'}`);
  if (counts.building) parts.push(`${counts.building} ${counts.building === 1 ? 'building' : 'buildings'}`);
  if (counts.flooded_area) parts.push(`${counts.flooded_area} flooded area`);
  return `Frame ${index + 1} of ${total}: ${parts.join(', ') || 'no detections'}`;
}

/**
 * Draws the procedural aerial terrain, flood water polygons and road corridors.
 * @param {CanvasRenderingContext2D} ctx    2D rendering context
 * @param {import('./data.js').Frame} frame  UAV frame
 * @param {number} index                     Zero-based frame index
 * @returns {void}
 */
function drawBackdrop(ctx, frame, index) {
  const { width: w, height: h } = frame;
  ctx.fillStyle = '#36413a';
  ctx.fillRect(0, 0, w, h);

  // Subtle urban block grid
  ctx.fillStyle = '#434f47';
  const shift = (index * 37) % 120;
  for (let gx = -shift; gx < w; gx += 160) {
    for (let gy = 40; gy < h - 40; gy += 140) {
      ctx.fillRect(gx + 14, gy + 12, 118, 96);
    }
  }

  // Arterial road strip
  ctx.fillStyle = '#252b34';
  const roadY = 175 + ((index * 23) % 90);
  ctx.fillRect(0, roadY, w, 46);
  ctx.strokeStyle = '#9aa5b1';
  ctx.setLineDash([18, 14]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, roadY + 23);
  ctx.lineTo(w, roadY + 23);
  ctx.stroke();
  ctx.setLineDash([]);

  // Flood water inundation polygon
  ctx.fillStyle = 'rgba(11, 114, 133, 0.52)';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h);
  ctx.bezierCurveTo(w * 0.34, h * 0.45, w * 0.65, h * 0.38, w, h * 0.56);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
}

/**
 * Draws bounding boxes and class/damage labels for a frame's detections.
 * @param {CanvasRenderingContext2D} ctx    2D rendering context
 * @param {import('./data.js').Frame} frame  UAV frame
 * @returns {void}
 */
function drawDetections(ctx, frame) {
  ctx.font = 'bold 13px ui-monospace, SFMono-Regular, Consolas, monospace';
  for (const det of frame.detections) {
    const [x, y, bw, bh] = det.bbox;
    const color = CLASS_COLORS[det.cls] ?? '#ffffff';

    ctx.fillStyle = `${color}22`;
    ctx.fillRect(x, y, bw, bh);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, bw, bh);

    const label = det.damage && det.damage !== 'none'
      ? `${det.id} ${det.cls} (${det.damage})`
      : `${det.id} ${det.cls}`;
    const labelW = ctx.measureText(label).width + 10;
    const labelY = Math.max(22, y);

    ctx.fillStyle = color;
    ctx.fillRect(x, labelY - 20, labelW, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, x + 5, labelY - 6);
  }
}

/**
 * Draws the telemetry HUD bar along the top and bottom edges of the canvas.
 * @param {CanvasRenderingContext2D} ctx    2D rendering context
 * @param {import('./data.js').Frame} frame  UAV frame
 * @param {number} index                     Zero-based frame index
 * @param {number} total                     Total frame count
 * @returns {void}
 */
function drawTelemetryHud(ctx, frame, index, total) {
  const { width: w, height: h } = frame;
  ctx.fillStyle = 'rgba(13, 19, 33, 0.82)';
  ctx.fillRect(0, 0, w, 34);
  ctx.fillRect(0, h - 30, w, 30);

  ctx.fillStyle = '#f5f7fa';
  ctx.font = '600 13px ui-monospace, SFMono-Regular, Consolas, monospace';
  const navic = frame.navic ?? {
    bands: 'L5 + S-band',
    satellitesTracked: 7,
    hdop: 0.9,
  };
  ctx.fillText(
    `UAV ${frame.id} (${index + 1}/${total})  |  ${frame.timestamp}  |  NavIC L5/S · ${navic.satellitesTracked} SVs · HDOP ${navic.hdop}`,
    14,
    22,
  );
  ctx.fillText(
    `NavIC ${frame.lat.toFixed(5)} N, ${frame.lon.toFixed(5)} E  |  ALT ${frame.altitudeM} m  |  HDG ${frame.headingDeg}°`,
    14,
    h - 10,
  );
}

/**
 * Creates an interactive procedural canvas UAV video player.
 * @param {HTMLCanvasElement} canvas                              Target canvas element
 * @param {import('./data.js').Frame[]} frames                    Ordered UAV survey frames
 * @param {(index: number, frame: import('./data.js').Frame) => void} [onFrameChange]  Frame change callback
 * @returns {{ goTo: (idx: number) => void, prev: () => void, next: () => void, togglePlay: () => boolean, isPlaying: () => boolean, getIndex: () => number, destroy: () => void }}
 */
export function createVideoPlayer(canvas, frames, onFrameChange) {
  const ctx = canvas.getContext('2d');
  let currentIndex = 0;
  let timerId = null;

  const render = () => {
    const frame = frames[currentIndex];
    if (!frame || !ctx) return;
    canvas.width = frame.width;
    canvas.height = frame.height;
    drawBackdrop(ctx, frame, currentIndex);
    drawDetections(ctx, frame);
    drawTelemetryHud(ctx, frame, currentIndex, frames.length);
    canvas.setAttribute('aria-label', formatAriaSummary(frame, currentIndex, frames.length));
    onFrameChange?.(currentIndex, frame);
  };

  const goTo = (idx) => {
    if (!frames.length) return;
    currentIndex = ((idx % frames.length) + frames.length) % frames.length;
    render();
  };

  const prev = () => goTo(currentIndex - 1);
  const next = () => goTo(currentIndex + 1);

  const stop = () => {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  };

  const togglePlay = () => {
    if (timerId !== null) {
      stop();
      return false;
    }
    timerId = setInterval(next, PLAY_INTERVAL_MS);
    return true;
  };

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      prev();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      next();
    } else if (event.key === ' ') {
      event.preventDefault();
      togglePlay();
    }
  };

  canvas.addEventListener('keydown', handleKeyDown);
  render();

  // Respect prefers-reduced-motion: never auto-play on load
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (reducedMotion) stop();

  return {
    goTo,
    prev,
    next,
    togglePlay,
    isPlaying: () => timerId !== null,
    getIndex: () => currentIndex,
    destroy: () => {
      stop();
      canvas.removeEventListener('keydown', handleKeyDown);
    },
  };
}
