import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DomainError } from '../src/contracts.ts';
import { OwnerAuth } from '../src/auth.ts';

const authFile = (directory: string) => path.join(directory, 'owner-auth.json');
const temporaryDirectory = () => mkdtemp(path.join(os.tmpdir(), 'canopy-owner-auth-'));
const isError = (code: string, status?: number) => (error: unknown) => error instanceof DomainError && error.code === code && (status === undefined || error.status === status);

async function withClock<T>(start: number, run: (advance: (milliseconds: number) => void) => Promise<T>): Promise<T> {
  const original = Date.now;
  let now = start;
  Date.now = () => now;
  try { return await run(milliseconds => { now += milliseconds; }); }
  finally { Date.now = original; }
}

async function removeDirectory(directory: string): Promise<void> {
  await rm(directory, { recursive: true, force: true });
}

test('pairings are single-use, expiry-bound, and records never contain raw tokens', async () => {
  const directory = await temporaryDirectory();
  try {
    await withClock(1_700_000_000_000, async advance => {
      const auth = await OwnerAuth.open(directory);
      const pairing = await auth.issuePairing();
      const session = await auth.exchange(pairing);
      assert.equal(auth.authorize(session), true);
      const persisted = await readFile(authFile(directory), 'utf8');
      assert.equal(persisted.includes(pairing), false);
      assert.equal(persisted.includes(session), false);
      await assert.rejects(auth.exchange(pairing), isError('invalid_pairing', 401));

      const expiredPairing = await auth.issuePairing();
      advance(10 * 60 * 1000);
      await assert.rejects(auth.exchange(expiredPairing), isError('invalid_pairing', 401));
      assert.equal(auth.authorize(session), true);
      advance(24 * 60 * 60 * 1000);
      assert.equal(auth.authorize(session), false);
    });
  } finally {
    await removeDirectory(directory);
  }
});

test('installation cookie name and browser authorization survive restart', async () => {
  const directory = await temporaryDirectory();
  try {
    const first = await OwnerAuth.open(directory);
    const pairing = await first.issuePairing();
    const session = await first.exchange(pairing);
    const second = await OwnerAuth.open(directory);
    assert.equal(second.cookieName, first.cookieName);
    assert.equal(second.authorize(session), true);
  } finally {
    await removeDirectory(directory);
  }
});

test('concurrent exchange consumes one pairing exactly once', async () => {
  const directory = await temporaryDirectory();
  try {
    const auth = await OwnerAuth.open(directory);
    const pairing = await auth.issuePairing();
    const results = await Promise.allSettled([auth.exchange(pairing), auth.exchange(pairing)]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter(result => result.status === 'rejected').length, 1);
    const rejection = results.find(result => result.status === 'rejected');
    assert.ok(rejection && rejection.reason instanceof DomainError);
    if (rejection?.status === 'rejected') assert.equal(rejection.reason.code, 'invalid_pairing');
  } finally {
    await removeDirectory(directory);
  }
});

test('revocation persists across restart and clears outstanding pairings', async () => {
  const directory = await temporaryDirectory();
  try {
    const first = await OwnerAuth.open(directory);
    const pairing = await first.issuePairing();
    const session = await first.exchange(pairing);
    const pending = await first.issuePairing();
    await first.revokeAll();
    assert.equal(first.authorize(session), false);
    const second = await OwnerAuth.open(directory);
    assert.equal(second.authorize(session), false);
    await assert.rejects(second.exchange(pending), isError('invalid_pairing', 401));
  } finally {
    await removeDirectory(directory);
  }
});

test('malformed state fails closed and remains available for recovery', async () => {
  const directory = await temporaryDirectory();
  try {
    const auth = await OwnerAuth.open(directory);
    const session = await auth.exchange(await auth.issuePairing());
    assert.equal(auth.authorize(session), true);
    const malformed = '{"schemaVersion":1,"installationId":"not-an-id"}\n';
    await writeFile(authFile(directory), malformed, 'utf8');
    await assert.rejects(OwnerAuth.open(directory), isError('auth_state_corrupt', 500));
    assert.equal(await readFile(authFile(directory), 'utf8'), malformed);
    assert.deepEqual(await readdir(directory), ['owner-auth.json']);
  } finally {
    await removeDirectory(directory);
  }
});

test('symlinked state directories are rejected', async () => {
  const directory = await temporaryDirectory();
  const alias = `${directory}-alias`;
  try {
    await symlink(directory, alias, 'dir');
    await assert.rejects(OwnerAuth.open(alias), isError('auth_state_directory', 500));
  } finally {
    await removeDirectory(alias);
    await removeDirectory(directory);
  }
});
