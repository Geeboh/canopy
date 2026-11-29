import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePiTasks } from '../src/adapters/pi-tasks.ts';
import type { WorkItem } from '../src/contracts.ts';
import type { SourceIdentity, TaskSourceProjection } from '../src/source-contracts.ts';

type SourceObject = Record<string, unknown>;

const createdAt = '2026-01-01T00:00:00.000Z';
const updatedAt = '2026-01-01T00:05:00.000Z';
const observedAt = '2026-01-01T00:10:00.000Z';

function identity(taskOrigins: Record<string, string> = { T1: 'origin:T1' }, sessionId = 'session:one'): SourceIdentity {
  return { projectId: 'project:synthetic', sessionId, taskOrigins };
}

function sourceEvidence(id: string, taskId = 'T1', overrides: SourceObject = {}): SourceObject {
  return {
    id,
    taskId,
    type: 'test',
    level: 'unit_test',
    summary: 'synthetic evidence',
    passed: true,
    references: [`artifact:${id}`],
    quality: {
      source: 'synthetic fixture',
      reproducible: true,
      verifier: 'tool',
      artifactRefs: [`artifact:${id}`],
      command: 'node synthetic-check',
      observedOutput: 'passed',
    },
    createdAt: updatedAt,
    ...overrides,
  };
}

function sourceStep(id = 'S1', overrides: SourceObject = {}): SourceObject {
  return {
    id,
    taskId: 'T1',
    text: 'synthetic step',
    expectedOutput: 'synthetic output',
    status: 'done',
    decompositionStatus: 'atomic',
    granularityCheck: {
      isAtomic: true,
      reason: 'synthetic fixture',
      canBeDoneInOneAgentAction: true,
      hasSingleObservableOutput: true,
      hasSingleVerificationMethod: true,
      hasNoHiddenSubtasks: true,
    },
    childStepIds: [],
    depth: 0,
    evidenceIds: ['E1'],
    criterionIds: ['AC1'],
    evidenceRequired: true,
    allowedActions: [],
    planQuality: { score: 100, issues: [] },
    ...overrides,
  };
}

function sourceTask(id = 'T1', overrides: SourceObject = {}): SourceObject {
  return {
    id,
    title: 'synthetic task',
    objective: 'synthetic objective',
    status: 'done',
    priority: 'normal',
    progress: 100,
    planSteps: [sourceStep('S1', { taskId: id })],
    acceptanceCriteria: [{ id: 'AC1', text: 'synthetic criterion', status: 'satisfied', evidenceIds: ['E1'] }],
    evidence: [sourceEvidence('E1', id)],
    decisions: [],
    blockers: [],
    dependencies: [],
    tags: [],
    linkedFiles: [],
    linkedCommits: [],
    confidence: 100,
    createdAt,
    updatedAt,
    warnings: [],
    ...overrides,
  };
}

function snapshot(tasks: Record<string, SourceObject>, state: SourceObject = {}): unknown {
  return {
    version: 1,
    widgetId: 'pi-tasks',
    reason: 'synthetic-state',
    state: {
      tasks,
      warnings: [],
      ...state,
    },
  };
}

function item(projection: TaskSourceProjection, displayId: string, kind: 'task' | 'step'): WorkItem {
  const result = projection.items.find((candidate) => candidate.displayId === displayId && candidate.kind === kind);
  assert.ok(result);
  return result;
}

test('repeated snapshots produce stable opaque IDs and revisions', () => {
  const source = snapshot({ T1: sourceTask() });
  const first = normalizePiTasks(source, identity());
  const second = normalizePiTasks(source, identity());
  assert.deepEqual(first, second);
  assert.match(item(first, 'T1', 'task').id, /^w_[a-f0-9]{64}$/);
  assert.match(item(first, 'S1', 'step').id, /^w_[a-f0-9]{64}$/);
  assert.match(first.criteria[0]?.id ?? '', /^c_[a-f0-9]{64}$/);
  assert.match(first.evidence[0]?.id ?? '', /^e_[a-f0-9]{64}$/);
  assert.equal(Number.isSafeInteger(item(first, 'T1', 'task').revision), true);
  assert.equal(first.revision.length, 64);
});

test('reused raw task labels stay separate while copied origins deduplicate', () => {
  const source = snapshot({ T1: sourceTask() });
  const first = normalizePiTasks(source, identity({ T1: 'origin:first' }, 'session:first'));
  const reused = normalizePiTasks(source, identity({ T1: 'origin:second' }, 'session:second'));
  const copied = normalizePiTasks(source, identity({ T1: 'origin:first' }, 'session:copied'));
  assert.notEqual(item(first, 'T1', 'task').id, item(reused, 'T1', 'task').id);
  assert.equal(item(first, 'T1', 'task').id, item(copied, 'T1', 'task').id);
  assert.equal(first.criteria[0]?.id, copied.criteria[0]?.id);
  assert.equal(first.evidence[0]?.id, copied.evidence[0]?.id);
  assert.notEqual(first.revision, copied.revision);
});

test('missing and wrong-owner evidence fail closed', () => {
  const missing = sourceTask('T1', {
    acceptanceCriteria: [{ id: 'AC1', text: 'synthetic criterion', status: 'satisfied', evidenceIds: ['MISSING'] }],
  });
  assert.throws(() => normalizePiTasks(snapshot({ T1: missing }), identity()));
  const wrongOwner = sourceTask('T1', { evidence: [sourceEvidence('E1', 'T2')] });
  assert.throws(() => normalizePiTasks(snapshot({ T1: wrongOwner }), identity()));
});

test('failed evidence remains in history and valid supersession restores acceptance', () => {
  const failed = sourceEvidence('E1', 'T1', { passed: false, createdAt: '2026-01-01T00:02:00.000Z' });
  const replacement = sourceEvidence('E2', 'T1', {
    createdAt: '2026-01-01T00:03:00.000Z',
    supersedes: ['E1'],
  });
  const unresolved = sourceTask('T1', {
    evidence: [sourceEvidence('E1', 'T1', { passed: false })],
    acceptanceCriteria: [{ id: 'AC1', text: 'synthetic criterion', status: 'failed', evidenceIds: ['E1'] }],
  });
  const unresolvedProjection = normalizePiTasks(snapshot({ T1: unresolved }), identity());
  assert.equal(item(unresolvedProjection, 'T1', 'task').acceptance?.state, 'failed');
  const task = sourceTask('T1', {
    evidence: [failed, replacement],
    acceptanceCriteria: [{ id: 'AC1', text: 'synthetic criterion', status: 'satisfied', evidenceIds: ['E1', 'E2'] }],
    planSteps: [sourceStep('S1', { evidenceIds: ['E1', 'E2'] })],
  });
  const projection = normalizePiTasks(snapshot({ T1: task }), identity());
  const taskItem = item(projection, 'T1', 'task');
  assert.equal(projection.evidence.length, 2);
  assert.equal(projection.evidence[0]?.state, 'failed');
  assert.equal(projection.evidence[1]?.state, 'passed');
  assert.equal(projection.evidence[1]?.supersedes.length, 1);
  assert.equal(taskItem.acceptance?.state, 'passed');
  assert.equal(taskItem.verification?.state, 'passed');
});

test('source done without satisfied parent gates stays unknown', () => {
  const task = sourceTask('T1', {
    acceptanceCriteria: [{ id: 'AC1', text: 'synthetic criterion', status: 'pending', evidenceIds: [] }],
    warnings: ['Forced completion: synthetic source override'],
  });
  const projection = normalizePiTasks(snapshot({ T1: task }), identity());
  const taskItem = item(projection, 'T1', 'task');
  assert.equal(taskItem.status, 'done');
  assert.equal(taskItem.acceptance?.state, 'unknown');
  assert.equal(taskItem.verification?.state, 'unverified');
});

test('explicitly non-required step evidence does not fabricate proof', () => {
  const task = sourceTask('T1', {
    planSteps: [sourceStep('S1', { evidenceIds: [], evidenceRequired: false })],
  });
  const projection = normalizePiTasks(snapshot({ T1: task }), identity());
  const taskItem = item(projection, 'T1', 'task');
  const stepItem = item(projection, 'S1', 'step');
  assert.equal(taskItem.acceptance?.state, 'passed');
  assert.equal(stepItem.acceptance?.state, 'not-required');
  assert.equal(stepItem.verification, undefined);
});

test('empty snapshot is measured empty while malformed envelope is rejected', () => {
  const empty = normalizePiTasks(snapshot({}, { lastUpdatedAt: observedAt }), identity({}));
  assert.deepEqual(empty.items, []);
  assert.deepEqual(empty.criteria, []);
  assert.deepEqual(empty.evidence, []);
  assert.equal(empty.activeItemId, null);
  assert.equal(empty.sourceTime, observedAt);
  assert.throws(() => normalizePiTasks({ version: 1, widgetId: 'pi-tasks', reason: 'synthetic-state', state: { tasks: [] } }, identity({})));
  assert.throws(() => normalizePiTasks({ version: 2, widgetId: 'pi-tasks', reason: 'synthetic-state', state: { tasks: {} } }, identity({})));
});
test('bounded source counts reject instead of truncating scope', () => {
  const tooManyTasks: Record<string, SourceObject> = {};
  for (let index = 0; index <= 10_000; index += 1) tooManyTasks[`T${index}`] = {};
  assert.throws(() => normalizePiTasks(snapshot(tooManyTasks), identity({})));
  const oversized = sourceTask('T1', { title: 'x'.repeat(32_001) });
  assert.throws(() => normalizePiTasks(snapshot({ T1: oversized }), identity()));
});
test('cyclic structured-clone payloads fail closed before normalization', () => {
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  assert.throws(() => normalizePiTasks(snapshot({}, { cycle }), identity({})), /cyclic object/);
});

test('hierarchy and dependency cycles are rejected, and source timestamps are preserved', () => {
  const parentCycle = snapshot({
    T1: sourceTask('T1', { parentId: 'T2', evidence: [sourceEvidence('E1', 'T1')] }),
    T2: sourceTask('T2', { parentId: 'T1', evidence: [sourceEvidence('E1', 'T2')] }),
  });
  assert.throws(() => normalizePiTasks(parentCycle, identity({ T1: 'origin:one', T2: 'origin:two' })));
  const dependencyCycle = snapshot({
    T1: sourceTask('T1', { dependencies: ['T2'], evidence: [sourceEvidence('E1', 'T1')] }),
    T2: sourceTask('T2', { dependencies: ['T1'], evidence: [sourceEvidence('E1', 'T2')] }),
  });
  assert.throws(() => normalizePiTasks(dependencyCycle, identity({ T1: 'origin:one', T2: 'origin:two' })));
  const projection = normalizePiTasks(snapshot({ T1: sourceTask() }, { lastUpdatedAt: observedAt }), identity());
  assert.equal(projection.sourceTime, observedAt);
  assert.throws(() => normalizePiTasks(snapshot({ T1: sourceTask() }, { lastUpdatedAt: 'not-a-timestamp' }), identity()));
});

test('dependencies remain edges and blocker state stays separate from source status', () => {
  const source = snapshot({
    T1: sourceTask('T1', {
      status: 'active',
      dependencies: ['T2'],
      blockers: [{ id: 'B1', taskId: 'T1', reason: 'synthetic blocker', blockedBy: 'dependency', neededToUnblock: 'T2', since: createdAt }],
    }),
    T2: sourceTask('T2', { evidence: [sourceEvidence('E1', 'T2')] }),
  }, { activeTaskId: 'T1' });
  const projection = normalizePiTasks(source, identity({ T1: 'origin:one', T2: 'origin:two' }));
  const first = item(projection, 'T1', 'task');
  assert.equal(first.status, 'active');
  assert.equal(first.dependsOn?.length, 1);
  assert.equal(first.blocker !== undefined, true);
  assert.equal(first.acceptance?.state, 'failed');
  assert.equal(projection.items.some((candidate) => candidate.kind === 'milestone'), false);
});

test('observed workers remain separate from work acceptance', () => {
  const projection = normalizePiTasks(snapshot({ T1: sourceTask() }, { workers: [{ id: 'worker-1', name: 'Worker one', state: 'running', itemId: 'T1' }] }), identity());
  const withoutWorkers = normalizePiTasks(snapshot({ T1: sourceTask() }), identity());
  assert.equal(projection.workers.length, 1);
  assert.equal(projection.workers[0]?.state, 'running');
  assert.equal(projection.workers[0]?.usage, null);
  assert.equal(projection.items.find(item => item.displayId === 'T1')?.acceptance?.state, withoutWorkers.items.find(item => item.displayId === 'T1')?.acceptance?.state);
});
test('metadata-only source changes keep contract revisions but advance projection revision', () => {
  const first = normalizePiTasks(snapshot({ T1: sourceTask() }), identity());
  const second = normalizePiTasks(snapshot({ T1: sourceTask('T1', { tags: ['metadata-only'] }) }, { lastUpdatedAt: observedAt }), identity());
  assert.equal(item(first, 'T1', 'task').revision, item(second, 'T1', 'task').revision);
  assert.notEqual(first.revision, second.revision);
});
