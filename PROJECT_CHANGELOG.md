# GarudaOps — Project Changelog

Living implementation log of completed stages, files, key capabilities, and verification results.

---

## Part 1 — Project Scaffold, Config & Chennai Survey Data
- **Status:** Completed
- **Files Created:** `js/`, `api/`, `tests/`, `package.json`, `.gitignore`, `.env.example`, `js/config.js`, `js/data.js`
- **Key Features:**
  - Zero-dependency ESM setup (`"type": "module"`, `engines.node >= 18`).
  - Centralised constants in `js/config.js` (`EARTH_RADIUS_M`, `METERS_PER_DEG_LAT`, `ACCURACY_TARGET_M`, `AGENT_TIMEOUT_MS`, `MAX_REQUEST_BYTES`, `AGENT_NAMES`, `CLASS_COLORS`, `PRIORITY_WEIGHTS`).
  - Hyper-local Chennai Sector 4 flood mission (`CHN-FLOOD-2026-12-01`, ~2 km × 2 km around `13.08° N, 80.27° E`) with 6 UAV frames (30 detections across `person`, `vehicle`, `building`, `flooded_area`), 4 pre/post satellite flood zones, 5 facilities, 7 roads (`open`/`blocked`), 3 rescue resource types, and 10 surveyed `groundTruth` checkpoints.
- **Verification:** ES module import check and pinhole accuracy verification (`4.61 m` mean positional error, `PASS` `<= 10 m`).

---

## Part 2 — Pure-Logic Geospatial, Priority, Export & Validation Modules
- **Status:** Completed
- **Files Created:** `js/geo.js`, `js/priority.js`, `js/export.js`, `js/validate.js`
- **Key Features:**
  - `js/geo.js`: `bboxCenter`, `pixelToGround` (nadir pinhole model), `georeferenceFrame`, `haversineMeters`, `meanPositionalError`, `nearestFacility`.
  - `js/priority.js`: `damageScore`, `accessScore`, `zonePriority`, `rankZones` (with explainable `reasons[]`), and greedy resource-bounded `buildFallbackPlan`.
  - `js/export.js`: `toGeoJSON` (`FeatureCollection` in `[lon, lat]` order), `toCSV` (RFC-style escaping + formula-injection guard for `=`, `+`, `-`, `@`), `downloadFile`.
  - `js/validate.js`: `validateAgentRequest` enforcing plain-object shape, allowed `AGENT_NAMES`, and UTF-8 JSON size `<= MAX_REQUEST_BYTES`.
- **Verification:** ES module functional check across all 4 modules passed (`4.61 m` mean error, `Z1` top-ranked, bounded resource allocation).

---

## Part 3 — Zero-Dependency Unit Test Suites
- **Status:** Completed
- **Files Created:** `tests/geo.test.js`, `tests/priority.test.js`, `tests/export.test.js`, `tests/validate.test.js`
- **Files Modified:** `package.json` (`"test": "node --test"` for cross-platform Node 22 discovery)
- **Key Features:** Deterministic `node:test` + `node:assert/strict` coverage for pinhole georeferencing, heading rotation, haversine accuracy, priority weighting, resource bounds, GeoJSON/CSV formatting, CSV injection protection, and request validation.
- **Verification:** `npm --script-shell=powershell test` (`node --test`) passed **29 / 29 tests** across 17 suites.

---

## Part 4 — Hardened Serverless Proxy & Security Headers
- **Status:** Completed
- **Files Created:** `api/gemini.js`, `vercel.json`
- **Key Features:**
  - `api/gemini.js`: POST-only guard (`405` + `Allow: POST`), `validateAgentRequest` (`400`/`413`), best-effort per-IP in-memory rate limit (30 req/min, `429`), `GEMINI_API_KEY` check (`503`), server-side `SYSTEM_PROMPTS`, `<mission_data>` prompt-injection delimiters, `AbortController` timeout (`15 s`), strict JSON parsing, `Cache-Control: no-store`, and sanitised `502` errors.
  - `vercel.json`: `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- **Verification:** `node --check api/gemini.js` passed, HTTP status smoke checks passed, and `npm --script-shell=powershell test` passed **29 / 29 tests**.

---

## Part 5 — 5-Agent Chain Orchestrator & Deterministic Fallback
- **Status:** Completed
- **Files Created:** `js/agents.js`, `tests/agents.test.js`
- **Key Features:**
  - `buildCompactContext` strips raw frames/bboxes into a token-efficient mission summary.
  - `runAgentChain` chains `interpreter -> damage -> spatial -> prioritiser -> planner` sequentially, validates payloads, enforces `AGENT_TIMEOUT_MS`, caches the latest run via `getLastResult()`, and switches the full run to deterministic `'rules'` mode on any failure.
- **Verification:** `npm --script-shell=powershell test` passed **34 / 34 tests** across 5 test files (18 suites).

---

## Part 6 — Semantic, WCAG AA-Compliant Command-Centre UI
- **Status:** Completed
- **Files Created:** `index.html`, `style.css`
- **Key Features:**
  - Semantic HTML5 landmarks (`header`, `nav`, `main`, `section`, `footer`), skip link, ordered headings, `aria-live="polite"` status banner, accessible tables (`<caption>`, `<th scope="col">`), and `>= 44×44 px` controls.
  - Command-centre design tokens (`:root`), responsive desktop/mobile grids, contained `.table-wrap` scrolling, `:focus-visible` 3px outline, and `@media (prefers-reduced-motion: reduce)`.
- **Verification:** Static check confirmed zero inline `<script>` tags and zero inline `style="..."` attributes.

---

## Part 7 — Procedural Canvas Player, Tactical Map, DOM UI & Entry Wiring
- **Status:** Completed
- **Files Created:** `js/video.js`, `js/map.js`, `js/ui.js`, `js/main.js`
- **Files Modified:** `index.html`, `style.css`, `js/config.js`, `js/validate.js`, `api/_utils.js`, `api/gemini.js`
- **Key Features:**
  - `js/video.js`: procedural HTML5 Canvas aerial flood renderer with `CLASS_COLORS` bounding boxes, telemetry HUD, `~1 fps` playback respecting `prefers-reduced-motion`, keyboard shortcuts (`ArrowLeft`, `ArrowRight`, `Space`), and dynamic `aria-label`.
  - `js/ui.js`: strict `textContent`/`createElement` rendering (zero `innerHTML`) for KPIs, stepper, agent cards, interactive response plan rows, detections table, accuracy panel, mode badge, and status banner.
  - `js/main.js`: wires georeferencing, accuracy evaluation, video controls, map layers, 5-agent chain, GeoJSON/CSV exports, and Gemini Vision photo upload + synthetic JPEG sample generator (zero binary media files in Git).
- **Verification:** `node --check` passed on all `.js` files; zero binary media files; `npm --script-shell=powershell test` passed.

---

## Architecture & Faculty Review Refactor — NavIC, Open-Source Leaflet & Gemini 3.8 Flash
- **Status:** Completed
- **Files Deleted:** `api/config.js`, `api/route.js`, `api/elevation.js`, `tests/google.test.js`
- **Files Created:** `tests/navic-route.test.js`
- **Files Modified:** `.env.example`, `vercel.json`, `api/gemini.js`, `index.html`, `js/config.js`, `js/data.js`, `js/geo.js`, `js/validate.js`, `js/video.js`, `js/map.js`, `js/ui.js`, `js/main.js`, `tests/validate.test.js`
- **Key Features:**
  - Removed all paid Google Maps / Routes / Elevation API dependencies and endpoints.
  - Added Indian **NavIC (IRNSS)** telemetry (`constellation: 'NavIC (IRNSS)'`, `bands: 'L5 + S-band'`, `satellitesTracked: 7`, `hdop: 0.9`) to all 6 frames, preserved in `georeferenceFrame`, rendered on the UAV canvas HUD and Accuracy panel.
  - Restored open-source **Leaflet 1.9.4** + **OpenStreetMap** / **OpenTopoMap** layer switcher with `BHUVAN_WMS_CONFIG` ISRO Bhuvan readiness hook and strict DOM-built popups.
  - Implemented in-browser `computeLocalRoute` (Haversine distance, 20 km/h ETA, and blocked-road corridor check).
  - Updated default Gemini model to `gemini-3.8-flash` (overridable via `GEMINI_MODEL`).
- **Verification:** `node --check` passed on all `.js` files in `js/` and `api/`; zero Google Maps API references; zero binary media files (26 workspace files, `174.5 KB` total); `npm --script-shell=powershell test` passed **39 / 39 tests** across 6 test files (23 suites).

---

## Part 8 — README.md & Final QA Audit
- **Status:** Completed
- **Files Created:** `README.md`
- **Files Modified:** `PROJECT_CHANGELOG.md`, `GarudaOps-Project-Blueprint.md`
- **Key Features:**
  - Authored `README.md` covering all 14 blueprint sections from the verified codebase (problem & users, feature mapping, architecture, 5-agent chain + fallback, NavIC pinhole georeferencing & `4.61 m` mean error, security checklist, testing summary, WCAG AA accessibility, zero-dependency stack, setup/deploy, limitations, and ISRO Bhuvan / Jetson / OSRM next steps).
  - Completed §15 QA audit: verified `vercel.json` CSP includes `style-src 'self' 'unsafe-inline' https://unpkg.com`, zero `TODO` / `console.log` / `innerHTML` / `eval` / `new Function` / hardcoded secrets, and zero binary media files.
- **Verification:** `node --check` passed on all `.js` files in `js/` and `api/`; `npm --script-shell=powershell test` (`node --test`) passed **39 / 39 tests** across 23 suites; total repo size `< 200 KB` (well under 10 MB limit).

---

## Project Rename — DrishtiOps to GarudaOps
- **Status:** Completed
- **Files Verified / Updated:** `package.json` (`"name": "garudaops"`), `index.html` (`<title>`, `<h1>`, meta description), `README.md`, `PROJECT_CHANGELOG.md`, `js/*.js`, `api/*.js`, `tests/*.js`
- **Key Changes:** Ensured consistent `GarudaOps` / `garudaops` branding across all application code, config, tests, and documentation (preserving `DrishtiOps-Project-Blueprint.md` as reference).
- **Verification:** `node --check` passed on all `.js` files in `js/` and `api/`; `node --test` passed **39 / 39 tests** across 23 suites.

---

## Part 9 — Vercel Production Deployment & Gemini Model Fix
- **Status:** Completed
- **Files Created:** `.vercelignore`
- **Files Modified:** `api/gemini.js`, `.env.example`, `README.md`, `PROJECT_CHANGELOG.md`
- **Key Changes:**
  - Updated `DEFAULT_MODEL` in `api/gemini.js` and `.env.example` to `gemini-3-flash-preview` after verifying available Flash models for the project API key.
  - Added `.vercelignore` to exclude `.env`, `.env.local`, `.git/`, and `node_modules/` from deployments.
  - Synced `GEMINI_API_KEY` and `GEMINI_MODEL` to Vercel Production, Preview, and Development environments.
  - Deployed to Vercel production (`https://prompt-wars-roan.vercel.app`).
- **Verification:** Live `POST /api/gemini` on Vercel returned `200` with valid Gemini JSON, root `/` returned `200 OK` with full CSP and security headers, and `node --test` passed **39 / 39 tests**.
