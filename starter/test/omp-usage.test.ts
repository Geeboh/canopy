import test from 'node:test';
import assert from 'node:assert/strict';
import { ompCapabilities, parseOmpMessageUsage } from '../src/adapters/omp.ts';
import type { Project } from '../src/contracts.ts';
import { disconnectRuntimeWorker, observeRuntimeWorker, runtimeWorkerId } from '../src/source-runtime.ts';

const project = (): Project => ({
  id: 'project:usage',
  name: 'Usage fixture',
  sourceMode: 'unobserved',
  sourceLabel: 'unobserved',
  items: [],
});

const event = (usage: unknown = { input: 12, output: 7 }): unknown => ({
  type: 'message_end',
  message: {
    role: 'assistant',
    responseId: 'response-1',
    timestamp: Date.parse('2026-01-01T00:00:00.000Z'),
    duration: 1000,
    usage,
  },
});

test('OMP message usage keeps verified tokens, null billing, and stable receipt identity', () => {
  const first = parseOmpMessageUsage(event(), 'session:one', '2026-01-01T00:01:00.000Z');
  const duplicate = parseOmpMessageUsage(event(), 'session:one', '2026-01-01T00:02:00.000Z');
  assert.ok(first);
  assert.deepEqual(first, {
    receiptId: first.receiptId,
    sourceId: 'omp:session:session:one',
    observedAt: '2026-01-01T00:01:00.000Z',
    periodStart: '2026-01-01T00:00:00.000Z',
    periodEnd: '2026-01-01T00:00:01.000Z',
    tokensIn: 12,
    tokensOut: 7,
    cost: null,
    currency: null,
    coverage: 'partial',
  });
  assert.equal(duplicate?.receiptId, first.receiptId);
});

test('OMP usage parser drops absent, malformed, and non-assistant usage', () => {
  assert.equal(parseOmpMessageUsage({ message: { role: 'assistant' } }, 'session:one'), null);
  assert.equal(parseOmpMessageUsage(event({ input: '12', output: 7 }), 'session:one'), null);
  assert.equal(parseOmpMessageUsage({ message: { role: 'user', usage: { input: 12, output: 7 }, timestamp: 1 } }, 'session:one'), null);
});

test('usage stays on stable runtime worker, deduplicates, and clears on unknown disconnect', () => {
  const observed = project();
  const usage = parseOmpMessageUsage(event(), 'session:one', '2026-01-01T00:01:00.000Z');
  assert.ok(usage);
  const running = observeRuntimeWorker(observed, 'session:one', 'OMP agent', 'running', usage);
  assert.equal(running.worker.id, runtimeWorkerId(observed.id, 'session:one'));
  assert.equal(running.worker.reportedUsage?.receiptId, usage.receiptId);
  const duplicate = observeRuntimeWorker(observed, 'session:one', 'OMP agent', 'running', usage);
  assert.equal(duplicate.changed, false);
  const idle = observeRuntimeWorker(observed, 'session:one', 'OMP agent', 'idle');
  assert.equal(idle.worker.reportedUsage?.receiptId, usage.receiptId);
  assert.equal(observed.sourceMode, 'unobserved');
  const disconnected = disconnectRuntimeWorker(observed, 'session:one');
  assert.equal(disconnected.worker?.state, 'unknown');
  assert.equal(disconnected.worker?.reportedUsage, null);
  const late = observeRuntimeWorker(observed, 'session:one', 'OMP agent', 'running', usage);
  assert.equal(late.changed, false);
  assert.equal(late.worker.state, 'unknown');
});

test('usage capability is available only when live handlers are installed', () => {
  assert.equal(ompCapabilities(true, true, false).find(capability => capability.id === 'omp.usage-observation')?.state, 'unsupported');
  assert.equal(ompCapabilities(true, true, true).find(capability => capability.id === 'omp.usage-observation')?.state, 'available');
  assert.equal(ompCapabilities(true, false, true).find(capability => capability.id === 'omp.usage-observation')?.state, 'unsupported');
});
