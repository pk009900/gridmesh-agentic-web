import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { GridMeshRuntime } from '../runtime.js';

test('agent-network.json conforms to Open Agentic Web MVP specification', () => {
  const manifest = JSON.parse(readFileSync('./agent-network.json', 'utf8'));
  assert.equal(manifest.protocol, 'worldwide-agentic-web-mvp');
  assert.ok(manifest.networkId && manifest.runtime && manifest.bridge);
  assert.ok(existsSync(manifest.runtime));
  assert.ok(existsSync(manifest.bridge));
  assert.ok(Array.isArray(manifest.agents) && manifest.agents.length >= 3);
});

test('browser runtime executes 3-agent tariff quote, EV booking, and V2G export cleanly', async () => {
  const manifest = JSON.parse(readFileSync('./agent-network.json', 'utf8'));
  const rt = new GridMeshRuntime({ manifest });

  const q = await rt.run('What is the cheapest charging window for 30 kWh?');
  assert.equal(q.mode, 'deterministic-local');
  assert.equal(q.result.quote.recommendedSlot, 'SLOT-11');

  const b = await rt.run('Book 30 kWh EV charging', 'partner-fleet-agent');
  assert.equal(b.result.booking.ok, true);
  assert.equal(b.result.booking.slot.status, 'BOOKED');
  assert.equal(b.result.booking.savingsUsd, 7.5);

  const v = await rt.run('Export 20 kWh V2G peak');
  assert.equal(v.result.ok, true);
  assert.equal(v.result.export.creditUsd, 6.8);
  assert.equal(v.gridState.totalSavingsUsd, 14.3);
});
