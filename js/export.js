/**
 * @file export.js
 * @description Pure GeoJSON and CSV builders with formula-injection protection,
 *              plus a browser Blob download helper.
 * @module export
 */

const CSV_HEADER = 'id,class,x,y,w,h,lat,lon,timestamp,frame_id,damage';
const FORMULA_PREFIX_RE = /^[=+\-@]/;

/**
 * Escapes a single CSV field and neutralises spreadsheet formula-injection prefixes.
 * @param {string|number|undefined|null} value  Raw cell value
 * @returns {string} Safe CSV cell string
 */
function formatCsvCell(value) {
  let text = String(value ?? '');
  // Prefix string cells beginning with =, +, -, or @ to prevent spreadsheet formula execution
  if (typeof value !== 'number' && FORMULA_PREFIX_RE.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Serialises georeferenced detections into a GeoJSON FeatureCollection of Point features.
 * Coordinates follow the RFC 7946 [lon, lat] order.
 * @param {Array<object>} geoDetections  Georeferenced detection objects
 * @returns {{ type: 'FeatureCollection', features: Array<object> }} GeoJSON object
 */
export function toGeoJSON(geoDetections) {
  return {
    type: 'FeatureCollection',
    features: geoDetections.map((det) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [det.lon, det.lat],
      },
      properties: {
        id: det.id,
        class: det.cls,
        bbox: det.bbox,
        timestamp: det.timestamp ?? '',
        frameId: det.frameId ?? '',
        damage: det.damage,
      },
    })),
  };
}

/**
 * Serialises georeferenced detections to CSV with escaping and formula-injection protection.
 * @param {Array<object>} geoDetections  Georeferenced detection objects
 * @returns {string} CSV document string
 */
export function toCSV(geoDetections) {
  const rows = geoDetections.map((det) => {
    const [x, y, w, h] = det.bbox;
    const cells = [
      det.id,
      det.cls,
      x,
      y,
      w,
      h,
      det.lat,
      det.lon,
      det.timestamp ?? '',
      det.frameId ?? '',
      det.damage,
    ];
    return cells.map(formatCsvCell).join(',');
  });
  return [CSV_HEADER, ...rows].join('\n');
}

/**
 * Triggers a browser file download from an in-memory text payload and revokes its URL.
 * @param {string} name  Suggested download filename
 * @param {string} text  File content
 * @param {string} mime  MIME type (e.g. 'application/geo+json' or 'text/csv')
 * @returns {void}
 */
export function downloadFile(name, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
