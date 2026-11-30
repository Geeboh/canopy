import { createHash } from 'node:crypto';
import { DomainError, invariant, objectInput, type Project, type Worker, type WorkerUsageObservation } from './contracts.ts';
import { normalizePiTasks } from './adapters/pi-tasks.ts';
import type { SourceIdentity, SourceObservation, TaskSourceProjection } from './source-contracts.ts';

const MAX_TASKS = 10_000;
const MAX_SESSION_ID = 512;
const MAX_GENERATION = 512;
const MAX_SOURCE_SESSIONS = 32;
const MAX_SOURCE_ORIGINS = MAX_SOURCE_SESSIONS * MAX_TASKS;

type RecordValue = Record<string, unknown>;

function record(value: unknown, label: string): RecordValue {
  try {
    return objectInput(value);
  } catch {
    throw new DomainError('invalid_source', `${label} must be an object.`);
  }
}
function boundedString(value: unknown, label: string, max: number): string {
  invariant(typeof value === 'string' && value.length > 0 && value.length <= max, 'invalid_source', `${label} is invalid.`);
  return value;
}
export type RuntimeWorkerState = 'running' | 'idle' | 'aborted' | 'unknown';
const MAX_WORKER_NAME = 200;
const RUNTIME_WORKER_ID_PREFIX = 'runtime:';

function workerName(value: unknown): string {
  const name = boundedString(value, 'worker name', MAX_WORKER_NAME);
  invariant(!/[\u0000-\u001f\u007f]/u.test(name), 'invalid_source', 'Worker name contains control characters.');
  return name;
}

function workerState(value: unknown): RuntimeWorkerState {
  invariant(value === 'running' || value === 'idle' || value === 'aborted' || value === 'unknown', 'invalid_source', 'Worker state is invalid.');
  return value;
}

export function runtimeWorkerId(projectId: string, sessionId: unknown): string {
  const session = boundedString(sessionId, 'worker session id', MAX_SESSION_ID);
  const identity = createHash('sha256').update(`${projectId}\0${session}`).digest('hex');
  return `${projectId}:worker:${RUNTIME_WORKER_ID_PREFIX}${identity}`;
}

function isRuntimeWorker(projectId: string, workerId: string): boolean {
  return workerId.startsWith(`${projectId}:worker:${RUNTIME_WORKER_ID_PREFIX}`);
}

export function observeRuntimeWorker(project: Project, sessionId: unknown, name: unknown, state: unknown, usage: WorkerUsageObservation | null = null): { changed: boolean; worker: Worker } {
  const session = boundedString(sessionId, 'worker session id', MAX_SESSION_ID);
  const worker = workerName(name);
  const nextState = workerState(state);
  const id = runtimeWorkerId(project.id, session);
  const existing = project.workers?.find(candidate => candidate.id === id);
  if (existing && !isRuntimeWorker(project.id, id) && existing.source === 'observed' && (existing.itemId !== null || existing.reportedUsage !== null)) {
    return { changed: false, worker: structuredClone(existing) };
  }
  if (usage !== null && existing?.source === 'unavailable') return { changed: false, worker: structuredClone(existing) };
  if (usage !== null && existing?.reportedUsage?.receiptId === usage.receiptId) return { changed: false, worker: structuredClone(existing) };
  const nextUsage = usage === null
    ? existing?.reportedUsage ?? null
    : existing?.reportedUsage?.receiptId === usage.receiptId
      ? existing.reportedUsage
      : { ...usage, workerId: id };
  const next: Worker = {
    id,
    projectId: project.id,
    name: worker,
    state: nextState,
    itemId: null,
    source: nextState === 'unknown' ? 'unavailable' : 'observed',
    fixture: false,
    reportedUsage: nextUsage,
  };
  const unchanged = existing
    && existing.name === next.name
    && existing.state === next.state
    && existing.itemId === next.itemId
    && existing.source === next.source
    && existing.fixture === next.fixture
    && existing.reportedUsage === next.reportedUsage;
  if (!unchanged) project.workers = [...(project.workers ?? []).filter(candidate => candidate.id !== id), next];
  const result = unchanged && existing ? existing : next;
  return { changed: !unchanged, worker: structuredClone(result) };

}
export function disconnectRuntimeWorker(project: Project, sessionId: unknown): { changed: boolean; worker: Worker | null } {
  const id = runtimeWorkerId(project.id, sessionId);
  const existing = project.workers?.find(candidate => candidate.id === id);
  if (!existing) return { changed: false, worker: null };
  if (!isRuntimeWorker(project.id, id) && existing.source === 'observed' && (existing.itemId !== null || existing.reportedUsage !== null)) {
    return { changed: false, worker: structuredClone(existing) };
  }
  const next: Worker = { ...existing, state: 'unknown', source: 'unavailable', itemId: null, reportedUsage: null };
  const unchanged = existing.state === next.state && existing.source === next.source && existing.itemId === next.itemId && existing.reportedUsage === next.reportedUsage;
  if (!unchanged) project.workers = [...(project.workers ?? []).filter(candidate => candidate.id !== id), next];
  return { changed: !unchanged, worker: structuredClone(unchanged ? existing : next) };
}



function sourceGeneration(project: Project, sessionId: string): string {
  return createHash('sha256').update(`${project.id}\0${sessionId}`).digest('hex');
}

function taskOrigins(project: Project, sessionId: string, snapshot: RecordValue): Record<string, string> {
  const state = record(snapshot.state, 'source state');
  const tasks = record(state.tasks, 'source tasks');
  const current = project.sourceOrigins?.[sessionId] ?? {};
  const origins: Record<string, string> = { ...current };
  const entries = Object.entries(tasks);
  invariant(entries.length <= MAX_TASKS, 'invalid_source', 'The source task count exceeds the supported limit.');
  for (const [rawTaskId, rawTask] of entries) {
    const task = record(rawTask, `source task ${rawTaskId}`);
    const createdAt = boundedString(task.createdAt, `source task ${rawTaskId}.createdAt`, 64);
    const derived = `pi-tasks:${rawTaskId}:${createdAt}`;
    if (origins[rawTaskId] !== undefined) {
      invariant(origins[rawTaskId] === derived, 'source_origin_changed', `Source task ${rawTaskId} changed immutable origin.`, 409);
      continue;
    }
    origins[rawTaskId] = derived;
  }
  return origins;
}

function sourceEvent(value: unknown): RecordValue {
  const snapshot = record(value, 'source event');
  invariant(snapshot.version === 1 && snapshot.widgetId === 'pi-tasks', 'invalid_source', 'Unsupported source event.');
  boundedString(snapshot.reason, 'source event reason', MAX_GENERATION);
  return snapshot;
}

export function sourceIdentity(project: Project, sessionId: unknown, snapshot: unknown): SourceIdentity {
  const session = boundedString(sessionId, 'source session id', MAX_SESSION_ID);
  const event = sourceEvent(snapshot);
  return { projectId: project.id, sessionId: session, taskOrigins: taskOrigins(project, session, event) };
}
function observedWorkers(projectId: string, observations: TaskSourceProjection['workers']): Worker[] {
  return observations.map(worker => ({ id: `${projectId}:worker:${worker.id}`, projectId, name: worker.name, state: worker.state, itemId: worker.itemId ? `${projectId}:${worker.itemId}` : null, source: 'observed', fixture: false, reportedUsage: worker.usage }));
}
export function observePiTasks(project: Project, sessionId: unknown, snapshot: unknown, receivedAt = new Date().toISOString()): TaskSourceProjection {
  const event = sourceEvent(snapshot);
  const identity = sourceIdentity(project, sessionId, event);
  const projection = normalizePiTasks(event, identity);
  const session = identity.sessionId;
  const existing = project.sources?.find((entry) => entry.sessionId === session);
  if (existing?.revision === projection.revision) {
    existing.state = 'current';
    existing.lastSeenAt = receivedAt;
    existing.reason = projection.warnings.length > 0 ? projection.warnings.join('; ') : null;
    return { ...projection, changed: false };
  }
  if (existing?.sourceTime !== null && existing?.sourceTime !== undefined) {
    if (projection.sourceTime === null) invariant(false, 'source_order_unknown', 'The source omitted ordering metadata for an existing observation.', 409);
    invariant(Date.parse(projection.sourceTime) > Date.parse(existing.sourceTime), 'stale_source', 'A source snapshot is not newer than the existing observation.', 409);
  }
  const generation = sourceGeneration(project, session);
  const observation: SourceObservation = {
    sessionId: session,
    generation,
    revision: projection.revision,
    state: 'current',
    sourceTime: projection.sourceTime,
    receivedAt,
    lastSeenAt: receivedAt,
    reason: projection.warnings.length > 0 ? projection.warnings.join('; ') : null,
  };
  project.items = structuredClone(projection.items);
  project.criteria = structuredClone(projection.criteria);
  project.evidence = structuredClone(projection.evidence);
  const runtime = project.workers?.filter(worker => isRuntimeWorker(project.id, worker.id)) ?? [];
  project.workers = [...observedWorkers(project.id, projection.workers), ...runtime];
  const nextSources = [
    ...(project.sources ?? []).filter((entry) => entry.sessionId !== session),
    observation,
  ].sort((left, right) => Date.parse(right.lastSeenAt) - Date.parse(left.lastSeenAt)).slice(0, MAX_SOURCE_SESSIONS);
  const activeSessions = new Set(nextSources.map((entry) => entry.sessionId));
  const nextOrigins = { ...(project.sourceOrigins ?? {}), [session]: identity.taskOrigins };
  project.sourceOrigins = Object.fromEntries(Object.entries(nextOrigins).filter(([key]) => activeSessions.has(key)));
  invariant(Object.values(project.sourceOrigins).reduce((total, origins) => total + Object.keys(origins).length, 0) <= MAX_SOURCE_ORIGINS, 'source_history_limit', 'Source origin history reached its bounded limit.', 409);
  project.sources = nextSources;
  project.sourceMode = 'live';
  project.sourceLabel = `Pi Tasks observation from session ${session}`;
  return { ...projection, changed: true };
}

export function disconnectSource(project: Project, sessionId: unknown, reason: string): void {
  const session = boundedString(sessionId, 'source session id', MAX_SESSION_ID);
  const sources = project.sources ?? [];
  const current = sources.find((entry) => entry.sessionId === session);
  invariant(current, 'missing_source', 'No observation exists for this source session.', 404);
  const now = new Date().toISOString();
  project.sources = sources.map((entry) => entry.sessionId === session
    ? { ...entry, state: 'disconnected', lastSeenAt: now, reason }
    : entry);
  disconnectRuntimeWorker(project, session);
  project.workers = project.workers?.map(worker => isRuntimeWorker(project.id, worker.id)
    ? worker
    : { ...worker, state: 'unknown', source: 'unavailable', reportedUsage: null });
}
