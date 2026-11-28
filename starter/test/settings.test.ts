import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, SettingsStore, type ResetSelection, type ScopeId } from '../src/settings.ts';
import { DomainError } from '../src/contracts.ts';

const conflict = (error: unknown) => error instanceof DomainError && error.code === 'revision_conflict' && error.status === 409;
const patch = (store: SettingsStore, scope: ScopeId, changes: Record<string, unknown>) => store.patch(scope, store.read(scope).revision, changes);
const reset = (store: SettingsStore, scope: ScopeId, selection: ResetSelection) => {
  const preview = store.previewReset([{ scope, expectedRevision: store.read(scope).revision, selection }]);
  return store.applyReset(preview.previewId);
};

test('false and zero are explicit project overrides, not absent values', () => {
  const store = new SettingsStore();
  patch(store, 'project:a', { 'wbs.showDone': false, 'wbs.defaultDepth': 0 });
  patch(store, 'global', { 'wbs.showDone': true, 'wbs.defaultDepth': 7 });
  const project = store.read('project:a');
  assert.equal(project.effective['wbs.showDone'], false);
  assert.equal(project.effective['wbs.defaultDepth'], 0);
  assert.equal(project.provenance['wbs.showDone'], 'project:a');
  assert.equal(project.provenance['wbs.defaultDepth'], 'project:a');
  assert.equal(store.read('project:b').effective['wbs.defaultDepth'], 7);
});

test('field restore deletes the override so later global changes propagate', () => {
  const store = new SettingsStore();
  patch(store, 'global', { 'appearance.density': 'comfortable' });
  patch(store, 'project:a', { 'appearance.density': 'comfortable', 'wbs.showDone': false });
  patch(store, 'global', { 'appearance.density': 'compact' });
  assert.equal(store.read('project:a').effective['appearance.density'], 'comfortable', 'an equal-value override still has independent ownership');
  reset(store, 'project:a', { kind: 'field', key: 'appearance.density' });
  assert.equal(Object.hasOwn(store.read('project:a').overrides, 'appearance.density'), false);
  assert.equal(store.read('project:a').effective['appearance.density'], 'compact');
  patch(store, 'global', { 'appearance.density': 'comfortable' });
  assert.equal(store.read('project:a').effective['appearance.density'], 'comfortable');
  assert.equal(store.read('project:a').provenance['appearance.density'], 'global');
  assert.equal(store.read('project:a').effective['wbs.showDone'], false);
});

test('section restore removes only that section and follows subsequent global defaults', () => {
  const store = new SettingsStore();
  patch(store, 'project:a', { 'appearance.theme': 'light', 'appearance.density': 'compact', 'wbs.defaultDepth': 0 });
  reset(store, 'project:a', { kind: 'section', section: 'appearance' });
  assert.deepEqual(store.read('project:a').overrides, { 'wbs.defaultDepth': 0 });
  patch(store, 'global', { 'appearance.theme': 'system', 'appearance.density': 'compact', 'wbs.defaultDepth': 4 });
  const project = store.read('project:a');
  assert.equal(project.effective['appearance.theme'], 'system');
  assert.equal(project.effective['appearance.density'], 'compact');
  assert.equal(project.effective['wbs.defaultDepth'], 0);
});

test('whole-project restore inherits configured global defaults and preserves other projects', () => {
  const store = new SettingsStore();
  patch(store, 'global', { 'appearance.theme': 'light', 'wbs.showDone': false });
  patch(store, 'project:a', { 'appearance.theme': 'dark', 'wbs.defaultDepth': 0 });
  patch(store, 'project:b', { 'appearance.density': 'compact' });
  const globalBefore = store.read('global');
  const otherBefore = store.read('project:b');
  const result = reset(store, 'project:a', { kind: 'all' });
  assert.deepEqual(result.capturedScopes, ['project:a']);
  assert.deepEqual(store.read('project:a').overrides, {});
  assert.equal(store.read('project:a').effective['appearance.theme'], 'light');
  assert.equal(store.read('project:a').effective['wbs.showDone'], false);
  assert.deepEqual(store.read('global'), globalBefore);
  assert.deepEqual(store.read('project:b'), otherBefore);
  patch(store, 'global', { 'appearance.theme': 'system' });
  assert.equal(store.read('project:a').effective['appearance.theme'], 'system');
  assert.equal(Object.hasOwn(result, 'resetGlobalConfiguration'), false);
});

test('resetting all ordinary global preferences has no full-configuration or setup-reset signal', () => {
  const store = new SettingsStore();
  patch(store, 'global', { 'appearance.theme': 'light', 'notifications.enabled': false });
  patch(store, 'project:a', { 'wbs.defaultDepth': 0 });
  const otherBefore = store.read('project:a').overrides;
  const result = reset(store, 'global', { kind: 'all' });
  assert.deepEqual(store.read('global').overrides, {});
  assert.deepEqual(store.read('global').effective, DEFAULTS);
  assert.deepEqual(store.read('project:a').overrides, otherBefore);
  assert.equal(Object.hasOwn(result, 'resetGlobalConfiguration'), false);
  assert.equal(Object.hasOwn(result, 'setup'), false);
});

test('a stale target rejects an entire multi-project reset without partial changes', () => {
  const store = new SettingsStore();
  patch(store, 'project:a', { 'wbs.showDone': false });
  patch(store, 'project:b', { 'wbs.defaultDepth': 0 });
  const preview = store.previewReset(['project:a', 'project:b'].map(scope => ({
    scope: scope as ScopeId, expectedRevision: store.read(scope as ScopeId).revision, selection: { kind: 'all' as const },
  })));
  patch(store, 'project:b', { 'appearance.theme': 'light' });
  const beforeAttempt = store.exportState();
  assert.throws(() => store.applyReset(preview.previewId), conflict);
  assert.deepEqual(store.exportState(), beforeAttempt);
});

test('a reset preview becomes stale when its inherited global defaults change', () => {
  const store = new SettingsStore();
  patch(store, 'project:a', { 'appearance.density': 'compact' });
  const preview = store.previewReset([{ scope: 'project:a', expectedRevision: store.read('project:a').revision, selection: { kind: 'all' } }]);
  patch(store, 'global', { 'appearance.density': 'compact' });
  const beforeAttempt = store.exportState();
  assert.throws(() => store.applyReset(preview.previewId), conflict);
  assert.deepEqual(store.exportState(), beforeAttempt);
  const fresh = store.previewReset([{ scope: 'project:a', expectedRevision: store.read('project:a').revision, selection: { kind: 'all' } }]);
  assert.notEqual(fresh.configurationHash, preview.configurationHash);
  store.applyReset(fresh.previewId);
  assert.equal(store.read('project:a').provenance['appearance.density'], 'global');
});

test('bulk reset scope is captured at preview; projects added later remain untouched', () => {
  const store = new SettingsStore();
  patch(store, 'project:a', { 'appearance.density': 'compact' });
  const preview = store.previewReset([{ scope: 'project:a', expectedRevision: store.read('project:a').revision, selection: { kind: 'all' } }]);
  patch(store, 'project:later', { 'wbs.showDone': false });
  const laterBefore = store.read('project:later');
  const receipt = store.applyReset(preview.previewId);
  assert.deepEqual(receipt.capturedScopes, ['project:a']);
  assert.deepEqual(store.read('project:later'), laterBefore);
  assert.deepEqual(store.read('project:a').overrides, {});
});

test('undo restores override ownership, not a frozen copy of effective global defaults', () => {
  const store = new SettingsStore();
  patch(store, 'project:a', { 'appearance.density': 'compact', 'wbs.showDone': false });
  const originalOverrides = store.read('project:a').overrides;
  const receipt = reset(store, 'project:a', { kind: 'all' });
  patch(store, 'global', { 'wbs.defaultDepth': 6 });
  const undone = store.undo(receipt.undoId);
  assert.deepEqual(undone.restoredScopes, ['project:a']);
  assert.deepEqual(store.read('project:a').overrides, originalOverrides);
  assert.equal(store.read('project:a').effective['wbs.defaultDepth'], 6);
  assert.equal(store.read('project:a').provenance['wbs.defaultDepth'], 'global');
  assert.throws(() => store.undo(receipt.undoId), (error: unknown) => error instanceof DomainError && error.code === 'missing_undo');
});

test('undo is atomic and refuses to overwrite edits made after a multi-scope reset', () => {
  const store = new SettingsStore();
  patch(store, 'project:a', { 'wbs.showDone': false });
  patch(store, 'project:b', { 'wbs.defaultDepth': 0 });
  const preview = store.previewReset(['project:a', 'project:b'].map(scope => ({
    scope: scope as ScopeId, expectedRevision: store.read(scope as ScopeId).revision, selection: { kind: 'all' as const },
  })));
  const receipt = store.applyReset(preview.previewId);
  patch(store, 'project:b', { 'appearance.theme': 'light' });
  const beforeAttempt = store.exportState();
  assert.throws(() => store.undo(receipt.undoId), conflict);
  assert.deepEqual(store.exportState(), beforeAttempt);
});

test('settings edits can reject stale inherited revisions and validate atomically', () => {
  const store = new SettingsStore();
  const draft = store.read('project:a');
  patch(store, 'global', { 'appearance.theme': 'light' });
  assert.throws(() => store.patch('project:a', draft.revision, { 'wbs.showDone': false }, draft.globalRevision), conflict);
  const beforeAttempt = store.exportState();
  assert.throws(() => patch(store, 'project:a', { 'wbs.showDone': false, 'wbs.defaultDepth': -1 }),
    (error: unknown) => error instanceof DomainError && error.code === 'invalid_setting');
  assert.deepEqual(store.exportState(), beforeAttempt);
});
