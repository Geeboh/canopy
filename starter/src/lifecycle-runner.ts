import { cp, open, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { controlRequest, ensureService } from './control-client.ts';
import { installationPaths, readInstallation, type InstallationRecord } from './installation-paths.ts';
import { readLifecycleOperation, writeLifecycleOperation, writeInstallation, writeServiceUnit, type LifecycleOperation, type LifecycleReceipt } from './installation.ts';
import { validateServiceOrigin } from './network.ts';
import { invariant, objectInput } from './contracts.ts';

const execute = promisify(execFile);
const OPERATION_TIMEOUT = 30_000;
const PROBE_INTERVAL = 100;
const SERVICE_HEALTH_TIMEOUT = 10_000;

type ServiceStatus = Record<string, unknown>;

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message.slice(0, 512) : String(error).slice(0, 512);
}
async function writeOwnedOperation(record: InstallationRecord, operation: LifecycleOperation) {
  const current = await readLifecycleOperation(record.paths);
  invariant(current?.operationId === operation.operationId, 'stale_lifecycle_operation', 'A newer lifecycle operation owns the installation.', 409);
  await writeLifecycleOperation(record, operation);
}

function statusMatches(status: ServiceStatus, record: InstallationRecord, version: string, previousInstanceId: string | null, previousPid: number | null) {
  invariant(status.installationId === record.id, 'health_identity_mismatch', 'The service reported a different installation identity.', 409);
  invariant(status.version === version, 'health_version_mismatch', 'The service reported an unexpected release version.', 409);
  invariant(typeof status.instanceId === 'string' && status.instanceId.length > 0, 'health_instance_missing', 'The service did not report an instance identity.', 409);
  invariant(typeof status.pid === 'number' && Number.isInteger(status.pid) && status.pid > 0, 'health_pid_missing', 'The service did not report a valid process identity.', 409);
  invariant(typeof status.origin === 'string' && validateServiceOrigin(status.origin, record.network), 'health_origin_invalid', 'The service did not report the configured dashboard origin.', 409);
  if (record.network.port !== 0) invariant(Number(new URL(status.origin).port) === record.network.port, 'health_port_invalid', 'The service did not report the configured dashboard port.', 409);
  invariant(previousInstanceId === null || status.instanceId !== previousInstanceId, 'health_old_instance', 'The old service instance is still answering.', 409);
  invariant(previousPid === null || status.pid !== previousPid, 'health_old_pid', 'The old service process is still answering.', 409);
  return { instanceId: status.instanceId, pid: status.pid };
}

async function resetSystemd(record: InstallationRecord) {
  if (record.supervision === 'systemd') await execute('/usr/bin/systemctl', ['--user', 'reset-failed', path.basename(record.paths.unit)], { timeout: 10_000, maxBuffer: 65_536 });
}
async function waitForOldServiceToStop(socket: string, previousInstanceId: string | null, deadline: number) {
  while (Date.now() < deadline) {
    try {
      const status = await controlRequest(socket, 'status');
      if (previousInstanceId === null || status.instanceId === previousInstanceId) {
        await delay(PROBE_INTERVAL);
        continue;
      }
      return;
    } catch {
      return;
    }
  }
  throw new Error('The previous Canopy service did not stop before the health deadline.');
}

async function startDirect(record: InstallationRecord): Promise<ChildProcess> {
  const log = await open(path.join(record.paths.state, 'service.log'), 'a', 0o600);
  try {
    const child = spawn('/usr/bin/flock', ['--no-fork', '--wait', '10', '--conflict-exit-code', '73', path.join(record.paths.state, 'service.lock'), record.node, path.join(record.release, 'starter/src/service-main.js')], {
      stdio: ['ignore', log.fd, log.fd],
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', CANOPY_STATE_DIR: record.paths.state },
    });
    const started = Promise.withResolvers<void>();
    child.once('spawn', started.resolve);
    child.once('error', started.reject);
    await started.promise;
    return child;
  } finally {
    await log.close();
  }
}

async function waitForHealthy(record: InstallationRecord, version: string, previousInstanceId: string | null, previousPid: number | null, deadline: number, child?: ChildProcess) {
  let lastError: unknown;
  while (Date.now() < deadline) {
    if (child?.exitCode !== null && child?.exitCode !== undefined) throw new Error(`The direct candidate service exited with code ${child.exitCode}.`);
    try {
      const status = await controlRequest(record.paths.socket, 'status');
      return statusMatches(status, record, version, previousInstanceId, previousPid);
    } catch (error) {
      lastError = error;
      await delay(PROBE_INTERVAL);
    }
  }
  throw new Error(`The service did not report healthy ${version} readiness. ${errorMessage(lastError)}`.trim());
}

async function stopCandidate(record: InstallationRecord, expectedVersion: string, expectedInstanceId: string | null, child?: ChildProcess) {
  try {
    const status = await controlRequest(record.paths.socket, 'status');
    invariant(status.installationId === record.id && status.version === expectedVersion && status.instanceId === expectedInstanceId, 'health_stop_identity_mismatch', 'The candidate identity could not be proven before shutdown.', 409);
    await controlRequest(record.paths.socket, 'shutdown');
  } catch (error) {
    if (record.supervision === 'systemd') {
      await execute('/usr/bin/systemctl', ['--user', 'stop', path.basename(record.paths.unit)], { timeout: 10_000, maxBuffer: 65_536 });
      return;
    }
    if (child) {
      if (child.exitCode === null) child.kill('SIGTERM');
      return;
    }
    throw error;
  }
}

async function restore(record: InstallationRecord, operation: LifecycleOperation) {
  const raw = objectInput(JSON.parse(await readFile(path.join(operation.backup, 'installation.json'), 'utf8')));
  invariant(raw.schemaVersion === 2, 'invalid_backup', 'The lifecycle backup installation record is invalid.', 409);
  const previous = raw as unknown as InstallationRecord;
  await cp(path.join(operation.backup, 'bridge'), previous.bridge, { recursive: true, force: true });
  previous.release = operation.previous.release;
  previous.version = operation.previous.version;
  previous.revision = operation.previous.revision + 1;
  if (previous.supervision === 'systemd') await writeServiceUnit(previous);
  await writeInstallation(previous);
  return previous;
}

async function run(operationId: string) {
  const paths = installationPaths();
  let operation = await readLifecycleOperation(paths);
  invariant(operation && operation.operationId === operationId && operation.phase === 'activated', 'invalid_lifecycle_operation', 'The requested lifecycle operation is not awaiting health verification.', 409);
  const target = await readInstallation(paths);
  invariant(target.id === operation.installationId && target.version === operation.target.version && target.release === operation.target.release, 'lifecycle_target_mismatch', 'The active installation does not match the lifecycle target.', 409);
  const deadline = Date.now() + OPERATION_TIMEOUT;
  await waitForOldServiceToStop(target.paths.socket, operation.previous.instanceId, deadline);
  operation = { ...operation, phase: 'checking' };
  await writeOwnedOperation(target, operation);
  let targetIdentity: { instanceId: string; pid: number } | null = null;
  let targetProcess: ChildProcess | undefined;
  try {
    await resetSystemd(target);
    if (target.supervision === 'direct') targetProcess = await startDirect(target);
    else await ensureService(target);
    targetIdentity = await waitForHealthy(target, operation.target.version, operation.previous.instanceId, operation.previous.pid, Math.min(deadline, Date.now() + SERVICE_HEALTH_TIMEOUT), targetProcess);
    targetProcess?.unref();
    const receipt: LifecycleReceipt = { receiptId: randomUUID(), action: 'update', status: 'applied', simulated: false, revision: operation.target.revision, backup: operation.backup, retainedData: true, restartRequired: false, occurredAt: new Date().toISOString() };
    await writeOwnedOperation(target, { ...operation, phase: 'committed', receipt, error: undefined });
    return;
  } catch (error) {
    const current = await readLifecycleOperation(target.paths);
    const failure = errorMessage(error);
    invariant(current?.operationId === operation.operationId, 'stale_lifecycle_operation', 'A newer lifecycle operation owns the installation.', 409);
    operation = { ...operation, phase: 'rollback-started', error: failure };
    await writeOwnedOperation(target, operation);
    try {
      await stopCandidate(target, operation.target.version, targetIdentity?.instanceId ?? null, targetProcess);
      const previous = await restore(target, operation);
      await resetSystemd(previous);
      await ensureService(previous);
      await waitForHealthy(previous, previous.version, targetIdentity?.instanceId ?? operation.previous.instanceId, null, Date.now() + 10_000);
      const receipt: LifecycleReceipt = { receiptId: randomUUID(), action: 'update', status: 'rolled-back', simulated: false, revision: previous.revision, backup: operation.backup, retainedData: true, restartRequired: false, occurredAt: new Date().toISOString(), error: failure };
      await writeOwnedOperation(previous, { ...operation, phase: 'rolled-back', receipt, error: failure });
    } catch (rollbackError) {
      const receipt: LifecycleReceipt = { receiptId: randomUUID(), action: 'update', status: 'failed', simulated: false, revision: target.revision, backup: operation.backup, retainedData: true, restartRequired: false, occurredAt: new Date().toISOString(), error: `${failure}; rollback: ${errorMessage(rollbackError)}`.slice(0, 512) };
      try { await writeOwnedOperation(target, { ...operation, phase: 'rollback-failed', receipt, error: receipt.error }); } catch { /* A newer operation remains authoritative. */ }
      throw rollbackError;
    }
  }
}

const operationId = process.argv[2];
invariant(typeof operationId === 'string' && /^[a-f0-9-]{36}$/.test(operationId), 'invalid_lifecycle_operation', 'A lifecycle operation ID is required.', 400);
try {
  await run(operationId);
} catch (error) {
  console.error(errorMessage(error));
  process.exitCode = 1;
}
