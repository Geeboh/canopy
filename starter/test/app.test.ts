import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { CanopyApp } from '../src/app.ts';
import { EventJournal } from '../src/journal.ts';

test('unobserved imports remain unknown across snapshots and commands', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'canopy-app-'));
  const journal = new EventJournal();
  t.after(async () => { journal.close(); await rm(root, { recursive: true, force: true }); });
  const app = new CanopyApp(journal);
  await mkdir(path.join(root, 'project'));
  const base = await app.imports.addRoot(root, 'Local');
  const preview = await app.imports.preview(base.id, 'project');
  const imported = await app.imports.register(preview.previewId);
  const project = app.snapshot().projects.find(p => p.id === imported.id)!;
  assert.equal(project.progress, null);
  assert.equal(project.observation.state, 'unobserved');
  assert.equal(project.metadata?.git, null);
  assert.equal(project.metadata?.fileMetrics?.trackedOrIncludedCount, 0);
  assert.equal(project.metadata?.owner, null);
  for (const name of ['next', 'workers'] as const) {
    const result = app.command(name, { projectId: imported.id }).result as { unobservedProjectIds: string[] };
    assert.deepEqual(result.unobservedProjectIds, [imported.id]);
  }
  const wbs = app.command('wbs', { projectId: imported.id }).result as { projects: { progress: unknown }[] };
  assert.equal(wbs.projects[0].progress, null);
});

test('live workers reach the workers command output', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'canopy-live-workers-'));
  const journal = new EventJournal();
  t.after(async () => { journal.close(); await rm(root, { recursive: true, force: true }); });
  const app = new CanopyApp(journal, { mode: 'live' });
  await mkdir(path.join(root, 'project'));
  const base = await app.imports.addRoot(root, 'Local');
  const preview = await app.imports.preview(base.id, 'project');
  const imported = await app.imports.register(preview.previewId);
  const project = app.imports.registered.find(candidate => candidate.id === imported.id)!;
  project.workers = [{ id: 'worker-1', projectId: project.id, name: 'Observed worker', state: 'running', itemId: null, source: 'observed', fixture: false, reportedUsage: null }];
  const result = app.command('workers', { projectId: project.id }).result as { workers: { id: string }[]; dataSource: string; live: boolean };
  assert.deepEqual(result.workers.map(worker => worker.id), ['worker-1']);
  assert.equal(result.dataSource, 'observed');
  assert.equal(result.live, true);
});

test('project restores and ordinary global preference restores do not restart onboarding', async t => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'canopy-setup-'));
  const journal = new EventJournal();
  t.after(async () => { journal.close(); await rm(folder, { recursive: true, force: true }); });
  const app = new CanopyApp(journal);
  await app.imports.addRoot(folder, 'Projects');
  app.completeSetup(true);
  const before = structuredClone(app.setup);
  const roots = structuredClone(app.imports.roots);
  app.settings.patch('project:tada-demo', 0, { 'wbs.showDone': false });
  app.settings.patch('project:documenter-demo', 0, { 'wbs.defaultDepth': 0 });
  const preview = app.settings.previewReset([
    { scope: 'project:tada-demo', expectedRevision: 1, selection: { kind: 'all' } },
    { scope: 'project:documenter-demo', expectedRevision: 1, selection: { kind: 'all' } },
  ]);
  app.applyReset(preview.previewId);
  assert.deepEqual(app.setup, before);
  assert.deepEqual(app.imports.roots, roots);
  const global = app.settings.previewReset([{ scope: 'global', expectedRevision: 0, selection: { kind: 'all' } }]);
  app.applyReset(global.previewId);
  assert.deepEqual(app.setup, before);
  assert.deepEqual(app.imports.roots, roots);
});

test('global configuration reset preserves projects and history, suspends roots, and persists guarded undo', async t => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'canopy-reset-'));
  const journal = new EventJournal();
  t.after(async () => { journal.close(); await rm(folder, { recursive: true, force: true }); });
  let app = new CanopyApp(journal);
  const root = await app.imports.addRoot(folder, 'Projects');
  const importPreview = await app.imports.preview(root.id, '.');
  await app.imports.register(importPreview.previewId);
  app.completeSetup(false);
  app.settings.patch('global', 0, { 'appearance.density': 'compact' });
  app.settings.patch('project:tada-demo', 0, { 'wbs.defaultDepth': 0 });
  app.commit('setup.fixture', {});
  const registeredBefore = structuredClone(app.imports.registered);
  const preview = app.previewConfigurationReset(app.setup.revision);
  const reset = app.resetConfiguration(preview.previewId);
  app.commit('configuration.reset', reset);
  assert.equal(app.setup.state, 'not-configured');
  assert.equal(app.setup.step, 'base-roots');
  assert.equal(app.imports.roots[0].enabled, false);
  assert.deepEqual(app.imports.registered, registeredBefore);
  assert.equal(app.settings.read('project:tada-demo').effective['wbs.defaultDepth'], 0);
  await assert.rejects(app.imports.browse(root.id, '.'), { code: 'root_disabled' });
  app = new CanopyApp(journal);
  assert.equal(app.setup.state, 'not-configured');
  const internalSettingsUndo = app.configurationUndos.get(reset.undoId)!.settingsUndoId;
  assert.throws(() => app.undoReset(internalSettingsUndo), { code: 'configuration_undo_required' });
  assert(!app.snapshot().undoReceipts.some(u => u.undoId === internalSettingsUndo));
  app.undoConfiguration(reset.undoId);
  assert.equal(app.setup.state, 'ready');
  assert.equal(app.imports.roots[0].enabled, true);
  assert.equal(app.settings.read('global').effective['appearance.density'], 'compact');
  assert.equal(journal.recent().length, 2);
});

test('stale configuration previews and undo cannot overwrite later setup changes', async t => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'canopy-conflict-'));
  const journal = new EventJournal();
  t.after(async () => { journal.close(); await rm(folder, { recursive: true, force: true }); });
  const app = new CanopyApp(journal);
  const root = await app.imports.addRoot(folder, 'Projects');
  app.completeSetup(true);
  const stale = app.previewConfigurationReset(app.setup.revision);
  app.settings.patch('global', 0, { 'wbs.showDone': false });
  assert.throws(() => app.resetConfiguration(stale.previewId), { code: 'revision_conflict' });
  assert.equal(app.imports.roots[0].enabled, true);
  const preview = app.previewConfigurationReset(app.setup.revision);
  const reset = app.resetConfiguration(preview.previewId);
  await app.imports.approveRoot(root.id, app.imports.roots[0].revision);
  assert.throws(() => app.undoConfiguration(reset.undoId), { code: 'revision_conflict' });
});

test('why includes descendant scope; project changes do not leak other project history', t => {
  const journal = new EventJournal(); t.after(() => journal.close());
  const app = new CanopyApp(journal);
  app.commit('work.changed', { marker: 'a' }, 'tada-demo');
  app.commit('work.changed', { marker: 'b' }, 'documenter-demo');
  app.commit('settings.changed', { marker: 'global' });
  const why = app.command('why', { projectId: 'tada-demo', itemId: 'E7' }).result as { reasons: string[] };
  assert(why.reasons.some(reason => reason.includes('scope gap')));
  assert(why.reasons.some(reason => reason.includes('not verified complete')));
  assert.throws(() => app.command('why', { itemId: 'E7' }), { code: 'project_required' });
  assert.throws(() => app.command('tree', { itemId: 'E7' }), { code: 'project_required' });
  const changes = app.command('changes', { projectId: 'tada-demo' }).result as { events: { projectId?: string }[]; includesGlobalEvents: boolean };
  assert.equal(changes.events.length, 1);
  assert.equal(changes.events[0].projectId, 'tada-demo');
  assert.equal(changes.includesGlobalEvents, false);
  assert.throws(() => app.command('fix', {}), { code: 'unsupported' });
  assert.equal((app.command('fix', { dryRun: true }).result as { mutated: boolean }).mutated, false);
});
