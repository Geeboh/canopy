import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { controlRequest, ensureService } from '../dist/starter/src/control-client.js';

const execute = promisify(execFile);
const cli = fileURLToPath(new URL('../dist/starter/src/cli.js', import.meta.url));
const snapshot = {
  version: 1,
  widgetId: 'pi-tasks',
  reason: 'task_mutation',
  state: {
    tasks: {
      T1: {
        id: 'T1', title: 'Observed integration task', objective: 'Observe one task', status: 'done', priority: 'normal', progress: 100,
        planSteps: [{ id: 'S1', taskId: 'T1', text: 'Observe task', expectedOutput: 'Task is observed', status: 'done', decompositionStatus: 'atomic', granularityCheck: { isAtomic: true, reason: 'one action', canBeDoneInOneAgentAction: true, hasSingleObservableOutput: true, hasSingleVerificationMethod: true, hasNoHiddenSubtasks: true }, childStepIds: [], depth: 0, evidenceIds: ['E1'], criterionIds: ['AC1'], evidenceRequired: true, allowedActions: [], planQuality: { score: 100, issues: [] } }],
        acceptanceCriteria: [{ id: 'AC1', text: 'Task is observed', status: 'satisfied', evidenceIds: ['E1'] }],
        evidence: [{ id: 'E1', taskId: 'T1', type: 'test', level: 'unit_test', summary: 'Observed result', passed: true, references: ['artifact'], quality: { source: 'test', reproducible: true, verifier: 'tool', command: 'node test', artifactRefs: ['artifact'], observedOutput: 'passed' }, createdAt: '2026-01-01T00:00:00.000Z' }],
        decisions: [], blockers: [], dependencies: [], tags: [], linkedFiles: [], linkedCommits: [], confidence: 100, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:01:00.000Z', warnings: [],
      },
    },
    warnings: [],
    lastUpdatedAt: '2026-01-01T00:01:00.000Z',
  },
};

async function api(origin, cookie, pathName, body) {
  const response = await fetch(origin + pathName, { method: body === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Canopy-Client': 'dashboard' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json();
  assert.ok(response.ok, `${pathName}: ${JSON.stringify(data)}`);
  return data;
}

test('live OMP observation is project-scoped and survives service restart', { timeout: 60_000 }, async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'cnp-observe-'));
  const home = path.join(folder, 'home');
  const project = path.join(folder, 'project');
  await mkdir(home); await mkdir(project);
  const env = { PATH: process.env.PATH, HOME: home, PI_CONFIG_DIR: path.join(folder, 'omp'), PI_PROFILE: 'canopy-observe', CANOPY_HOME: path.join(folder, 'canopy'), XDG_CACHE_HOME: path.join(folder, 'cache'), XDG_DATA_HOME: path.join(folder, 'data'), XDG_STATE_HOME: path.join(folder, 'state'), XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS };
  let record;
  try {
 const launch = await execute(process.execPath, [cli, 'install', '--loopback', '--direct'], { cwd: project, env, timeout: 45_000, maxBuffer: 262_144 });
    record = JSON.parse(await readFile(path.join(env.CANOPY_HOME, 'state/installation.json'), 'utf8'));
    const status = await controlRequest(record.paths.socket, 'status');
    const origin = String(status.origin);
    const link = launch.stdout.match(/http:\/\/127\.0\.0\.1:\d+\/\?bootstrap=[^\s]+/)[0];
    const paired = await fetch(link, { redirect: 'manual' });
    const cookie = paired.headers.get('set-cookie').split(';')[0];
    const root = await api(origin, cookie, '/api/v1/setup/roots', { absolutePath: project, label: 'Observed project' });
    const preview = await api(origin, cookie, '/api/v1/imports/preview', { rootId: root.id, relativePath: '.' });
    const registered = await api(origin, cookie, '/api/v1/imports/register', { previewId: preview.previewId });
    await api(origin, cookie, '/api/v1/setup/complete', { skipImport: false });
    const initial = await api(origin, cookie, '/api/v1/snapshot');
    assert.equal(initial.capabilities.find(capability => capability.id === 'omp.worker-observation').state, 'available');
    await assert.rejects(controlRequest(record.paths.socket, 'worker-observation', { cwd: home, sessionId: 'integration-worker', name: 'Agent one', state: 'running' }), /not a registered Canopy project/);
    assert.equal(initial.capabilities.find(capability => capability.id === 'omp.usage-observation').state, 'available');
    const usage = { receiptId: 'omp:usage:integration-message', sourceId: 'omp:session:integration-worker', observedAt: '2026-01-01T00:01:00.000Z', periodStart: '2026-01-01T00:00:00.000Z', periodEnd: '2026-01-01T00:00:01.000Z', tokensIn: 12, tokensOut: 7, cost: null, currency: null, coverage: 'partial' };
    await assert.rejects(controlRequest(record.paths.socket, 'worker-observation', { cwd: home, sessionId: 'integration-worker', name: 'Agent one', state: 'running', usage }), /not a registered Canopy project/);
    const started = await controlRequest(record.paths.socket, 'worker-observation', { cwd: project, sessionId: 'integration-worker', name: 'Agent one', state: 'running' });
    assert.equal(started.projectId, registered.id);
    assert.equal(started.state, 'running');
    const startedWithUsage = await controlRequest(record.paths.socket, 'worker-observation', { cwd: project, sessionId: 'integration-worker', name: 'Agent one', state: 'running', usage });
    assert.equal(startedWithUsage.workerId, started.workerId);
    assert.equal(startedWithUsage.receiptId, usage.receiptId);
    const usageReplay = await controlRequest(record.paths.socket, 'worker-observation', { cwd: project, sessionId: 'integration-worker', name: 'Agent one', state: 'running', usage });
    assert.equal(usageReplay.changed, false);
    const withUsage = await api(origin, cookie, '/api/v1/snapshot');
    assert.equal(withUsage.usage.tokensIn, 12);
    assert.equal(withUsage.usage.tokensOut, 7);
    assert.equal(withUsage.usage.cost, null);
    assert.equal(withUsage.usage.currency, null);
    assert.equal(withUsage.usage.coverage, 'partial');
    const replay = await controlRequest(record.paths.socket, 'worker-observation', { cwd: project, sessionId: 'integration-worker', name: 'Agent one', state: 'running' });
    assert.equal(replay.changed, false);
    assert.equal(replay.workerId, started.workerId);
    const ended = await controlRequest(record.paths.socket, 'worker-observation', { cwd: project, sessionId: 'integration-worker', name: 'Agent one', state: 'idle' });
    assert.equal(ended.workerId, started.workerId);
    assert.equal(ended.state, 'idle');
    const workerDisconnected = await controlRequest(record.paths.socket, 'worker-observation', { cwd: project, sessionId: 'integration-worker', state: 'unknown' });
    assert.equal(workerDisconnected.workerId, started.workerId);
    const lateUsage = await controlRequest(record.paths.socket, 'worker-observation', { cwd: project, sessionId: 'integration-worker', name: 'Agent one', state: 'running', usage });
    assert.equal(lateUsage.changed, false);
    assert.equal(lateUsage.state, 'unknown');
    assert.equal(lateUsage.receiptId, null);
    assert.equal(workerDisconnected.state, 'unknown');
    const workerOnly = await api(origin, cookie, '/api/v1/snapshot');
    const workerProject = workerOnly.projects.find(candidate => candidate.id === registered.id);
    assert.equal(workerProject.sourceMode, 'unobserved');
    assert.equal(workerOnly.workers.find(worker => worker.id === started.workerId).source, 'unavailable');
    const moved = project + '-moved';
    await rename(project, moved);
    await mkdir(project);
    await assert.rejects(controlRequest(record.paths.socket, 'observe', { cwd: project, sessionId: 'integration-session', snapshot }), /registered project directory identity changed|base folder identity changed/);
    await rm(project, { recursive: true, force: true });
    await rename(moved, project);
    const observed = await controlRequest(record.paths.socket, 'observe', { cwd: project, sessionId: 'integration-session', snapshot });
    assert.equal(observed.projectId, registered.id);
    assert.equal(observed.itemCount, 2);
    const before = await api(origin, cookie, '/api/v1/snapshot');
    const live = before.projects.find(candidate => candidate.id === registered.id);
    assert.equal(live.sourceMode, 'live');
    assert.equal(live.observation.state, 'current');
    await controlRequest(record.paths.socket, 'shutdown');
    await ensureService(record);
    const after = await api(origin, cookie, '/api/v1/snapshot');
    const restored = after.projects.find(candidate => candidate.id === registered.id);
    assert.equal(restored.sourceMode, 'live');
    assert.equal(restored.observation.state, 'stale');
    assert.equal(restored.progress.acceptedComplete, true);
  } finally {
    if (record) await controlRequest(record.paths.socket, 'shutdown').catch(() => {});
    await rm(folder, { recursive: true, force: true });
  }
});
