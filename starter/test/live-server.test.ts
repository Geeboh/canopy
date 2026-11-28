import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { OwnerAuth } from '../src/auth.ts';
import { EventJournal } from '../src/journal.ts';
import { startServer } from '../src/server.ts';

test('live dashboard starts empty, rejects simulations and retains owner session and roots across restart', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'canopy-live-'));
  const projects = path.join(directory, 'projects');
  await mkdir(projects);
  const database = path.join(directory, 'canopy.sqlite');
  let journal = new EventJournal(database);
  let service = await startServer({ journal, auth: await OwnerAuth.open(directory), mode: 'live', version: '0.2.0-phase.1' });
  try {
    const pairing = await fetch(await service.ownerLink(), { redirect: 'manual' });
    assert.equal(pairing.status, 303);
    const cookie = pairing.headers.get('set-cookie')!.split(';')[0];
    const getSnapshot = async () => {
      const response = await fetch(service.origin + '/api/v1/snapshot', { headers: { Cookie: cookie } });
      assert.equal(response.status, 200);
      return response.json();
    };
    const initial = await getSnapshot();
    assert.equal(initial.mode, 'live');
    assert.deepEqual(initial.projects, []);
    assert.deepEqual(initial.workers, []);
    assert.equal(initial.runtimeObserved, false);
    assert.equal(initial.demo, null);
    assert.equal(initial.lifecycle.simulated, false);
    const headers = { Cookie: cookie, Origin: service.origin, 'Content-Type': 'application/json', 'X-Canopy-Client': 'dashboard' };
    const root = await fetch(service.origin + '/api/v1/setup/roots', { method: 'POST', headers, body: JSON.stringify({ absolutePath: projects, label: 'Projects' }) });
    assert.equal(root.status, 200);
    const forbidden = await fetch(service.origin + '/api/v1/fixture/advance', { method: 'POST', headers, body: '{}' });
    assert.equal(forbidden.status, 501);
    const finish = await fetch(service.origin + '/api/v1/setup/complete', { method: 'POST', headers, body: JSON.stringify({ skipImport: true }) });
    assert.equal(finish.status, 200);
    await service.close();
    journal.close();
    journal = new EventJournal(database);
    service = await startServer({ journal, auth: await OwnerAuth.open(directory), mode: 'live', version: '0.2.0-phase.1' });
    const restored = await getSnapshot();
    assert.equal(restored.setup.state, 'ready');
    assert.equal(restored.roots[0].displayPath, projects);
    assert.deepEqual(restored.projects, []);
  } finally {
    await service.close();
    journal.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('revoking an owner session closes its stream before another private event', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'canopy-revocation-'));
  const auth = await OwnerAuth.open(directory);
  const journal = new EventJournal();
  const service = await startServer({ journal, auth, mode: 'live' });
  try {
    const pairing = await fetch(await service.ownerLink(), { redirect: 'manual' });
    const cookie = pairing.headers.get('set-cookie')!.split(';')[0];
    const response = await fetch(service.origin + '/api/v1/events?after=' + encodeURIComponent(journal.cursor()), {
      headers: { Cookie: cookie }, signal: AbortSignal.timeout(2000),
    });
    assert.equal(response.status, 200);
    const reader = response.body!.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value), /connected/);
    await auth.revokeAll();
    service.app.commit('private.after-revocation', { secret: 'must-not-be-delivered' });
    assert.equal((await reader.read()).done, true);
    assert.equal((await fetch(service.origin + '/api/v1/snapshot', { headers: { Cookie: cookie } })).status, 401);
  } finally {
    await service.close();
    journal.close();
    await rm(directory, { recursive: true, force: true });
  }
});
