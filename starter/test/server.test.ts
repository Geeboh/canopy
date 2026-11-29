import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { request } from 'node:http';
import { EventJournal } from '../src/journal.ts';
import { startServer } from '../src/server.ts';

async function harness(t: { after: (fn: () => Promise<void>) => void }) {
  const journal = new EventJournal();
  const service = await startServer({ journal });
  t.after(async () => { await service.close(); journal.close(); });
  const bootstrapUrl = await service.ownerLink();
  const bootstrap = await fetch(bootstrapUrl, { redirect: 'manual' });
  assert.equal(bootstrap.status, 303);
  const cookie = bootstrap.headers.get('set-cookie')!.split(';')[0];
  const get = (route: string, extra: Record<string, string> = {}) => fetch(service.origin + route, { headers: { Cookie: cookie, ...extra } });
  const post = (route: string, body: unknown, extra: Record<string, string> = {}, method = 'POST') => fetch(service.origin + route, {
    method, headers: { Cookie: cookie, Origin: service.origin, 'X-Canopy-Client': 'dashboard', 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(body),
  });
  return { service, journal, cookie, get, post, bootstrapUrl };
}

test('API owner authentication, exact Host/Origin and mutation header checks are enforced', async t => {
  const { service, cookie, get, post, bootstrapUrl } = await harness(t);
  assert.equal((await fetch(service.origin + '/api/v1/snapshot')).status, 401);
  assert.equal((await fetch(bootstrapUrl, { redirect: 'manual' })).status, 403);
  // Fetch normalizes Host in this Node build. Exercise the actual wire header.
  const forgedHostStatus = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(service.origin + '/api/v1/snapshot', { headers: { Host: 'attacker.example', Cookie: cookie } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject); req.end();
  });
  assert.equal(forgedHostStatus, 403);
  assert.equal((await get('/api/v1/snapshot', { Origin: 'https://attacker.example' })).status, 403);
  assert.equal((await get('/api/v1/snapshot', { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await post('/fixture/advance', {}, { 'X-Canopy-Client': '' })).status, 403);
  assert.equal((await post('/api/v1/fixture/advance', {}, { Origin: 'null' })).status, 403);
  const good = await get('/api/v1/snapshot');
  assert.equal(good.status, 200);
  assert.equal(good.headers.get('access-control-allow-origin'), null);
  assert.equal(good.headers.get('cache-control'), 'no-store');
  assert.equal((await good.json()).liveOmpConnected, false);
  assert.equal((await get('/api/v1/fixture/advance')).status, 404);
  assert.equal((await get('/src/main.ts')).status, 404);
  assert.equal((await get('/')).status, 200);
  assert.equal((await get('/app.js')).status, 200);
});

test('dashboard onboarding/import/settings/reset flow preserves global versus project semantics', async t => {
  const { get, post } = await harness(t);
  const folder = await mkdtemp(path.join(os.tmpdir(), 'canopy-http-'));
  t.after(async () => { await rm(folder, { recursive: true, force: true }); });
  await mkdir(path.join(folder, 'project'));
  let response = await post('/api/v1/setup/roots', { absolutePath: folder, label: 'Projects' });
  assert.equal(response.status, 200); const root = await response.json();
  response = await get(`/api/v1/imports/browse?rootId=${root.id}&relativePath=.`);
  assert.equal(response.status, 200); assert.equal((await response.json()).folders[0].name, 'project');
  const preview = await (await post('/api/v1/imports/preview', { rootId: root.id, relativePath: 'project' })).json();
  const registered = await (await post('/api/v1/imports/register', { previewId: preview.previewId })).json();
  assert.equal(registered.sourceMode, 'unobserved'); assert.equal(registered.directoryIdentity, undefined);
  const catalog = await (await get('/api/v1/commands')).json();
  assert(catalog.commands.some((command: { name: string }) => command.name === 'next'));
  response = await post(`/api/v1/projects/${registered.id}`, { changes: { owner: 'Test owner', lifecycleState: 'paused' } }, {}, 'PATCH');
  assert.equal(response.status, 200);
  assert.equal((await post('/api/v1/setup/complete', { skipImport: false })).status, 200);
  const projectScope = `project:${registered.id}`;
  response = await post('/api/v1/settings/' + encodeURIComponent(projectScope), { expectedRevision: 0, changes: { 'wbs.showDone': false } }, {}, 'PATCH');
  assert.equal(response.status, 400, 'project writes must include inherited global revision');
  response = await post('/api/v1/settings/' + encodeURIComponent(projectScope), { expectedRevision: 0, expectedGlobalRevision: 0, changes: { 'wbs.showDone': false } }, {}, 'PATCH');
  assert.equal(response.status, 200);
  const reset = await (await post('/api/v1/settings/reset-preview', { targets: [{ scope: projectScope, expectedRevision: 1, selection: { kind: 'all' } }] })).json();
  assert.equal((await post('/api/v1/settings/reset', { previewId: reset.previewId })).status, 200);
  let snapshot = await (await get('/api/v1/snapshot')).json();
  const edited = snapshot.projects.find((project: { id: string }) => project.id === registered.id);
  assert.equal(edited.metadata.owner, 'Test owner');
  assert.equal(edited.metadata.lifecycleState, 'paused');
  assert.equal(snapshot.setup.state, 'ready');
  assert.equal(snapshot.roots[0].enabled, true);
  assert.equal(snapshot.projects.find((p: { id: string }) => p.id === registered.id).progress, null);
  const config = await (await post('/api/v1/setup/reset-preview', { expectedRevision: snapshot.setup.revision })).json();
  const receipt = await (await post('/api/v1/setup/reset', { previewId: config.previewId })).json();
  snapshot = await (await get('/api/v1/snapshot')).json();
  assert.equal(snapshot.setup.state, 'not-configured');
  assert.equal(snapshot.roots[0].enabled, false);
  assert(snapshot.projects.some((p: { id: string }) => p.id === registered.id));
  assert.equal((await get(`/api/v1/imports/browse?rootId=${root.id}&relativePath=.`)).status, 409);
  assert.equal((await post('/api/v1/setup/undo', { undoId: receipt.undoId })).status, 200);
  assert.equal((await get('/api/v1/settings/project:does-not-exist')).status, 404);
});

test('snapshot cursor closes the SSE race and reconnect replay is ordered', async t => {
  const { service, journal, cookie, get, post } = await harness(t);
  const snapshot = await (await get('/api/v1/snapshot')).json();
  assert.equal((await post('/api/v1/fixture/advance', {})).status, 200);
  const controller = new AbortController();
  const response = await fetch(service.origin + '/api/v1/events?after=' + encodeURIComponent(snapshot.cursor), { headers: { Cookie: cookie }, signal: controller.signal });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type')!, /text\/event-stream/);
  const reader = response.body!.getReader();
  const chunk = await reader.read();
  const text = new TextDecoder().decode(chunk.value);
  assert.match(text, /event: canopy-event/);
  assert.match(text, /fixture.work-verified/);
  assert(text.includes(journal.cursor()));
  await reader.cancel(); controller.abort();
  const stale = await get('/api/v1/events?after=unknown:0');
  const resync = await stale.text();
  assert.match(resync, /event: resync-required/);
  assert.match(resync, /unknown-journal/);
});

test('failed persistence restores memory and cannot publish a phantom event', async t => {
  const { service, journal, post } = await harness(t);
  service.app.commit('baseline', {});
  const before = service.app.settings.read('global');
  const cursor = journal.cursor();
  const commit = journal.commit.bind(journal);
  journal.commit = () => { throw new Error('simulated storage failure'); };
  const response = await post('/api/v1/settings/global', { expectedRevision: 0, changes: { 'wbs.showDone': false } }, {}, 'PATCH');
  assert.equal(response.status, 500);
  assert.equal((await response.json()).error.code, 'persistence_failed');
  assert.deepEqual(service.app.settings.read('global'), before);
  assert.equal(journal.cursor(), cursor);
  journal.commit = commit;
});
test('root reapproval rejects replacement identity and succeeds after restoration', async t => {
  const { post } = await harness(t);
  const folder = await mkdtemp(path.join(os.tmpdir(), 'canopy-doctor-'));
  t.after(async () => { await rm(folder, { recursive: true, force: true }); });
  const response = await post('/api/v1/setup/roots', { absolutePath: folder, label: 'Doctor root' });
  const root = await response.json();
  const moved = folder + '-moved';
  await rename(folder, moved);
  await mkdir(folder);
  assert.equal((await post(`/api/v1/setup/roots/${root.id}/approve`, { expectedRevision: root.revision })).status, 409);
  await rm(folder, { recursive: true, force: true });
  await rename(moved, folder);
  assert.equal((await post(`/api/v1/setup/roots/${root.id}/approve`, { expectedRevision: root.revision })).status, 200);
});
