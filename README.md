# GarudaOps

**Agentic AI-Powered Disaster Assessment & Emergency Response System**

- **Live Deployment:** https://prompt-wars-roan.vercel.app
- **Survey Sector:** Chennai Flood Survey — Sector 4 (`CHN-FLOOD-2026-12-01`, ~2 km × 2 km around `13.08° N, 80.27° E`)

---

## 1. Problem & Target Users

During urban floods and cyclones, emergency control rooms (**NDRF / SDRF** teams and **municipal disaster response cells**) receive fragmented inputs—UAV video frames, satellite inundation percentages, and blocked road reports—without a fast, explainable way to georeference detections and dispatch limited rescue assets.

**GarudaOps** bridges this gap with a zero-dependency, edge-friendly command-centre dashboard that turns UAV detections + Indian **NavIC (IRNSS)** telemetry + multi-temporal satellite flood data into an auditable, prioritised response plan.

---

## 2. Problem → Feature Mapping

| Requirement | Feature in GarudaOps | Implementation |
|---|---|---|
| Multimodal, multisource, multi-temporal data | UAV frames + NavIC telemetry + pre/post satellite flood zones + roads, hospitals, shelters, resources | `js/data.js` |
| Object & impact detection | Per-frame bounding boxes (`person`, `vehicle`, `building`, `flooded_area`) + optional Gemini Vision upload | `js/data.js`, `js/video.js`, `js/main.js` |
| Damage assessment | Damage Analyst agent + deterministic `damageScore()` | `js/priority.js`, `api/gemini.js` |
| Georeferencing with NavIC, heading & intrinsics | Nadir pinhole camera model (`pixelToGround`, `georeferenceFrame`) | `js/geo.js` |
| Spatial reasoning (facilities, roads, access) | Spatial Reasoner agent + `nearestFacility()` + `computeLocalRoute()` | `js/geo.js`, `js/priority.js` |
| Cooperating AI agents | Sequential 5-agent chain (`interpreter` → `damage` → `spatial` → `prioritiser` → `planner`) | `js/agents.js`, `api/gemini.js` |
| Explainable response plan | Ranked priorities (`P1`/`P2`/`P3`) with reasons, bounded resource allocations & route notes | `js/ui.js`, `js/priority.js` |
| Annotated video & open-source map | Procedural HTML5 Canvas player + Leaflet (`OpenStreetMap` / `OpenTopoMap`) | `js/video.js`, `js/map.js` |
| Standardised records export | RFC 7946 `GeoJSON` + formula-safe `CSV` downloads | `js/export.js` |
| Positional accuracy verification (`<= 10 m`) | Haversine checkpoint table, mean error (`4.61 m`) & `PASS`/`FAIL` badge | `js/geo.js`, `js/ui.js` |

---

## 3. Architecture

```text
┌──────────────────────────── Browser (Frontend) ────────────────────────────┐
│ index.html + style.css                                                     │
│   main.js ──► data.js    (Chennai Sector 4 mission + NavIC telemetry)      │
│      │    ──► geo.js     (pixelToGround, haversine, accuracy, local route) │
│      │    ──► priority.js(damage/access scoring + greedy fallback plan)    │
│      │    ──► export.js  (GeoJSON, formula-safe CSV)                       │
│      │    ──► video.js   (procedural UAV canvas + NavIC HUD)               │
│      │    ──► map.js     (Leaflet + OSM/OpenTopoMap + Bhuvan WMS hook)     │
│      │    ──► ui.js      (strict textContent / createElement DOM renderer) │
│      └────► agents.js ── POST /api/gemini ──┐                              │
│                 │ (error/timeout/no key → priority.js offline rules mode)  │
└─────────────────┼──────────────────────────────────────────────────────────┘
                  ▼
┌──────────────── Vercel Serverless (Node 18+ Backend) ──────────────────────┐
│ api/gemini.js                                                              │
│   POST-only → validateAgentRequest / validateVisionRequest → rate limit    │
│   → server-side system prompt + <mission_data> guard → Gemini API          │
│   → strict JSON parse → { result } or sanitised { error }                  │
│   GEMINI_API_KEY / GEMINI_MODEL (default: gemini-3-flash-preview)          │
└────────────────────────────────────────────────────────────────────────────┘
```

**UI Pipeline:** `Detect → Georeference → Analyse → Prioritise → Plan`

---

## 4. Agentic AI Chain Design

| Agent | Input | Output Schema | Deterministic Rules Fallback |
|---|---|---|---|
| **1. Interpreter** | Compact zone counts & flood percentages | `{ summary, zones: [{ zoneId, people, vehicles, buildings, flooded, notes }] }` | Summarises counts per zone from `detSummary` |
| **2. Damage Analyst** | Context + Interpreter summary | `{ zones: [{ zoneId, level: 'low'\|'medium'\|'severe', evidence }] }` | Maps `damageScore` + satellite flood delta to severity |
| **3. Spatial Reasoner** | Context + prior outputs | `{ zones: [{ zoneId, accessible, nearestFacility, distanceM, routeNote }] }` | `accessScore()` + `nearestFacility()` Haversine check |
| **4. Prioritiser** | Context + prior outputs | `{ ranking: [{ zoneId, rank, score, reasons }] }` | `rankZones()` weighted (`0.5` people, `0.3` damage, `0.2` access) |
| **5. Response Planner** | Context + all 4 prior outputs | `{ plan: [{ zoneId, rank, resources, reason, routeNote }], summary }` | `buildFallbackPlan()` greedy bounded allocation (boats on blocked roads) |

Additionally, `api/gemini.js` supports `agent: 'vision'` for multimodal aerial JPEG/PNG bounding-box detection (`<= 4 MB`), and `js/main.js` includes a 1-click synthetic sample photo generator so Vision can be tested with zero binary images committed to Git.

---

## 5. Georeferencing Method & Accuracy

Each UAV frame carries **Indian NavIC (IRNSS)** positioning telemetry (`L5 + S-band`, `7` satellites tracked, `HDOP 0.9`). Detection bounding-box centres `(u, v)` are projected to WGS84 ground coordinates using a flat-ground nadir pinhole camera model:

```text
dxCam = (u - W / 2) * altitudeM / focalPx
dyCam = (H / 2 - v) * altitudeM / focalPx
θ     = headingDeg * π / 180
east  =  dxCam * cos(θ) + dyCam * sin(θ)
north = -dxCam * sin(θ) + dyCam * cos(θ)
lat   = frame.lat + north / 111320
lon   = frame.lon + east  / (111320 * cos(frame.lat * π / 180))
```

- **Target threshold:** `<= 10.0 m` (`ACCURACY_TARGET_M` in `js/config.js`)
- **Measured mean error across 10 ground-truth checkpoints:** **`4.61 m`** (`3.76 m` min / `4.97 m` max) → **PASS**

---

## 6. Security Measures

- `GEMINI_API_KEY` and `GEMINI_MODEL` read exclusively from `process.env` (`.env` is gitignored; `.env.example` provides the template).
- `api/gemini.js` enforces `POST`-only (`405` + `Allow: POST`), `Cache-Control: no-store`, payload validation (`400`/`413`), and best-effort per-IP rate limiting (`30 req/min`, `429`).
- Server-side `SYSTEM_PROMPTS` only; client payloads are wrapped in `<mission_data>` delimiters with an explicit prompt-injection guard instruction.
- Upstream timeouts (`15 s` `AbortController`), non-2xx responses, and malformed JSON return generic `{ error: 'AI unavailable' }` (`502`/`503`) with zero stack traces or keys leaked.
- Strict DOM updates via `textContent` and `createElement` only — zero `innerHTML`, `eval`, `new Function`, or inline event handlers.
- CSV export (`js/export.js`) escapes quotes/commas/newlines and prefixes cells starting with `=`, `+`, `-`, or `@` with `'` against spreadsheet formula injection.
- Leaflet 1.9.4 CDN assets use Subresource Integrity (`integrity` + `crossorigin=""`).
- `vercel.json` enforces `Content-Security-Policy` (`style-src 'self' 'unsafe-inline' https://unpkg.com`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy`.

---

## 7. Testing

All tests use Node's built-in `node:test` and `node:assert/strict` with zero third-party test runners:

- `tests/geo.test.js` — pinhole projection, heading rotation, haversine distance, mean positional error (`<= 10 m`), nearest facility lookup.
- `tests/priority.test.js` — damage/access scoring, priority weighting, explainable reasons, bounded greedy fallback allocation.
- `tests/export.test.js` — GeoJSON `[lon, lat]` `FeatureCollection`, CSV headers, escaping, formula-injection prefixing.
- `tests/validate.test.js` — request shape, allowed agents, `MAX_REQUEST_BYTES` limits, `isValidLatLng`, and `validateVisionRequest`.
- `tests/agents.test.js` — sequential 5-agent chaining, step callbacks, HTTP 500 & network-error fallback to rules mode, `getLastResult()` caching.
- `tests/navic-route.test.js` — NavIC metadata preservation and in-browser `computeLocalRoute` distance/ETA/corridor blockage.

Latest run (`node --test`): **39 / 39 tests passed** across **23 suites** (`0` failed, `0` skipped).

---

## 8. Accessibility (WCAG AA)

- Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<section aria-labelledby>`, `<footer>`), single `<h1>`, ordered headings, and skip link to `#main`.
- High-contrast command-centre palette (`>= 4.5:1`), `:focus-visible` 3 px focus ring (`#ffb703`), and `>= 44×44 px` touch targets on all buttons.
- `role="status" aria-live="polite"` banners for assessment progress, routing, and Vision status.
- Procedural UAV `<canvas>` (`role="img"`, `tabindex="0"`) updates `aria-label` per frame and supports `ArrowLeft` / `ArrowRight` / `Space` controls.
- `@media (prefers-reduced-motion: reduce)` disables auto-play and CSS animations/transitions.
- Data tables include `<caption>`, `<th scope="col">`, and contained horizontal scrolling.

---

## 9. Tech Stack & Rationale

- **Frontend:** Vanilla HTML5, CSS3, ES Modules (`js/`), and open-source **Leaflet 1.9.4** + **OpenStreetMap / OpenTopoMap** (zero paid map or routing APIs).
- **Backend:** Single Vercel serverless function (`api/gemini.js`) running on Node 18+ with native `fetch`.
- **AI:** Google Gemini API (`gemini-3-flash-preview` default, configurable via `GEMINI_MODEL`, with automatic offline rules fallback).
- **Dependencies:** **Zero npm dependencies** (`node_modules` not required), keeping the entire repository lightweight (`< 200 KB`) and edge-ready.

---

## 10. Local Setup & Vercel Deployment

### Local Development
```bash
# 1. Run unit tests (Node 18+)
npm test

# 2. Configure environment variables for AI mode (optional; app runs in rules mode without a key)
cp .env.example .env
# Edit .env and set GEMINI_API_KEY=...

# 3. Start local server with /api/gemini
npx vercel dev
```

### Deploy to Vercel
1. Push the repository to a public GitHub repository (ensure `.env` is not committed).
2. In Vercel: **Add New Project** → import the repository → Framework Preset: **Other** → Deploy.
3. Under **Settings → Environment Variables**, add `GEMINI_API_KEY` (and optionally `GEMINI_MODEL=gemini-3-flash-preview`), then **Redeploy**.

---

## 11. Limitations & Next Steps

### Limitations
- UAV detections and NavIC telemetry in `js/data.js` are simulated survey data for Chennai Sector 4.
- Pinhole georeferencing assumes flat terrain at take-off elevation.
- Rate limiting in `api/gemini.js` is in-memory and best-effort across serverless cold starts.

### Next Steps
- **Edge Inference:** Run YOLOv8 / RT-DETR on NVIDIA Jetson Orin Nano for live UAV frame detections.
- **ISRO Bhuvan & SAR:** Wire `BHUVAN_WMS_CONFIG` in `js/map.js` to live ISRO Bhuvan WMS and EOS-04 / NISAR SAR flood-extent tiles.
- **Open-Source Road Routing:** Connect `computeLocalRoute` to a self-hosted OSRM instance with live flood-closure barriers.
