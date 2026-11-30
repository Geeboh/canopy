import test from 'node:test';
import assert from 'node:assert/strict';
import { ompCapabilities } from '../src/adapters/omp.ts';
import type { Project } from '../src/contracts.ts';
import { disconnectRuntimeWorker, observeRuntimeWorker, runtimeWorkerId } from '../src/source-runtime.ts';

function project(): Project {
  return {
    id: 'project:worker-runtime',
    name: 'Worker runtime fixture',
    sourceMode: 'unobserved',
    sourceLabel: 'unobserved',
    items: [],
  };
}

test('runtime worker lifecycle is stable, replay-safe, and unknown on disconnect', () => {
  const observed = project();
  const running = observeRuntimeWorker(observed, 'session:one', 'OMP agent', 'running');
  assert.equal(running.changed, true);
  assert.equal(running.worker.id, runtimeWorkerId(observed.id, 'session:one'));
  assert.equal(running.worker.state, 'running');
  assert.equal(running.worker.source, 'observed');

  const replay = observeRuntimeWorker(observed, 'session:one', 'OMP agent', 'running');
  assert.equal(replay.changed, false);
  assert.equal(replay.worker.id, running.worker.id);
  assert.equal(observed.workers?.length, 1);

  const idle = observeRuntimeWorker(observed, 'session:one', 'OMP agent', 'idle');
  assert.equal(idle.changed, true);
  assert.equal(idle.worker.id, running.worker.id);
  assert.equal(idle.worker.state, 'idle');

  const disconnected = disconnectRuntimeWorker(observed, 'session:one');
  assert.equal(disconnected.changed, true);
  assert.equal(disconnected.worker?.id, running.worker.id);
  assert.equal(disconnected.worker?.state, 'unknown');
  assert.equal(disconnected.worker?.source, 'unavailable');
  assert.equal(disconnected.worker?.itemId, null);
  assert.equal(disconnected.worker?.reportedUsage, null);

  const replayDisconnect = disconnectRuntimeWorker(observed, 'session:one');
  assert.equal(replayDisconnect.changed, false);
  assert.equal(replayDisconnect.worker?.state, 'unknown');

  const absent = disconnectRuntimeWorker(project(), 'session:missing');
  assert.equal(absent.changed, false);
  assert.equal(absent.worker, null);
});

test('worker lifecycle does not create task or usage observations', () => {
  const observed = project();
  observeRuntimeWorker(observed, 'session:one', 'OMP agent', 'running');
  assert.equal(observed.sourceMode, 'unobserved');
  assert.deepEqual(observed.items, []);
  assert.equal(observed.workers?.[0]?.itemId, null);
  assert.equal(observed.workers?.[0]?.reportedUsage, null);
});

test('worker capability requires the installed live bridge and lifecycle handlers', () => {
  const missingBridge = ompCapabilities(false, true).find(capability => capability.id === 'omp.worker-observation');
  const missingHandlers = ompCapabilities(true, false).find(capability => capability.id === 'omp.worker-observation');
  const available = ompCapabilities(true, true).find(capability => capability.id === 'omp.worker-observation');
  assert.equal(missingBridge?.state, 'unsupported');
  assert.equal(missingHandlers?.state, 'unsupported');
  assert.equal(available?.state, 'available');
});
