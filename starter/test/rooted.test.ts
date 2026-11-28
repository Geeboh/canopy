import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile as fsReadFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { RootedClient, RootedError } from '../src/rooted.ts';

async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'canopy-rooted-test-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const root = path.join(temporary, 'projects');
  const outside = path.join(temporary, 'outside');
  await mkdir(path.join(root, 'sample', 'nested'), { recursive: true });
  await mkdir(path.join(outside, 'outside-only'), { recursive: true });
  await writeFile(path.join(root, 'sample', 'README.md'), 'inside\n');
  await writeFile(path.join(root, 'sample', 'nested', 'value.txt'), 'nested\n');
  await writeFile(path.join(outside, 'secret.txt'), 'outside-secret\n');
  await writeFile(path.join(outside, 'outside-only', 'marker.txt'), 'outside-marker\n');
  const client = new RootedClient();
  const approved = await client.inspectRoot(root);
  return { client, root, outside, approved, temporary };
}

function rootedCode(code: string) {
  return (error: unknown) => error instanceof RootedError && error.code === code;
}

test('inspect, list and read use bounded rooted operations', async t => {
  const { client, approved, outside, root } = await fixture(t);
  const inspected = await client.inspectDirectory(approved, 'sample');
  assert.equal(inspected.canonicalPath, path.join(root, 'sample'));
  assert.match(inspected.directoryIdentity, /^local:[1-9][0-9]*:[1-9][0-9]*$/);

  const listing = await client.listDirectory(approved, '.');
  assert.equal(listing.directoryIdentity, approved.directoryIdentity);
  assert.equal(listing.entries.find(entry => entry.name === 'sample')?.available, true);
  assert.equal(listing.truncated, false);

  const read = await client.readFile(approved, 'sample/README.md');
  assert.equal(read.data.toString(), 'inside\n');
  assert.equal(read.bytes, 7);
  await writeFile(path.join(root, 'sample', 'large.txt'), '0123456789');
  const bounded = await client.readFile(approved, 'sample/large.txt', { maxBytes: 4 });
  assert.equal(bounded.data.toString(), '0123');
  assert.equal(bounded.bytes, 4);
  assert.equal(bounded.truncated, true);
  await symlink(path.join(root, 'sample'), path.join(root, 'sample-alias'), 'dir');
  assert.equal((await client.readFile(approved, 'sample-alias/nested/value.txt')).data.toString(), 'nested\n');
  assert.equal((await client.listDirectory(approved, '.')).entries.find(entry => entry.name === 'sample-alias')?.available, true);

  await symlink(outside, path.join(root, 'escape'), 'dir');
  const withEscape = await client.listDirectory(approved, '.');
  assert.equal(withEscape.entries.find(entry => entry.name === 'escape')?.available, false);
  await assert.rejects(client.inspectDirectory(approved, 'escape'), rootedCode('outside_root'));
  await assert.rejects(client.readFile(approved, 'escape/secret.txt'), rootedCode('outside_root'));
  assert.equal(await fsReadFile(path.join(outside, 'secret.txt'), 'utf8'), 'outside-secret\n');
});

test('relative traversal and control inputs fail before helper execution', async t => {
  const { client, approved } = await fixture(t);
  for (const input of ['../outside', 'sample/../../outside', '/etc', 'C:\\projects\\sample', 'sample\\nested', 'sample\0nested', 'sample\nnext']) {
    await assert.rejects(client.inspectDirectory(approved, input), rootedCode('invalid_path'));
  }
});

test('ancestor swaps never disclose outside listing or file bytes', async t => {
  const { client, approved, outside, root } = await fixture(t);
  const held = path.join(path.dirname(root), 'projects-held');
  const escape = path.join(path.dirname(root), 'projects-escape');
  await writeFile(path.join(outside, 'sample-secret.txt'), 'outside-root-secret\n');

  for (let attempt = 0; attempt < 12; attempt++) {
    await rename(root, held);
    await symlink(outside, root, 'dir');
    const listing = client.listDirectory(approved, '.').then(value => ({ ok: true as const, value }), error => ({ ok: false as const, error }));
    const read = client.readFile(approved, 'sample-secret.txt').then(value => ({ ok: true as const, value }), error => ({ ok: false as const, error }));
    await rm(root, { force: true });
    await rename(held, root);
    const [listed, bytes] = await Promise.all([listing, read]);
    if (listed.ok) assert.equal(listed.value.entries.some(entry => entry.name === 'outside-only'), false);
    if (bytes.ok) assert.notEqual(bytes.value.data.toString(), 'outside-root-secret\n');
  }

  await rename(root, escape);
  await symlink(outside, root, 'dir');
  await assert.rejects(client.readFile(approved, 'secret.txt'), error => error instanceof RootedError && ['root_changed', 'directory_unavailable', 'outside_root'].includes(error.code));
  await rm(root, { force: true });
  await rename(escape, root);
});

test('aborted operation does not start a child process', async t => {
  const { client, approved } = await fixture(t);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(client.readFile(approved, 'sample/README.md', { signal: controller.signal }), error => error instanceof Error && error.name === 'AbortError');
});

test('filesystem requests have bounded concurrency and recover after backpressure', async t => {
  const { client, approved } = await fixture(t);
  const pending = Array.from({ length: 8 }, () => client.readFile(approved, 'sample/README.md'));
  await assert.rejects(client.readFile(approved, 'sample/README.md'), rootedCode('rooted_busy'));
  const results = await Promise.all(pending);
  assert.ok(results.every(result => result.data.toString() === 'inside\n'));
  assert.equal((await client.readFile(approved, 'sample/README.md')).data.toString(), 'inside\n');
});

test('absolute aliases to the root tolerate trailing and repeated separators', async t => {
  const { client, approved, root } = await fixture(t);
  await symlink(root + '/', path.join(root, 'root-alias'), 'dir');
  await symlink(root + '//sample', path.join(root, 'repeated-alias'), 'dir');
  assert.equal((await client.inspectDirectory(approved, 'root-alias')).directoryIdentity, approved.directoryIdentity);
  assert.equal((await client.readFile(approved, 'root-alias/sample/README.md')).data.toString(), 'inside\n');
  assert.equal((await client.readFile(approved, 'repeated-alias/nested/value.txt')).data.toString(), 'nested\n');
});
