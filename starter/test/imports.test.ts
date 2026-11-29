import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, lstat, readlink, symlink, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { ImportRegistry } from '../src/imports.ts';
import { DomainError } from '../src/contracts.ts';

const errorCode = (code: string) => (error: unknown) => error instanceof DomainError && error.code === code;
async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'canopy-import-test-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const root = path.join(temporary, 'projects');
  const outside = path.join(temporary, 'outside');
  await mkdir(path.join(root, 'sample', 'src'), { recursive: true });
  await mkdir(outside);
  await writeFile(path.join(root, 'sample', 'README.md'), 'Preserve project contents.\n');
  await writeFile(path.join(root, 'sample', 'src', 'app.ts'), 'export const answer = 42;\n');
  const registry = new ImportRegistry();
  const configured = await registry.addRoot(root, 'Test projects');
  return { temporary, root, outside, registry, configured };
}

async function treeSnapshot(root: string) {
  const entries: { name: string; mode: number; modified: number; value: string }[] = [];
  async function visit(directory: string) {
    for (const name of (await readdir(directory)).sort()) {
      const target = path.join(directory, name), info = await lstat(target);
      entries.push({ name: path.relative(root, target), mode: info.mode, modified: info.mtimeMs,
        value: info.isSymbolicLink() ? 'link:' + await readlink(target) : info.isDirectory() ? 'directory' : (await readFile(target)).toString('base64') });
      if (info.isDirectory()) await visit(target);
    }
  }
  await visit(root);
  return entries;
}

test('relative folder endpoints reject traversal, absolute paths, backslashes and NULs', async t => {
  const { registry, configured } = await fixture(t);
  for (const input of ['../outside', 'sample/../../outside', '/etc', 'C:\\projects\\sample', '\\\\host\\share', 'sample\\src', 'sample\0src']) {
    await assert.rejects(registry.preview(configured.id, input), errorCode('invalid_path'), input);
  }
  assert.equal(registry.previews.size, 0);
  assert.equal(registry.registered.length, 0);
});

test('symlink escape is unavailable in browsing and cannot be selected for import', async t => {
  const { root, outside, registry, configured } = await fixture(t);
  await symlink(outside, path.join(root, 'escape'), 'dir');
  const listing = await registry.browse(configured.id, '.');
  assert.equal(listing.folders.find(folder => folder.name === 'escape')?.available, false);
  assert.equal(listing.folders.find(folder => folder.name === 'sample')?.available, true);
  await assert.rejects(registry.preview(configured.id, 'escape'), errorCode('outside_root'));
  assert.equal(registry.registered.length, 0);
});

test('canonical root aliases and project inode aliases cannot create duplicate registrations', async t => {
  const { root, temporary, registry, configured } = await fixture(t);
  await symlink(root, path.join(temporary, 'root-alias'), 'dir');
  await assert.rejects(registry.addRoot(path.join(temporary, 'root-alias'), 'Alias'), errorCode('duplicate_root'));
  await symlink(path.join(root, 'sample'), path.join(root, 'sample-alias'), 'dir');
  const firstPreview = await registry.preview(configured.id, 'sample');
  const first = await registry.register(firstPreview.previewId);
  const aliasPreview = await registry.preview(configured.id, 'sample-alias');
  assert.equal(aliasPreview.duplicateProjectId, first.id);
  await assert.rejects(registry.register(aliasPreview.previewId), errorCode('duplicate_project'));
  assert.equal(registry.registered.length, 1);
});

test('disabled or revised roots invalidate an earlier import preview at registration', async t => {
  const { registry, configured } = await fixture(t);
  const preview = await registry.preview(configured.id, 'sample');
  const disabled = registry.toggleRoot(configured.id, configured.revision, false);
  await assert.rejects(registry.register(preview.previewId), errorCode('root_disabled'));
  registry.toggleRoot(configured.id, disabled.revision, true);
  await assert.rejects(registry.register(preview.previewId), errorCode('preview_conflict'));
  assert.equal(registry.registered.length, 0);
});

test('replacement of the approved root identity rejects registration even at the same path', async t => {
  const { root, registry, configured } = await fixture(t);
  const preview = await registry.preview(configured.id, 'sample');
  await rename(root, root + '-original');
  await mkdir(path.join(root, 'sample'), { recursive: true });
  await assert.rejects(registry.register(preview.previewId), errorCode('root_changed'));
  assert.equal(registry.registered.length, 0);
});

test('replacement of the selected directory after preview is also rejected', async t => {
  const { root, registry, configured } = await fixture(t);
  const preview = await registry.preview(configured.id, 'sample');
  await rename(path.join(root, 'sample'), path.join(root, 'sample-original'));
  await mkdir(path.join(root, 'sample'));
  await assert.rejects(registry.register(preview.previewId), errorCode('preview_conflict'));
  assert.equal(registry.registered.length, 0);
});

test('browse, preview and register preserve files and import only unobserved project identity', async t => {
  const { root, registry, configured } = await fixture(t);
  const before = await treeSnapshot(root);
  await registry.browse(configured.id, '.');
  await registry.browse(configured.id, 'sample');
  const preview = await registry.preview(configured.id, 'sample');
  assert.equal(preview.action, 'register-directory-only');
  const project = await registry.register(preview.previewId);
  assert.equal(project.sourceMode, 'unobserved');
  assert.deepEqual(project.items, []);
  assert.equal(project.metadata?.git, null);
  assert.equal(project.metadata?.fileMetrics?.coverage, 'complete');
  assert.equal(project.metadata?.fileMetrics?.trackedOrIncludedCount, 2);
  assert.equal(project.relativePath, 'sample');
  assert.deepEqual(await treeSnapshot(root), before);
});
test('metadata refresh preserves baseline and suppresses cross-policy deltas', async t => {
  const { root, registry, configured } = await fixture(t);
  const preview = await registry.preview(configured.id, 'sample');
  const project = await registry.register(preview.previewId);
  assert.equal(project.metadata?.fileMetrics?.baselineFiles, 2);
  assert.equal(project.metadata?.fileMetrics?.deltaFiles, null);
  await writeFile(path.join(root, 'sample', 'new.txt'), 'new file\n');
  const refreshed = await registry.refreshMetadata(project.id);
  assert.equal(refreshed.fileMetrics?.trackedOrIncludedCount, 3);
  assert.equal(refreshed.fileMetrics?.baselineFiles, 2);
  assert.equal(refreshed.fileMetrics?.deltaFiles, 1);
  registry.registered[0]!.metadata!.fileMetrics!.policyId = 'different-policy';
  await writeFile(path.join(root, 'sample', 'newer.txt'), 'newer file\n');
  const changedPolicy = await registry.refreshMetadata(project.id);
  assert.equal(changedPolicy.fileMetrics?.deltaFiles, null);
});

test('inaccessible approved roots are labeled after identity loss', async t => {
  const { root, registry, configured } = await fixture(t);
  await rename(root, root + '-moved');
  await assert.rejects(registry.browse(configured.id, '.'), errorCode('directory_unavailable'));
  assert.equal(registry.listRoots().find(entry => entry.id === configured.id)?.available, false);
});

test('root availability is unknown after restart and recovers after restored identity', async t => {
  const { root, temporary, registry, configured } = await fixture(t);
  const restored = new ImportRegistry(registry.roots, registry.registered);
  assert.equal(restored.listRoots()[0].available, null);
  const held = path.join(temporary, 'held-root');
  await rename(root, held);
  await assert.rejects(restored.browse(configured.id, '.'));
  assert.equal(restored.listRoots()[0].available, false);
  await rename(held, root);
  await restored.browse(configured.id, '.');
  assert.equal(restored.listRoots()[0].available, true);
});
