import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { CanopyApp } from '../src/app.ts';
import { EventJournal } from '../src/journal.ts';
import { observeRuntimeWorker, observePiTasks, runtimeWorkerId } from '../src/source-runtime.ts';
import { DomainError, type Project } from '../src/contracts.ts';

const project: Project = {
  id: 'project:source-runtime',
  name: 'Source runtime fixture',
  sourceMode: 'unobserved',
  sourceLabel: 'unobserved',
  items: [],
  sourceOrigins: {},
};

function snapshot(taskCreatedAt = '2026-01-01T00:00:00.000Z', lastUpdatedAt = '2026-01-01T00:01:00.000Z'): unknown {
  return {
    version: 1,
    widgetId: 'pi-tasks',
    reason: 'task_mutation',
    state: {
      tasks: {
        T1: {
          id: 'T1', title: 'Observed task', objective: 'Observe one task', status: 'done', priority: 'normal', progress: 100,
          planSteps: [{
            id: 'S1', taskId: 'T1', text: 'Observe task', expectedOutput: 'Task is observed', status: 'done',
            decompositionStatus: 'atomic', granularityCheck: { isAtomic: true, reason: 'one action', canBeDoneInOneAgentAction: true, hasSingleObservableOutput: true, hasSingleVerificationMethod: true, hasNoHiddenSubtasks: true },
            childStepIds: [], depth: 0, evidenceIds: ['E1'], criterionIds: ['AC1'], evidenceRequired: true, allowedActions: [], planQuality: { score: 100, issues: [] },
          }],
          acceptanceCriteria: [{ id: 'AC1', text: 'Task is observed', status: 'satisfied', evidenceIds: ['E1'] }],
          evidence: [{ id: 'E1', taskId: 'T1', type: 'test', level: 'unit_test', summary: 'Observed result', passed: true, references: ['artifact'], quality: { source: 'test', reproducible: true, verifier: 'tool', command: 'node test', artifactRefs: ['artifact'], observedOutput: 'passed' }, createdAt: '2026-01-01T00:00:00.000Z' }],
          decisions: [], blockers: [], dependencies: [], tags: [], linkedFiles: [], linkedCommits: [], confidence: 100, createdAt: taskCreatedAt, updatedAt: '2026-01-01T00:01:00.000Z', warnings: [],
        },
      },
      warnings: [],
      lastUpdatedAt,
    },
  };
}

test('source runtime binds one registered project and persists current observation metadata', async (t) => {
  const observedProject = structuredClone(project);
  const observed = observePiTasks(observedProject, 'session:one', snapshot(), '2026-01-01T00:02:00.000Z');
  assert.equal(observed.items.length, 2);
  const runtime = observeRuntimeWorker(observedProject, 'session:runtime', 'OMP agent', 'running');
  assert.equal(runtime.changed, true);
  assert.equal(runtime.worker.id, runtimeWorkerId(observedProject.id, 'session:runtime'));
  assert.equal(observedProject.workers?.some(worker => worker.id === runtime.worker.id), true);
  assert.equal(observedProject.sources?.[0]?.state, 'current');
  assert.equal(observedProject.sources?.[0]?.sessionId, 'session:one');
  assert.equal(observedProject.sources?.[0]?.sourceTime, '2026-01-01T00:01:00.000Z');
  assert.equal(observedProject.sourceOrigins?.['session:one']?.T1, 'pi-tasks:T1:2026-01-01T00:00:00.000Z');
  const duplicate = observePiTasks(observedProject, 'session:one', snapshot(), '2026-01-01T00:03:00.000Z');
  assert.equal(duplicate.changed, false);
  const newer = observePiTasks(observedProject, 'session:one', snapshot('2026-01-01T00:00:00.000Z', '2026-01-01T00:02:00.000Z'), '2026-01-01T00:04:00.000Z');
  assert.equal(observedProject.workers?.some(worker => worker.id === runtime.worker.id), true);
  assert.equal(observedProject.sources?.find(source => source.sessionId === 'session:one')?.sourceTime, '2026-01-01T00:02:00.000Z');
  const second = observePiTasks(observedProject, 'session:two', snapshot(), '2026-01-01T00:03:00.000Z');
  assert.equal(second.items[0]?.id, observed.items[0]?.id);
  assert.equal(observedProject.sources?.length, 2);
  assert.throws(() => observePiTasks(observedProject, 'session:one', snapshot('2026-01-02T00:00:00.000Z')), error => error instanceof DomainError && error.code === 'source_origin_changed');
  assert.throws(() => observePiTasks(observedProject, 'session:one', snapshot('2026-01-01T00:00:00.000Z', '2026-01-01T00:01:00.000Z')), error => error instanceof DomainError && error.code === 'stale_source');
  const independent = observePiTasks(observedProject, 'session:three', snapshot('2026-01-02T00:00:00.000Z'), '2026-01-02T00:01:00.000Z');
  assert.notEqual(independent.items[0]?.id, observed.items[0]?.id);
  assert.equal(observedProject.sources?.length, 3);
  const folder = await mkdtemp(path.join(os.tmpdir(), 'canopy-source-persist-'));
  const database = path.join(folder, 'canopy.sqlite');
  t.after(async () => { await rm(folder, { recursive: true, force: true }); });
  const firstJournal = new EventJournal(database);
  const firstApp = new CanopyApp(firstJournal, { mode: 'live' });
  firstApp.imports.registered.push(observedProject);
  firstApp.commit('source.observed', { revision: observed.revision }, observedProject.id);
  firstJournal.close();
  const secondJournal = new EventJournal(database);
  const secondApp = new CanopyApp(secondJournal, { mode: 'live' });
  const restored = secondApp.projects().find(candidate => candidate.id === observedProject.id);
  assert.equal(restored?.sourceMode, 'live');
  assert.equal(restored?.sources?.[0]?.state, 'stale');
  secondJournal.close();
});
