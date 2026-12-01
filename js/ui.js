/**
 * @file ui.js
 * @description Strict DOM-only UI renderer using textContent and createElement only.
 *              Handles KPIs, pipeline stepper, agent cards, interactive response plan,
 *              detections table, accuracy panel, mode badge and live status messages.
 * @module ui
 */

import { ACCURACY_TARGET_M } from './config.js';

const CHIP_LABELS = Object.freeze({
  pending: 'Pending',
  running: 'Running',
  done: 'Done',
  fallback: 'Fallback',
});

/**
 * Formats metres and seconds into a readable distance + ETA label.
 * @param {{ distanceM?: number, durationS?: number, corridorBlocked?: boolean } | undefined} route
 * @returns {string} Formatted route summary
 */
function formatRouteMeta(route) {
  if (!route || typeof route.distanceM !== 'number') return '';
  const dist = route.distanceM >= 1000
    ? `${(route.distanceM / 1000).toFixed(2)} km`
    : `${Math.round(route.distanceM)} m`;
  const mins = Math.max(1, Math.round((route.durationS ?? 0) / 60));
  const status = route.corridorBlocked ? 'Blocked road corridor' : 'Open corridor';
  return `${dist} · ${mins} min ETA · ${status}`;
}

/**
 * Summarises an agent's structured JSON output into plain text for its card.
 * @param {string} agent   Agent identifier
 * @param {object} output  Agent output JSON
 * @returns {string} Concise plain-text summary
 */
function formatAgentSummary(agent, output) {
  if (!output) return 'Awaiting assessment run.';
  if (agent === 'interpreter') {
    const count = output.zones?.length ?? 0;
    return output.summary || `Summarised ${count} zones.`;
  }
  if (agent === 'damage') {
    return (output.zones ?? [])
      .map((z) => `${z.zoneId}: ${z.level}`)
      .join(' | ') || 'Damage classified.';
  }
  if (agent === 'spatial') {
    return (output.zones ?? [])
      .map((z) => `${z.zoneId} → ${z.nearestFacility} (${z.distanceM} m)`)
      .join('\n') || 'Spatial access evaluated.';
  }
  if (agent === 'prioritiser') {
    return (output.ranking ?? [])
      .map((r) => `P${r.rank} ${r.zoneId} (${r.score})`)
      .join(' · ') || 'Zones ranked.';
  }
  if (agent === 'planner') {
    return output.summary || `Prepared ${output.plan?.length ?? 0} zone dispatches.`;
  }
  return 'Completed.';
}

/**
 * Populates the 5 KPI summary cards.
 * @param {{ people: number, vehicles: number, damagedBuildings: number, zones: number, meanErrorM: number }} stats
 * @returns {void}
 */
export function renderKpis({ people, vehicles, damagedBuildings, zones, meanErrorM }) {
  const map = {
    'kpi-people': String(people),
    'kpi-vehicles': String(vehicles),
    'kpi-buildings': String(damagedBuildings),
    'kpi-zones': String(zones),
    'kpi-error': `${meanErrorM.toFixed(1)} m`,
  };
  for (const [id, text] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
}

/**
 * Updates the visual status of a pipeline stepper item.
 * @param {string} stepName                              Step data-step key
 * @param {'pending'|'running'|'done'|'fallback'} status Step status
 * @returns {void}
 */
export function setStep(stepName, status) {
  const el = document.querySelector(`.stepper__item[data-step="${stepName}"]`);
  if (el) el.setAttribute('data-status', status);
}

/**
 * Updates an agent card's status chip and plain-text output summary.
 * @param {string} agent                                 Agent identifier
 * @param {'pending'|'running'|'done'|'fallback'} status Card status
 * @param {object} [output]                              Optional structured agent output
 * @returns {void}
 */
export function renderAgentCard(agent, status, output) {
  const chip = document.querySelector(`[data-agent-status="${agent}"]`);
  if (chip) {
    chip.className = `chip chip--${status}`;
    chip.textContent = CHIP_LABELS[status] ?? status;
  }
  const outEl = document.querySelector(`[data-agent-output="${agent}"]`);
  if (outEl) {
    if (status === 'running') {
      outEl.textContent = 'Analysing mission context…';
    } else if (output) {
      outEl.textContent = formatAgentSummary(agent, output);
    }
  }
}

/**
 * Renders the interactive Explainable Response Plan table.
 * @param {Array<object>} planRows                   Enriched plan entries
 * @param {(row: object) => void} [onSelectRow]      Callback when a plan row is selected
 * @param {string} [summaryText]                     Optional plan summary text
 * @returns {void}
 */
export function renderPlan(planRows, onSelectRow, summaryText) {
  const tbody = document.getElementById('plan-tbody');
  const summaryEl = document.getElementById('plan-summary');
  const routeStatusEl = document.getElementById('route-status');
  if (summaryEl && summaryText) summaryEl.textContent = summaryText;
  if (!tbody) return;

  tbody.replaceChildren();
  if (!planRows.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 5;
    td.className = 'empty-cell';
    td.textContent = 'Run the assessment to generate a response plan.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const row of planRows) {
    const tr = document.createElement('tr');
    tr.setAttribute('data-zone-id', row.zoneId);
    tr.tabIndex = 0;

    const tdRank = document.createElement('td');
    const pBadge = document.createElement('span');
    const pClass = row.rank === 1 ? 'p1' : row.rank === 2 ? 'p2' : 'p3';
    pBadge.className = `priority-badge priority-badge--${pClass}`;
    pBadge.textContent = `P${row.rank}`;
    tdRank.appendChild(pBadge);

    const tdZone = document.createElement('td');
    tdZone.textContent = row.zoneName ? `${row.zoneId} — ${row.zoneName}` : row.zoneId;

    const tdReason = document.createElement('td');
    tdReason.textContent = row.reason ?? '—';

    const tdRes = document.createElement('td');
    tdRes.textContent = (row.resources ?? [])
      .map((r) => `${r.count ?? 0}× ${String(r.type ?? 'unit').replaceAll('_', ' ')}`)
      .join(', ') || 'Standby';

    const tdRoute = document.createElement('td');
    const routeMeta = formatRouteMeta(row.route);
    tdRoute.textContent = routeMeta ? `${row.routeNote} (${routeMeta})` : (row.routeNote ?? '—');

    tr.append(tdRank, tdZone, tdReason, tdRes, tdRoute);

    const selectHandler = () => {
      for (const sibling of tbody.querySelectorAll('tr')) {
        sibling.classList.remove('is-selected');
      }
      tr.classList.add('is-selected');
      if (routeStatusEl) {
        routeStatusEl.textContent = routeMeta
          ? `${row.zoneId} route: ${routeMeta}`
          : `${row.zoneId} selected`;
      }
      onSelectRow?.(row);
    };

    tr.addEventListener('click', selectHandler);
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectHandler();
      }
    });

    tbody.appendChild(tr);
  }
}

/**
 * Renders the georeferenced detections table.
 * @param {Array<object>} geoDetections  Georeferenced detection objects
 * @returns {void}
 */
export function renderDetectionsTable(geoDetections) {
  const tbody = document.getElementById('detections-tbody');
  if (!tbody) return;
  tbody.replaceChildren();

  for (const det of geoDetections) {
    const tr = document.createElement('tr');
    const cells = [
      det.id,
      det.cls,
      det.frameId,
      `${det.lat.toFixed(5)}, ${det.lon.toFixed(5)}`,
      det.damage,
    ];
    for (let i = 0; i < cells.length; i += 1) {
      const td = document.createElement('td');
      if (i === 0 || i === 3) td.className = 'mono';
      td.textContent = String(cells[i]);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

/**
 * Renders the Georeferencing Accuracy summary, NavIC positioning model and checkpoint table.
 * @param {{ perPoint: Array<{ detectionId: string, errorM: number }>, meanM: number, pass: boolean }} accuracyResult
 * @param {string} [positioningLabel='NavIC (IRNSS) Positioning · Flat-ground pinhole model']
 * @returns {void}
 */
export function renderAccuracy(
  accuracyResult,
  positioningLabel = 'NavIC (IRNSS) Positioning · Flat-ground pinhole model',
) {
  const meanEl = document.getElementById('accuracy-mean');
  const badgeEl = document.getElementById('accuracy-badge');
  const terrainEl = document.getElementById('accuracy-terrain');
  const tbody = document.getElementById('accuracy-tbody');

  if (meanEl) meanEl.textContent = `${accuracyResult.meanM.toFixed(2)} m`;
  if (badgeEl) {
    badgeEl.className = accuracyResult.pass ? 'badge badge--success' : 'badge badge--danger';
    badgeEl.textContent = accuracyResult.pass ? 'PASS' : 'FAIL';
  }
  if (terrainEl) {
    terrainEl.textContent = positioningLabel;
  }
  if (!tbody) return;

  tbody.replaceChildren();
  for (const item of accuracyResult.perPoint) {
    const tr = document.createElement('tr');
    const tdId = document.createElement('td');
    tdId.className = 'mono';
    tdId.textContent = item.detectionId;

    const tdErr = document.createElement('td');
    tdErr.className = 'mono';
    tdErr.textContent = item.errorM.toFixed(2);

    const tdStatus = document.createElement('td');
    const badge = document.createElement('span');
    const ok = item.errorM <= ACCURACY_TARGET_M;
    badge.className = ok ? 'badge badge--success' : 'badge badge--danger';
    badge.textContent = ok ? 'PASS' : 'FAIL';
    tdStatus.appendChild(badge);

    tr.append(tdId, tdErr, tdStatus);
    tbody.appendChild(tr);
  }
}

/**
 * Updates the header mode badge (AI Mode vs Offline Rules Mode).
 * @param {'ai'|'rules'|'standby'} mode  Current operational mode
 * @returns {void}
 */
export function setModeBadge(mode) {
  const badge = document.getElementById('mode-badge');
  if (!badge) return;
  if (mode === 'ai') {
    badge.className = 'badge badge--ai';
    badge.textContent = 'AI Mode (Gemini)';
  } else if (mode === 'rules') {
    badge.className = 'badge badge--warning';
    badge.textContent = 'Offline Rules Mode';
  } else {
    badge.className = 'badge badge--neutral';
    badge.textContent = 'Standby';
  }
}

/**
 * Updates the accessible live assessment status banner.
 * @param {string} message  Status text
 * @returns {void}
 */
export function setStatus(message) {
  const el = document.getElementById('assessment-status');
  if (el) el.textContent = message;
}
