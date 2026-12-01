/**
 * @file data.js
 * @description Sample multi-temporal, multisource disaster survey mission over Chennai Sector 4.
 *              Includes UAV frames with detections, satellite pre/post flood zones, facilities,
 *              road status, rescue resources and survey ground-truth checkpoints.
 * @module data
 */

/**
 * @typedef {Object} Detection
 * @property {string} id                                              Unique detection identifier (e.g. 'F1-D1')
 * @property {'person'|'vehicle'|'building'|'flooded_area'} cls       Detected object class
 * @property {[number, number, number, number]} bbox                  Pixel bounding box [x, y, w, h]
 * @property {'none'|'minor'|'major'|'destroyed'} damage              Observed structural or flood impact level
 * @property {string} zoneId                                          Identifier of the flood zone containing this detection
 */

/**
 * @typedef {Object} NavicTelemetry
 * @property {string} constellation      Navigation constellation ('NavIC (IRNSS)')
 * @property {string} bands              RF signal bands ('L5 + S-band')
 * @property {number} satellitesTracked  Active NavIC SVs locked
 * @property {number} hdop               Horizontal dilution of precision
 */

/**
 * @typedef {Object} Frame
 * @property {string} id                Frame identifier (e.g. 'F1')
 * @property {string} timestamp         ISO 8601 capture timestamp
 * @property {number} lat               UAV NavIC latitude in WGS84 degrees
 * @property {number} lon               UAV NavIC longitude in WGS84 degrees
 * @property {number} altitudeM         Flight altitude above ground level in metres
 * @property {number} headingDeg        UAV heading in degrees clockwise from north (0–359)
 * @property {number} focalPx           Calibrated camera focal length in pixels
 * @property {number} width             Frame width in pixels
 * @property {number} height            Frame height in pixels
 * @property {NavicTelemetry} navic     Indian NavIC (IRNSS) positioning metadata
 * @property {Detection[]} detections   Object detections observed in this frame
 */

/**
 * @typedef {Object} FloodZone
 * @property {string} id                Zone identifier (e.g. 'Z1')
 * @property {string} name              Human-readable locality name
 * @property {number} lat               Zone centroid latitude in WGS84 degrees
 * @property {number} lon               Zone centroid longitude in WGS84 degrees
 * @property {number} floodedPrePct     Pre-event satellite flooded area percentage (0–100)
 * @property {number} floodedPostPct    Post-event satellite flooded area percentage (0–100)
 */

/**
 * @typedef {Object} Facility
 * @property {string} id                    Facility identifier
 * @property {'hospital'|'shelter'} type    Facility category
 * @property {string} name                  Facility name
 * @property {number} lat                   Latitude in WGS84 degrees
 * @property {number} lon                   Longitude in WGS84 degrees
 * @property {number} capacity              Bed or evacuee capacity
 */

/**
 * @typedef {Object} Road
 * @property {string} id                    Road segment identifier
 * @property {string} name                  Street or corridor name
 * @property {[number, number][]} coords    Polyline coordinates [[lat, lon], ...]
 * @property {'open'|'blocked'} status      Current passability status
 */

/**
 * @typedef {Object} Resource
 * @property {string} id                                                Resource unit group identifier
 * @property {'rescue_boat'|'medical_team'|'supply_truck'} type         Deployable asset type
 * @property {number} count                                             Available unit count
 * @property {number} baseLat                                           Staging base latitude in WGS84 degrees
 * @property {number} baseLon                                           Staging base longitude in WGS84 degrees
 */

/**
 * @typedef {Object} GroundTruthPoint
 * @property {string} detectionId   Matching detection ID
 * @property {number} lat           Surveyed ground-truth latitude in WGS84 degrees
 * @property {number} lon           Surveyed ground-truth longitude in WGS84 degrees
 */

/**
 * @typedef {Object} Mission
 * @property {string} id                        Mission code
 * @property {string} name                      Mission display title
 * @property {Frame[]} frames                   Ordered UAV survey frames
 * @property {FloodZone[]} zones                Affected flood assessment zones
 * @property {Facility[]} facilities            Nearby hospitals and relief shelters
 * @property {Road[]} roads                     Key arterial and access roads
 * @property {Resource[]} resources             Available emergency response resources
 * @property {GroundTruthPoint[]} groundTruth   Field-verified reference coordinates
 */

/** @type {Mission} */
export const MISSION = Object.freeze({
  id: 'CHN-FLOOD-2026-12-01',
  name: 'Chennai Flood Survey — Sector 4',

  frames: [
    {
      id: 'F1',
      timestamp: '2026-12-01T08:15:00Z',
      lat: 13.0745,
      lon: 80.2710,
      altitudeM: 95,
      headingDeg: 25,
      focalPx: 800,
      width: 960,
      height: 540,
      navic: { constellation: 'NavIC (IRNSS)', bands: 'L5 + S-band', satellitesTracked: 7, hdop: 0.9 },
      detections: [
        { id: 'F1-D1', cls: 'person', bbox: [210, 180, 32, 46], damage: 'none', zoneId: 'Z1' },
        { id: 'F1-D2', cls: 'person', bbox: [265, 195, 28, 42], damage: 'none', zoneId: 'Z1' },
        { id: 'F1-D3', cls: 'vehicle', bbox: [490, 290, 96, 58], damage: 'major', zoneId: 'Z1' },
        { id: 'F1-D4', cls: 'building', bbox: [140, 120, 180, 140], damage: 'major', zoneId: 'Z1' },
        { id: 'F1-D5', cls: 'flooded_area', bbox: [420, 240, 340, 210], damage: 'destroyed', zoneId: 'Z1' },
      ],
    },
    {
      id: 'F2',
      timestamp: '2026-12-01T08:16:30Z',
      lat: 13.0755,
      lon: 80.2685,
      altitudeM: 100,
      headingDeg: 90,
      focalPx: 800,
      width: 960,
      height: 540,
      navic: { constellation: 'NavIC (IRNSS)', bands: 'L5 + S-band', satellitesTracked: 7, hdop: 0.9 },
      detections: [
        { id: 'F2-D1', cls: 'person', bbox: [340, 220, 30, 44], damage: 'none', zoneId: 'Z1' },
        { id: 'F2-D2', cls: 'person', bbox: [385, 230, 28, 40], damage: 'none', zoneId: 'Z1' },
        { id: 'F2-D3', cls: 'building', bbox: [560, 110, 160, 125], damage: 'destroyed', zoneId: 'Z1' },
        { id: 'F2-D4', cls: 'vehicle', bbox: [180, 330, 105, 62], damage: 'minor', zoneId: 'Z3' },
        { id: 'F2-D5', cls: 'flooded_area', bbox: [280, 190, 320, 230], damage: 'major', zoneId: 'Z1' },
      ],
    },
    {
      id: 'F3',
      timestamp: '2026-12-01T08:18:00Z',
      lat: 13.0835,
      lon: 80.2735,
      altitudeM: 90,
      headingDeg: 145,
      focalPx: 800,
      width: 960,
      height: 540,
      navic: { constellation: 'NavIC (IRNSS)', bands: 'L5 + S-band', satellitesTracked: 7, hdop: 0.9 },
      detections: [
        { id: 'F3-D1', cls: 'person', bbox: [410, 175, 30, 44], damage: 'none', zoneId: 'Z2' },
        { id: 'F3-D2', cls: 'person', bbox: [455, 190, 28, 42], damage: 'none', zoneId: 'Z2' },
        { id: 'F3-D3', cls: 'vehicle', bbox: [220, 285, 110, 64], damage: 'major', zoneId: 'Z2' },
        { id: 'F3-D4', cls: 'building', bbox: [590, 140, 175, 130], damage: 'major', zoneId: 'Z2' },
        { id: 'F3-D5', cls: 'building', bbox: [110, 95, 155, 120], damage: 'minor', zoneId: 'Z2' },
        { id: 'F3-D6', cls: 'flooded_area', bbox: [240, 240, 360, 220], damage: 'major', zoneId: 'Z2' },
      ],
    },
    {
      id: 'F4',
      timestamp: '2026-12-01T08:19:30Z',
      lat: 13.0850,
      lon: 80.2690,
      altitudeM: 110,
      headingDeg: 210,
      focalPx: 800,
      width: 960,
      height: 540,
      navic: { constellation: 'NavIC (IRNSS)', bands: 'L5 + S-band', satellitesTracked: 7, hdop: 0.9 },
      detections: [
        { id: 'F4-D1', cls: 'person', bbox: [520, 260, 30, 44], damage: 'none', zoneId: 'Z2' },
        { id: 'F4-D2', cls: 'vehicle', bbox: [310, 210, 92, 56], damage: 'destroyed', zoneId: 'Z2' },
        { id: 'F4-D3', cls: 'building', bbox: [630, 150, 165, 125], damage: 'minor', zoneId: 'Z4' },
        { id: 'F4-D4', cls: 'vehicle', bbox: [160, 340, 98, 58], damage: 'minor', zoneId: 'Z4' },
        { id: 'F4-D5', cls: 'flooded_area', bbox: [350, 200, 310, 210], damage: 'minor', zoneId: 'Z2' },
      ],
    },
    {
      id: 'F5',
      timestamp: '2026-12-01T08:21:00Z',
      lat: 13.0775,
      lon: 80.2620,
      altitudeM: 85,
      headingDeg: 300,
      focalPx: 800,
      width: 960,
      height: 540,
      navic: { constellation: 'NavIC (IRNSS)', bands: 'L5 + S-band', satellitesTracked: 7, hdop: 0.9 },
      detections: [
        { id: 'F5-D1', cls: 'person', bbox: [295, 205, 32, 46], damage: 'none', zoneId: 'Z3' },
        { id: 'F5-D2', cls: 'vehicle', bbox: [480, 310, 102, 60], damage: 'major', zoneId: 'Z3' },
        { id: 'F5-D3', cls: 'building', bbox: [135, 130, 170, 135], damage: 'minor', zoneId: 'Z3' },
        { id: 'F5-D4', cls: 'building', bbox: [660, 180, 160, 120], damage: 'none', zoneId: 'Z3' },
        { id: 'F5-D5', cls: 'flooded_area', bbox: [310, 235, 290, 195], damage: 'minor', zoneId: 'Z3' },
      ],
    },
    {
      id: 'F6',
      timestamp: '2026-12-01T08:22:30Z',
      lat: 13.0870,
      lon: 80.2640,
      altitudeM: 105,
      headingDeg: 0,
      focalPx: 800,
      width: 960,
      height: 540,
      navic: { constellation: 'NavIC (IRNSS)', bands: 'L5 + S-band', satellitesTracked: 7, hdop: 0.9 },
      detections: [
        { id: 'F6-D1', cls: 'vehicle', bbox: [410, 240, 94, 56], damage: 'minor', zoneId: 'Z4' },
        { id: 'F6-D2', cls: 'building', bbox: [200, 140, 185, 140], damage: 'none', zoneId: 'Z4' },
        { id: 'F6-D3', cls: 'building', bbox: [620, 160, 170, 130], damage: 'minor', zoneId: 'Z4' },
        { id: 'F6-D4', cls: 'flooded_area', bbox: [360, 280, 260, 170], damage: 'minor', zoneId: 'Z4' },
      ],
    },
  ],

  zones: [
    {
      id: 'Z1',
      name: 'Chintadripet Lowland',
      lat: 13.0745,
      lon: 80.2710,
      floodedPrePct: 12,
      floodedPostPct: 78,
    },
    {
      id: 'Z2',
      name: 'Periamet Rail Colony',
      lat: 13.0835,
      lon: 80.2735,
      floodedPrePct: 8,
      floodedPostPct: 64,
    },
    {
      id: 'Z3',
      name: 'Egmore South Canal',
      lat: 13.0775,
      lon: 80.2620,
      floodedPrePct: 6,
      floodedPostPct: 52,
    },
    {
      id: 'Z4',
      name: 'Vepery High Road',
      lat: 13.0870,
      lon: 80.2640,
      floodedPrePct: 4,
      floodedPostPct: 31,
    },
  ],

  facilities: [
    {
      id: 'FAC-1',
      type: 'hospital',
      name: 'Rajiv Gandhi Govt General Hospital',
      lat: 13.0818,
      lon: 80.2768,
      capacity: 450,
    },
    {
      id: 'FAC-2',
      type: 'hospital',
      name: 'Egmore Govt Maternity Hospital',
      lat: 13.0762,
      lon: 80.2588,
      capacity: 220,
    },
    {
      id: 'FAC-3',
      type: 'shelter',
      name: 'Ripon Building Relief Camp',
      lat: 13.0826,
      lon: 80.2715,
      capacity: 350,
    },
    {
      id: 'FAC-4',
      type: 'shelter',
      name: 'May Day Park Community Shelter',
      lat: 13.0732,
      lon: 80.2742,
      capacity: 280,
    },
    {
      id: 'FAC-5',
      type: 'shelter',
      name: 'Vepery Corporation School Shelter',
      lat: 13.0882,
      lon: 80.2615,
      capacity: 200,
    },
  ],

  roads: [
    {
      id: 'R1',
      name: 'Arunachalam St (Chintadripet)',
      coords: [
        [13.0736, 80.2696],
        [13.0745, 80.2710],
        [13.0754, 80.2724],
      ],
      status: 'blocked',
    },
    {
      id: 'R2',
      name: 'Swami Sivananda Salai',
      coords: [
        [13.0728, 80.2722],
        [13.0741, 80.2728],
        [13.0756, 80.2735],
      ],
      status: 'blocked',
    },
    {
      id: 'R3',
      name: 'Sydenhams Rd (Periamet)',
      coords: [
        [13.0824, 80.2726],
        [13.0835, 80.2735],
        [13.0846, 80.2744],
      ],
      status: 'blocked',
    },
    {
      id: 'R4',
      name: 'EVR Periyar Salai',
      coords: [
        [13.0825, 80.2705],
        [13.0833, 80.2732],
        [13.0842, 80.2760],
      ],
      status: 'open',
    },
    {
      id: 'R5',
      name: 'Pantheon Rd (Egmore)',
      coords: [
        [13.0764, 80.2606],
        [13.0775, 80.2620],
        [13.0788, 80.2634],
      ],
      status: 'open',
    },
    {
      id: 'R6',
      name: 'Whannels Rd (Egmore Canal)',
      coords: [
        [13.0760, 80.2626],
        [13.0771, 80.2636],
        [13.0782, 80.2646],
      ],
      status: 'blocked',
    },
    {
      id: 'R7',
      name: 'Ritherdon Rd (Vepery)',
      coords: [
        [13.0858, 80.2628],
        [13.0870, 80.2640],
        [13.0882, 80.2652],
      ],
      status: 'open',
    },
  ],

  resources: [
    {
      id: 'RES-1',
      type: 'rescue_boat',
      count: 4,
      baseLat: 13.0795,
      baseLon: 80.2750,
    },
    {
      id: 'RES-2',
      type: 'medical_team',
      count: 3,
      baseLat: 13.0818,
      baseLon: 80.2768,
    },
    {
      id: 'RES-3',
      type: 'supply_truck',
      count: 5,
      baseLat: 13.0826,
      baseLon: 80.2715,
    },
  ],

  // Reference checkpoints offset by ~3.8–5.0 m from the pinhole model projection (mean ~4.6 m)
  groundTruth: [
    { detectionId: 'F1-D1', lat: 13.0747098, lon: 80.2707983 },
    { detectionId: 'F1-D3', lat: 13.0744013, lon: 80.2710681 },
    { detectionId: 'F2-D1', lat: 13.0756772, lon: 80.2685101 },
    { detectionId: 'F2-D3', lat: 13.0752916, lon: 80.2685801 },
    { detectionId: 'F3-D1', lat: 13.0834939, lon: 80.2736298 },
    { detectionId: 'F3-D4', lat: 13.0832922, lon: 80.2733893 },
    { detectionId: 'F4-D2', lat: 13.0849161, lon: 80.2690808 },
    { detectionId: 'F5-D1', lat: 13.0773588, lon: 80.2618548 },
    { detectionId: 'F5-D2', lat: 13.0775501, lon: 80.2621019 },
    { detectionId: 'F6-D1', lat: 13.0869709, lon: 80.2640007 },
  ],
});
