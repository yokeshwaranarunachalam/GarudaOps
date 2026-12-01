/**
 * @file agents.test.js
 * @description Unit tests for the 5-agent orchestrator, chaining, rules fallback and caching.
 * @module tests/agents
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { AGENT_NAMES, MAX_REQUEST_BYTES } from '../js/config.js';
import { MISSION } from '../js/data.js';
import { georeferenceFrame } from '../js/geo.js';
import {
  buildCompactContext,
  getLastResult,
  runAgentChain,
} from '../js/agents.js';

describe('agents.js', () => {
  const geoDets = MISSION.frames.flatMap(georeferenceFrame);
  const compactContext = buildCompactContext(MISSION, geoDets);

  it('buildCompactContext omits raw frames/bboxes and fits well within MAX_REQUEST_BYTES', () => {
    assert.equal(compactContext.frames, undefined);
    assert.equal(compactContext.zones.length, MISSION.zones.length);
    const bytes = new TextEncoder().encode(JSON.stringify(compactContext)).length;
    assert.ok(bytes < MAX_REQUEST_BYTES / 4, `compact context was ${bytes} bytes`);
  });

  it('completes the 5-agent AI chain and emits running/done steps in order', async () => {
    const steps = [];
    const mockFetch = async (_url, init) => {
      const { agent } = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ result: { agent, status: 'ok' } }),
      };
    };

    const res = await runAgentChain(
      compactContext,
      (step, status) => steps.push([step, status]),
      mockFetch,
    );

    assert.equal(res.mode, 'ai');
    assert.deepEqual(Object.keys(res.outputs), [...AGENT_NAMES]);

    const expectedSteps = AGENT_NAMES.flatMap((name) => [
      [name, 'running'],
      [name, 'done'],
    ]);
    assert.deepEqual(steps, expectedSteps);
    assert.deepEqual(getLastResult(), res);
  });

  it('passes all prior agent outputs sequentially to each subsequent agent', async () => {
    const capturedPayloads = [];
    const mockFetch = async (_url, init) => {
      const parsed = JSON.parse(init.body);
      capturedPayloads.push(parsed);
      return {
        ok: true,
        status: 200,
        json: async () => ({ result: { from: parsed.agent } }),
      };
    };

    await runAgentChain(compactContext, undefined, mockFetch);

    assert.equal(capturedPayloads.length, AGENT_NAMES.length);
    for (let i = 0; i < AGENT_NAMES.length; i += 1) {
      const { agent, data } = capturedPayloads[i];
      assert.equal(agent, AGENT_NAMES[i]);
      const expectedKeys = AGENT_NAMES.slice(0, i);
      assert.deepEqual(Object.keys(data.previousOutputs), expectedKeys);
      for (const prev of expectedKeys) {
        assert.deepEqual(data.previousOutputs[prev], { from: prev });
      }
    }
  });

  it('switches to rules fallback when the 2nd agent returns HTTP 500', async () => {
    const steps = [];
    let callCount = 0;
    const mockFetch = async () => {
      callCount += 1;
      if (callCount === 2) {
        return { ok: false, status: 500, json: async () => ({ error: 'AI unavailable' }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ result: { summary: 'ok' } }),
      };
    };

    const res = await runAgentChain(
      compactContext,
      (step, status) => steps.push([step, status]),
      mockFetch,
    );

    assert.equal(callCount, 2);
    assert.equal(res.mode, 'rules');
    assert.deepEqual(Object.keys(res.outputs), [...AGENT_NAMES]);
    assert.ok(Array.isArray(res.outputs.prioritiser.ranking));
    assert.ok(Array.isArray(res.outputs.planner.plan));
    assert.ok(steps.some(([s, st]) => s === 'damage' && st === 'fallback'));
    assert.ok(steps.some(([s, st]) => s === 'planner' && st === 'fallback'));
    assert.deepEqual(getLastResult(), res);
  });

  it('falls back cleanly without throwing when fetch rejects with a network error', async () => {
    const steps = [];
    const failingFetch = async () => {
      throw new Error('Network error');
    };

    const res = await runAgentChain(
      compactContext,
      (step, status) => steps.push([step, status]),
      failingFetch,
    );

    assert.equal(res.mode, 'rules');
    assert.deepEqual(Object.keys(res.outputs), [...AGENT_NAMES]);
    assert.equal(res.outputs.prioritiser.ranking[0].zoneId, 'Z1');
    assert.deepEqual(
      steps.filter(([, st]) => st === 'fallback').map(([s]) => s),
      [...AGENT_NAMES],
    );
    assert.deepEqual(getLastResult(), res);
  });
});
