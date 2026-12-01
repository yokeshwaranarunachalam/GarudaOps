/**
 * @file export.test.js
 * @description Unit tests for GeoJSON and CSV export builders including escaping and
 *              spreadsheet formula-injection protection.
 * @module tests/export
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { toCSV, toGeoJSON } from '../js/export.js';

describe('export.js', () => {
  const sampleDetections = [
    {
      id: 'F1-D1',
      cls: 'person',
      bbox: [10, 20, 30, 40],
      lat: 13.0745,
      lon: 80.271,
      timestamp: '2026-12-01T08:15:00Z',
      frameId: 'F1',
      damage: 'none',
    },
    {
      id: 'F1-D2',
      cls: 'vehicle',
      bbox: [100, 150, 80, 50],
      lat: 13.0748,
      lon: 80.2714,
      timestamp: '2026-12-01T08:15:00Z',
      frameId: 'F1',
      damage: 'major',
    },
  ];

  describe('toGeoJSON', () => {
    it('returns a valid FeatureCollection with [lon, lat] Point geometry and properties', () => {
      const geojson = toGeoJSON(sampleDetections);
      const roundTripped = JSON.parse(JSON.stringify(geojson));

      assert.equal(roundTripped.type, 'FeatureCollection');
      assert.equal(roundTripped.features.length, sampleDetections.length);

      for (let i = 0; i < sampleDetections.length; i += 1) {
        const src = sampleDetections[i];
        const feat = roundTripped.features[i];
        assert.equal(feat.type, 'Feature');
        assert.equal(feat.geometry.type, 'Point');
        assert.deepEqual(feat.geometry.coordinates, [src.lon, src.lat]);
        assert.equal(feat.properties.id, src.id);
        assert.equal(feat.properties.class, src.cls);
        assert.deepEqual(feat.properties.bbox, src.bbox);
        assert.equal(feat.properties.timestamp, src.timestamp);
        assert.equal(feat.properties.frameId, src.frameId);
        assert.equal(feat.properties.damage, src.damage);
      }
    });
  });

  describe('toCSV', () => {
    it('emits the exact header and 1 + N rows for standard detections', () => {
      const csv = toCSV(sampleDetections);
      const lines = csv.split('\n');
      assert.equal(lines[0], 'id,class,x,y,w,h,lat,lon,timestamp,frame_id,damage');
      assert.equal(lines.length, 1 + sampleDetections.length);
      assert.ok(lines[1].startsWith('F1-D1,person,10,20,30,40,13.0745,80.271,'));
    });

    it('properly escapes fields containing commas, double quotes and newlines', () => {
      const tricky = [
        {
          id: 'ID,1',
          cls: 'building',
          bbox: [1, 2, 3, 4],
          lat: 13.08,
          lon: 80.27,
          timestamp: 'line1\nline2',
          frameId: 'F"1"',
          damage: 'minor',
        },
      ];
      const csv = toCSV(tricky);
      assert.ok(csv.includes('"ID,1"'));
      assert.ok(csv.includes('"line1\nline2"'));
      assert.ok(csv.includes('"F""1"""'));
    });

    it('prefixes cells starting with =, +, -, or @ with a single quote', () => {
      const injectionRows = [
        { ...sampleDetections[0], id: '=CMD()' },
        { ...sampleDetections[0], id: '+SUM(A1:A2)' },
        { ...sampleDetections[0], id: '-1+1' },
        { ...sampleDetections[0], id: '@HYPERLINK' },
      ];
      const lines = toCSV(injectionRows).split('\n').slice(1);
      assert.ok(lines[0].startsWith("'=CMD(),"));
      assert.ok(lines[1].startsWith("'+SUM(A1:A2),"));
      assert.ok(lines[2].startsWith("'-1+1,"));
      assert.ok(lines[3].startsWith("'@HYPERLINK,"));
    });
  });
});
