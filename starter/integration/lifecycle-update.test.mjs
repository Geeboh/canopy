import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { controlRequest, ensureService } from '../dist/starter/src/control-client.js';

const execute = promisify(execFile);
const cli = fileURLToPath(new URL('../dist/starter/src/cli.js', import.meta.url));
const distribution = fileURLToPath(new URL('../dist/', import.meta.url));

async function readRecord(home) {
  return JSON.parse(await readFile(path.join(home, 'state/installation.json'), 'utf8'));
}

async function waitForVersion(record, version) {
  const deadline = Date.now() + 30_000;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await controlRequest(record.paths.socket, 'status');
      if (last.version === version && last.instanceId !== undefined) return last;
    } catch {}
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${version}; last=${JSON.stringify(last)}`);
}
async function waitForStopped(record) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try { await controlRequest(record.paths.socket, 'status'); } catch { return; }
    await delay(100);
  }
  throw new Error('Timed out waiting for the service to stop.');
}

async function api(origin, cookie, pathname, body) {
  const response = await fetch(origin + pathname, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Canopy-Client': 'dashboard' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json();
  assert.equal(response.status, 200, JSON.stringify(payload));
  return payload;
}

async function waitForCommitted(origin, cookie) {
  const deadline = Date.now() + 10_000;
  let last;
  while (Date.now() < deadline) {
    last = await api(origin, cookie, '/api/v1/lifecycle/status');
    if (last.activation?.phase === 'committed') return last;
    await delay(100);
  }
  throw new Error(`Timed out waiting for committed lifecycle status: ${JSON.stringify(last)}`);
}
for (const supervision of ['direct', 'systemd']) test(`${supervision} update restarts and verifies the target release`, { timeout: 90_000 }, async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'cnp-update-'));
  const home = path.join(folder, 'home');
  const project = path.join(folder, 'project');
  await mkdir(home); await mkdir(project);
  const env = { PATH: process.env.PATH, HOME: home, PI_CONFIG_DIR: path.join(folder, 'omp'), OMP_PROFILE: supervision === 'systemd' ? 'canopy-qa' : undefined, PI_PROFILE: 'canopy-qa', CANOPY_HOME: path.join(folder, 'canopy'), XDG_CACHE_HOME: path.join(folder, 'cache'), XDG_DATA_HOME: path.join(folder, 'data'), XDG_STATE_HOME: path.join(folder, 'state'), XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS };
  let record;
  try {
 await execute(process.execPath, [cli, 'install', '--loopback', ...(supervision === 'direct' ? ['--direct'] : [])], { cwd: project, env, timeout: 45_000, maxBuffer: 262_144 });
    record = await readRecord(env.CANOPY_HOME);
    const before = await controlRequest(record.paths.socket, 'status');
    const pairing = await controlRequest(record.paths.socket, 'owner-link', { target: '/' });
    const paired = await fetch(pairing.url, { redirect: 'manual' });
    const cookie = paired.headers.get('set-cookie').split(';')[0];
    const candidate = path.join(folder, 'candidate');
    await cp(distribution, candidate, { recursive: true });
    const manifestPath = path.join(candidate, 'package.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    manifest.version = '0.5.5-health';
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    await execute(process.execPath, [cli, 'stage-release', candidate], { cwd: project, env, timeout: 30_000, maxBuffer: 262_144 });
    const current = await api(before.origin, cookie, '/api/v1/lifecycle/status');
    assert.equal(current.availableVersion, '0.5.5-health');
    const plan = await api(before.origin, cookie, '/api/v1/lifecycle/plan', { action: 'update', expectedRevision: current.revision });
    const staged = await api(before.origin, cookie, '/api/v1/lifecycle/stage', { planId: plan.planId, expectedRevision: plan.expectedRevision });
    const pending = await api(before.origin, cookie, '/api/v1/lifecycle/apply', { planId: plan.planId, expectedRevision: staged.expectedRevision });
    assert.equal(pending.status, 'pending-health');
    assert.equal(pending.restartRequired, true);
    record = await readRecord(env.CANOPY_HOME);
    const healthy = await waitForVersion(record, '0.5.5-health');
    assert.notEqual(healthy.instanceId, before.instanceId);
    assert.equal(healthy.origin, before.origin);
    const finalStatus = await waitForCommitted(before.origin, cookie);
    assert.equal(finalStatus.activation.receipt.status, 'applied');
    const badCandidate = path.join(folder, 'candidate-bad');
    await cp(distribution, badCandidate, { recursive: true });
    const badManifestPath = path.join(badCandidate, 'package.json');
    const badManifest = JSON.parse(await readFile(badManifestPath, 'utf8'));
    badManifest.version = '0.5.9-health-fail';
    await writeFile(badManifestPath, JSON.stringify(badManifest, null, 2) + '\n');
    await writeFile(path.join(badCandidate, 'starter/src/service-main.js'), 'process.exit(42);\n');
    await execute(process.execPath, [cli, 'stage-release', badCandidate], { cwd: project, env, timeout: 30_000, maxBuffer: 262_144 });
    assert.equal(await readFile(path.join(env.CANOPY_HOME, 'app/releases/0.5.9-health-fail/starter/src/service-main.js'), 'utf8'), 'process.exit(42);\n');
    const beforeFailure = await api(before.origin, cookie, '/api/v1/lifecycle/status');
    const badPlan = await api(before.origin, cookie, '/api/v1/lifecycle/plan', { action: 'update', expectedRevision: beforeFailure.revision });
    const badStaged = await api(before.origin, cookie, '/api/v1/lifecycle/stage', { planId: badPlan.planId, expectedRevision: badPlan.expectedRevision });
    let badPending = null;
    try { badPending = await api(before.origin, cookie, '/api/v1/lifecycle/apply', { planId: badPlan.planId, expectedRevision: badStaged.expectedRevision }); } catch {}
    if (badPending) assert.equal(badPending.status, 'pending-health');
    let rollbackStatus;
    const rollbackDeadline = Date.now() + 40_000;
    while (Date.now() < rollbackDeadline) {
      try {
        rollbackStatus = await api(before.origin, cookie, '/api/v1/lifecycle/status');
        if (rollbackStatus.activation?.phase === 'rolled-back' || rollbackStatus.activation?.phase === 'rollback-failed') break;
      } catch {}
      await delay(100);
    }
    assert.equal(rollbackStatus?.activation?.phase, 'rolled-back');
    record = await readRecord(env.CANOPY_HOME);
    const restored = await waitForVersion(record, '0.5.5-health');
    assert.equal(restored.version, '0.5.5-health');
    const recoveryOperationId = randomUUID();
    await mkdir(path.join(record.paths.state, 'backups', 'recovery-test'), { recursive: true });
    await writeFile(path.join(record.paths.state, 'lifecycle-operation.json'), JSON.stringify({
      schemaVersion: 1,
      operationId: recoveryOperationId,
      installationId: record.id,
      action: 'update',
      phase: 'activated',
      previous: { release: record.release, version: record.version, revision: record.revision, instanceId: before.instanceId, pid: before.pid },
      target: { release: record.release, version: record.version, revision: record.revision },
      backup: path.join(record.paths.state, 'backups', 'recovery-test'),
      createdAt: new Date().toISOString(),
    }) + '\n');
    await controlRequest(record.paths.socket, 'shutdown');
    await waitForStopped(record);
    const restarted = await ensureService(record);
    assert.notEqual(restarted.instanceId, before.instanceId);
    const recovered = await waitForCommitted(restarted.origin, cookie);
    assert.equal(recovered.activation.receipt.status, 'applied');
  } finally {
    if (!record) {
      try { record = await readRecord(env.CANOPY_HOME); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    if (record) {
      await controlRequest(record.paths.socket, 'shutdown').catch(() => {});
      if (record.supervision === 'systemd') await execute('/usr/bin/systemctl', ['--user', 'disable', '--now', path.basename(record.paths.unit)], { timeout: 10_000 }).catch(() => {});
    }
    await rm(folder, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
  }
});
