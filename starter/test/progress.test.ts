import test from 'node:test';
import assert from 'node:assert/strict';
import { isVerified, projectSummary, readyItems, rollup } from '../src/progress.ts';
import { DomainError, type WorkItem } from '../src/contracts.ts';

const item = (id: string, overrides: Partial<WorkItem> = {}): WorkItem => ({
  id, displayId: id, projectId: 'p1', parentId: null, title: id, kind: 'step',
  status: 'pending', observation: 'observed', decomposition: 'defined', revision: 1,
  ...overrides,
});
const verified = (id: string, overrides: Partial<WorkItem> = {}): WorkItem => item(id, {
  status: 'done', verification: { state: 'passed', evidenceIds: ['evidence:1'], scopeRevision: 1 },
  ...overrides,
});
const errorCode = (code: string) => (error: unknown) => error instanceof DomainError && error.code === code;

test('known progress counts verified leaves, regardless of optional weight', () => {
  const result = rollup([verified('a', { weight: 100 }), item('b', { weight: 1 })]);
  assert.equal(result.definedLeaves, 2);
  assert.equal(result.verifiedLeaves, 1);
  assert.equal(result.knownScopePercent, 50);
  assert.equal(result.overallPercent, 50);
  assert.equal(result.basis, 'verified-defined-leaves');
  assert.equal(result.acceptedComplete, null);
});

test('completion evidence must be observed, passed, nonempty, and match the current revision', () => {
  assert.equal(isVerified(verified('good')), true);
  const rejected = [
    verified('stale', { revision: 2 }),
    verified('empty', { verification: { state: 'passed', evidenceIds: [], scopeRevision: 1 } }),
    verified('failed', { verification: { state: 'failed', evidenceIds: ['failure'], scopeRevision: 1 } }),
    verified('active', { status: 'active' }),
    verified('unobserved', { observation: 'unobserved' }),
    item('no-evidence', { status: 'done' }),
  ];
  for (const candidate of rejected) assert.equal(isVerified(candidate), false, candidate.id);
  const result = rollup([verified('good'), rejected[0], rejected[1], rejected[2], rejected[5]]);
  assert.equal(result.verifiedLeaves, 1);
  assert.equal(result.doneUnverifiedLeaves, 4);
});

test('parents and milestones do not inflate the leaf denominator or imply accepted completion', () => {
  const result = rollup([
    item('epic', { kind: 'epic', status: 'active' }),
    verified('task', { kind: 'task', parentId: 'epic' }),
    verified('step', { parentId: 'task' }),
    item('milestone', { kind: 'milestone', parentId: 'epic' }),
  ]);
  assert.equal(result.definedLeaves, 1);
  assert.equal(result.verifiedLeaves, 1);
  assert.equal(result.milestoneCount, 1);
  assert.equal(result.scopeGaps, 0);
  assert.equal(result.overallPercent, 100);
  assert.equal(result.allKnownLeavesVerified, true);
  assert.equal(result.acceptedComplete, null, 'unsupported parent acceptance gates remain unknown');
});

test('verified known scope cannot conceal work that still needs decomposition', () => {
  const result = rollup([
    item('epic', { kind: 'epic' }),
    verified('defined', { parentId: 'epic' }),
    item('unplanned', { kind: 'task', parentId: 'epic', decomposition: 'needs-breakdown' }),
  ]);
  assert.equal(result.definedLeaves, 1);
  assert.equal(result.scopeGaps, 1);
  assert.equal(result.knownScopePercent, 100);
  assert.equal(result.overallPercent, null);
  assert.equal(result.allKnownLeavesVerified, true);
  assert.equal(result.acceptedComplete, null);
});

test('unobserved work suppresses overall percentage and imported project progress is null', () => {
  const result = rollup([verified('known'), item('unknown', { observation: 'unobserved' })]);
  assert.equal(result.definedLeaves, 1);
  assert.equal(result.unobservedItems, 1);
  assert.equal(result.knownScopePercent, 100);
  assert.equal(result.overallPercent, null);
  const summary = projectSummary({ id: 'imported', name: 'Imported', sourceMode: 'unobserved', sourceLabel: 'Not indexed', items: [] });
  assert.equal(summary.progress, null);
  assert.equal(summary.observation.state, 'unobserved');
  const empty = rollup([]);
  assert.equal(empty.knownScopePercent, null);
  assert.equal(empty.overallPercent, null);
  assert.equal(empty.allKnownLeavesVerified, false);
});

test('a cancelled ancestor excludes all descendants from active scope and progress', () => {
  const result = rollup([
    item('cancelled-epic', { kind: 'epic', status: 'cancelled' }),
    item('cancelled-task', { kind: 'task', parentId: 'cancelled-epic', decomposition: 'needs-breakdown' }),
    verified('cancelled-step', { parentId: 'cancelled-task' }),
    item('remaining'),
  ]);
  assert.equal(result.definedLeaves, 1);
  assert.equal(result.verifiedLeaves, 0);
  assert.equal(result.scopeGaps, 0);
  assert.equal(result.cancelledLeaves, 1);
  assert.equal(result.overallPercent, 0);
  assert.equal(rollup([
    item('cancelled', { kind: 'task', status: 'cancelled' }),
    verified('child', { parentId: 'cancelled' }),
  ], 'child').definedLeaves, 0, 'a subtree query must retain cancellation inherited from outside that subtree');
});

test('subtree progress uses explicit ancestry, not display-code prefixes or sibling scope', () => {
  const result = rollup([
    item('root', { kind: 'epic' }),
    item('selected', { kind: 'task', parentId: 'root', displayId: 'T3' }),
    verified('child', { parentId: 'selected', displayId: 'UNRELATED' }),
    item('sibling', { parentId: 'root', displayId: 'T3-S9', decomposition: 'needs-breakdown' }),
  ], 'selected');
  assert.equal(result.definedLeaves, 1);
  assert.equal(result.verifiedLeaves, 1);
  assert.equal(result.scopeGaps, 0);
  assert.equal(result.overallPercent, 100);
});

test('malformed or cross-project hierarchy is rejected before reporting progress', () => {
  assert.throws(() => rollup([item('x'), item('x')]), errorCode('duplicate_item'));
  assert.throws(() => rollup([item('x', { parentId: 'missing' })]), errorCode('orphan_item'));
  assert.throws(() => rollup([item('a', { parentId: 'b' }), item('b', { parentId: 'a' })]), errorCode('cyclic_wbs'));
  assert.throws(() => rollup([item('a'), item('b', { projectId: 'p2', parentId: 'a' })]), errorCode('cross_project_parent'));
  assert.throws(() => rollup([item('a')], 'absent'), errorCode('missing_item'));
});

test('next-work eligibility requires an executable leaf with verified prerequisites and eligible ancestors', () => {
  const items = [
    verified('prerequisite'),
    verified('stale-prerequisite', { revision: 2 }),
    item('ready', { dependsOn: ['prerequisite'] }),
    item('stale-dependency', { dependsOn: ['stale-prerequisite'] }),
    item('blocked', { blocker: 'Needs approval' }),
    item('needs-scope', { decomposition: 'needs-breakdown' }),
    item('unknown', { observation: 'unobserved' }),
    item('milestone', { kind: 'milestone' }),
    item('empty-epic', { kind: 'epic' }),
    item('parent', { kind: 'task' }),
    item('child', { parentId: 'parent' }),
    item('blocked-parent', { kind: 'task', status: 'blocked' }),
    item('blocked-child', { parentId: 'blocked-parent' }),
    item('cancelled-parent', { kind: 'task', status: 'cancelled' }),
    item('cancelled-child', { parentId: 'cancelled-parent' }),
  ];
  assert.deepEqual(readyItems(items).map(x => x.id), ['ready', 'child']);
});

test('dangling and cyclic dependencies are invalid rather than eligible', () => {
  assert.throws(() => readyItems([item('dangling', { dependsOn: ['absent'] })]), errorCode('orphan_dependency'));
  assert.throws(() => readyItems([
    item('a', { dependsOn: ['b'] }),
    item('b', { dependsOn: ['a'] }),
  ]), errorCode('cyclic_dependency'));
});

test('authoritative parent gates control accepted completion independently of leaf percentages', () => {
  const child = verified('child', { parentId: 'parent' });
  const base = { kind: 'task' as const, status: 'done' as const, acceptance: {
    state: 'unknown' as const, revision: 1, sourceId: 'source:1', criterionIds: ['criterion:1'], evidenceIds: ['evidence:1'], reasons: [],
  } };
  assert.equal(rollup([item('parent', base), child]).knownScopePercent, 100);
  assert.equal(rollup([item('parent', base), child]).acceptedComplete, null);
  assert.equal(rollup([item('parent', { ...base, acceptance: { ...base.acceptance, state: 'failed' } }), child]).acceptedComplete, false);
  assert.equal(rollup([item('parent', { ...base, acceptance: { ...base.acceptance, state: 'passed' } }), child]).acceptedComplete, true);
});

test('stale authoritative acceptance never falls back to legacy verification', () => {
  const stale = verified('stale', {
    acceptance: { state: 'passed', revision: 2, sourceId: 'source:1', criterionIds: [], evidenceIds: ['old'], reasons: [] },
  });
  assert.equal(isVerified(stale), false);
  assert.equal(rollup([stale]).verifiedLeaves, 0);
  assert.equal(rollup([stale]).acceptedComplete, null);
});

test('authoritative acceptance can omit evidence when its contract requires none', () => {
  const accepted = item('accepted', {
    status: 'done',
    contract: 'no-evidence-required',
    acceptance: { state: 'passed', revision: 1, sourceId: 'source:1', criterionIds: [], evidenceIds: [], reasons: [] },
  });
  assert.equal(isVerified(accepted), true);
  assert.equal(rollup([accepted]).acceptedComplete, true);
});

test('milestone-only and empty scopes never report 100 percent', () => {
  const milestone = item('milestone', { kind: 'milestone' });
  assert.equal(rollup([milestone]).knownScopePercent, null);
  assert.equal(rollup([milestone]).overallPercent, null);
  assert.equal(rollup([milestone]).acceptedComplete, null);
  assert.equal(rollup([]).acceptedComplete, null);
});

test('stale and disconnected source snapshots retain last-known progress', () => {
  const source = {
    sessionId: 'session:1', generation: 'generation:1', revision: 'revision:1',
    state: 'stale' as const, sourceTime: '2026-11-29T10:00:00Z',
    receivedAt: '2026-11-29T10:01:00Z', lastSeenAt: '2026-11-29T10:01:00Z', reason: null,
  };
  const project = {
    id: 'live', name: 'Live', sourceMode: 'live' as const, sourceLabel: 'Live source',
    items: [verified('done')], sources: [source],
  };
  const summary = projectSummary(project);
  assert.equal(summary.observation.state, 'stale');
  assert.equal(summary.progress?.verifiedLeaves, 1);
  assert.equal(projectSummary({ ...project, sources: [{ ...source, state: 'disconnected' as const }] }).observation.state, 'disconnected');
});

test('stale source work is not eligible', () => {
  assert.deepEqual(readyItems([item('stale', { sourceStatus: 'stale' })]), []);
});
