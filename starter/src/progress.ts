import { invariant, type WorkItem, type Progress, type Project } from './contracts.ts';
import type { SourceObservation } from './source-contracts.ts';

type GateState = 'passed' | 'failed' | 'unknown';
const unavailableSourceStates = new Set(['stale', 'disconnected', 'error', 'unknown', 'unobserved']);

function sourceAvailable(item: WorkItem): boolean {
  if (item.observation !== 'observed') return false;
  const state = item.sourceStatus?.trim().toLowerCase();
  return !state || !unavailableSourceStates.has(state);
}

function requiresEvidence(item: WorkItem): boolean {
  const contract = item.contract?.trim().toLowerCase().replace(/[_\s]+/g, '-');
  if (!contract) return true;
  return !(
    contract === 'none'
    || contract === 'not-required'
    || contract === 'acceptance-only'
    || contract === 'state-only'
    || contract.includes('no-evidence')
    || contract.includes('no-required-evidence')
    || contract.includes('evidence-not-required')
    || contract.includes('evidence-optional')
  );
}

function legacyVerified(item: WorkItem): boolean {
  const verification = item.verification;
  return sourceAvailable(item) && item.status === 'done'
    && verification?.state === 'passed'
    && verification.scopeRevision === item.revision
    && verification.evidenceIds.length > 0;
}

function authoritativeGate(item: WorkItem, hasChildren: boolean): GateState {
  const acceptance = item.acceptance;
  if (!acceptance) return 'unknown';
  if (!sourceAvailable(item) || !acceptance.sourceId
    || (item.sourceId !== undefined && item.sourceId !== acceptance.sourceId)
    || acceptance.revision !== item.revision) return 'unknown';
  if (acceptance.state === 'unknown') return 'unknown';
  if (acceptance.state === 'failed') return 'failed';
  if (acceptance.state === 'not-required') return 'passed';
  if (acceptance.state !== 'passed') return 'unknown';
  if (!hasChildren && item.kind !== 'milestone' && item.status !== 'done') return 'failed';
  if (acceptance.evidenceIds.length === 0 && requiresEvidence(item)) return 'failed';
  return 'passed';
}

function gateFor(item: WorkItem, hasChildren: boolean): GateState {
  if (item.acceptance) return authoritativeGate(item, hasChildren);
  if (!sourceAvailable(item)) return 'unknown';
  if (item.verification) return legacyVerified(item) ? 'passed' : 'failed';
  if (hasChildren || item.kind === 'milestone' || item.kind === 'epic') return 'unknown';
  return 'failed';
}

export function isVerified(item: WorkItem): boolean {
  if (item.acceptance) return authoritativeGate(item, false) === 'passed'
    && item.status === 'done';
  return legacyVerified(item);
}

interface Graph {
  byId: Map<string, WorkItem>;
  children: Map<string, WorkItem[]>;
}

function validateGraph(items: WorkItem[]): Graph {
  const byId = new Map<string, WorkItem>();
  const children = new Map<string, WorkItem[]>();
  for (const item of items) {
    invariant(!byId.has(item.id), 'duplicate_item', 'Work item identities must be unique.');
    invariant(item.weight === undefined || (Number.isFinite(item.weight) && item.weight > 0), 'invalid_weight', 'Weights must be finite and positive.');
    byId.set(item.id, item);
    if (item.parentId) {
      const siblings = children.get(item.parentId) ?? [];
      siblings.push(item);
      children.set(item.parentId, siblings);
    }
  }
  for (const item of items) {
    const seen = new Set([item.id]);
    let parent = item.parentId;
    while (parent) {
      invariant(byId.has(parent), 'orphan_item', 'A work item has a missing parent.');
      invariant(byId.get(parent)!.projectId === item.projectId, 'cross_project_parent', 'WBS parents must belong to the same project.');
      invariant(!seen.has(parent), 'cyclic_wbs', 'The WBS contains a cycle.');
      seen.add(parent);
      parent = byId.get(parent)!.parentId;
    }
    for (const dependencyId of item.dependsOn ?? []) {
      const dependency = byId.get(dependencyId);
      invariant(dependency, 'orphan_dependency', 'A work item has a missing dependency.');
      invariant(dependency.projectId === item.projectId, 'cross_project_dependency', 'Dependencies must belong to the same project.');
    }
  }
  const marks = new Map<string, 0 | 1 | 2>();
  const visit = (id: string): void => {
    const mark = marks.get(id);
    invariant(mark !== 1, 'cyclic_dependency', 'The dependency graph contains a cycle.');
    if (mark === 2) return;
    marks.set(id, 1);
    for (const dependencyId of byId.get(id)!.dependsOn ?? []) visit(dependencyId);
    marks.set(id, 2);
  };
  for (const item of items) visit(item.id);
  return { byId, children };
}

function isCancelled(item: WorkItem, byId: Map<string, WorkItem>): boolean {
  let current: WorkItem | undefined = item;
  while (current) {
    if (current.status === 'cancelled') return true;
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return false;
}

function combine(states: GateState[]): GateState {
  if (states.some(state => state === 'failed')) return 'failed';
  if (states.some(state => state === 'unknown')) return 'unknown';
  return 'passed';
}

function acceptedState(
  rootItems: WorkItem[],
  rootId: string | undefined,
  graph: Graph,
  cancelled: (item: WorkItem) => boolean,
): GateState | null {
  const scopedSet = new Set(rootItems.map(item => item.id));
  const active = rootItems.filter(item => !cancelled(item));
  if (!active.length) return null;
  const memo = new Map<string, GateState>();
  const evaluate = (item: WorkItem): GateState => {
    const cached = memo.get(item.id);
    if (cached) return cached;
    const children = (graph.children.get(item.id) ?? [])
      .filter(child => scopedSet.has(child.id) && !cancelled(child));
    const childState = combine(children.map(evaluate));
    if (item.decomposition !== 'defined' || (!children.length && item.kind === 'epic')) {
      memo.set(item.id, 'failed');
      return 'failed';
    }
    const own = gateFor(item, children.length > 0);
    const state = childState === 'failed' || own === 'failed'
      ? 'failed'
      : childState === 'unknown' || own === 'unknown'
        ? 'unknown'
        : 'passed';
    memo.set(item.id, state);
    return state;
  };
  const roots = rootId
    ? [graph.byId.get(rootId)!]
    : rootItems.filter(item => !item.parentId || !scopedSet.has(item.parentId));
  const states = roots.filter(item => !cancelled(item)).map(evaluate);
  if (!states.length) return null;
  if (!rootItems.some(item => !cancelled(item) && item.acceptance)) return null;
  return combine(states);
}

/** Count-based progress. Parents, milestones and cancelled branches never inflate work progress. */
export function rollup(items: WorkItem[], rootId?: string): Progress {
  const graph = validateGraph(items);
  const { byId } = graph;
  if (rootId) invariant(byId.has(rootId), 'missing_item', 'The selected item does not exist.', 404);
  const inScope = (item: WorkItem) => {
    if (!rootId) return true;
    let current: WorkItem | undefined = item;
    while (current) {
      if (current.id === rootId) return true;
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return false;
  };
  const scoped = items.filter(inScope);
  const parents = new Set<string>();
  for (const item of scoped) if (item.parentId) parents.add(item.parentId);
  const cancelled = (item: WorkItem) => isCancelled(item, byId);
  const result: Progress = {
    definedLeaves: 0, verifiedLeaves: 0, doneUnverifiedLeaves: 0, cancelledLeaves: 0,
    scopeGaps: 0, unobservedItems: 0, milestoneCount: 0,
    knownScopePercent: null, overallPercent: null, allKnownLeavesVerified: false,
    acceptedComplete: null, basis: 'verified-defined-leaves',
  };
  for (const item of scoped) {
    const leaf = !parents.has(item.id);
    if (item.kind === 'milestone') result.milestoneCount++;
    if (cancelled(item)) {
      if (leaf && item.kind !== 'milestone') result.cancelledLeaves++;
      continue;
    }
    if (item.observation === 'unobserved') result.unobservedItems++;
    if (item.kind === 'milestone') continue;
    if (item.decomposition !== 'defined' || (leaf && item.kind === 'epic')) result.scopeGaps++;
    if (!leaf || item.decomposition !== 'defined' || item.observation !== 'observed' || item.kind === 'epic') continue;
    result.definedLeaves++;
    if (isVerified(item)) result.verifiedLeaves++;
    else if (item.status === 'done') result.doneUnverifiedLeaves++;
  }
  if (result.definedLeaves > 0) result.knownScopePercent = 100 * result.verifiedLeaves / result.definedLeaves;
  if (!result.scopeGaps && !result.unobservedItems) result.overallPercent = result.knownScopePercent;
  result.allKnownLeavesVerified = result.definedLeaves > 0 && result.knownScopePercent === 100;
  const accepted = acceptedState(scoped, rootId, graph, cancelled);
  result.acceptedComplete = accepted === 'passed' ? true : accepted === 'failed' ? false : null;
  return result;
}
const SOURCE_STALE_AFTER_MS = 60_000;
export function sourceIsCurrent(source: SourceObservation): boolean {
  const lastSeen = Date.parse(source.lastSeenAt);
  return source.state === 'current' && Number.isFinite(lastSeen) && Date.now() - lastSeen <= SOURCE_STALE_AFTER_MS;
}
function latestSource(project: Project): SourceObservation | undefined {
  let latest: SourceObservation | undefined;
  let latestTime = Number.NEGATIVE_INFINITY;
  for (const source of project.sources ?? []) {
    const timestamp = Date.parse(source.receivedAt) || Date.parse(source.lastSeenAt) || 0;
    if (!latest || timestamp >= latestTime) {
      latest = source;
      latestTime = timestamp;
    }
  }
  return latest;
}

function sourceSnapshotAvailable(project: Project, source: SourceObservation): boolean {
  return project.items.length > 0 || source.revision !== null || source.sourceTime !== null;
}

export function projectSummary(project: Project) {
  if (project.sourceMode === 'fixture') {
    return {
      id: project.id, name: project.name, sourceMode: project.sourceMode,
      observation: { state: 'fixture' as const, reason: 'Bundled sample observations; no live OMP connection.' },
      progress: rollup(project.items),
    };
  }
  if (project.sourceMode === 'unobserved') {
    return {
      id: project.id, name: project.name, sourceMode: project.sourceMode,
      observation: { state: 'unobserved' as const, reason: 'No qualified task adapter is connected.' },
      progress: null,
    };
  }
  const source = latestSource(project);
  if (!source) {
    return {
      id: project.id, name: project.name, sourceMode: project.sourceMode,
      observation: { state: 'unobserved' as const, reason: 'No authoritative source observation has arrived.' },
      progress: null,
    };
  }
  const effectiveState = sourceIsCurrent(source) ? source.state : source.state === 'current' ? 'stale' : source.state;
  const observation = {
    state: effectiveState,
    reason: source.reason ?? (
      effectiveState === 'current' ? 'Authoritative source observation is current.'
        : effectiveState === 'stale' ? 'Source is stale; retaining last-known work progress.'
          : effectiveState === 'disconnected' ? 'Source is disconnected; retaining last-known work progress.'
            : 'Source reported an error.'
    ),
    sourceTime: source.sourceTime,
    lastSeenAt: source.lastSeenAt,
    sessionId: source.sessionId,
    generation: source.generation,
    revision: source.revision,
  };
  const progress = effectiveState === 'current' || effectiveState === 'stale' || effectiveState === 'disconnected'
    ? sourceSnapshotAvailable(project, source) ? rollup(project.items) : null
    : null;
  return { id: project.id, name: project.name, sourceMode: project.sourceMode, observation, progress };
}

export function prerequisiteSatisfied(items: WorkItem[], itemId: string): boolean {
  const graph = validateGraph(items);
  const target = graph.byId.get(itemId);
  if (!target) return false;
  const memo = new Map<string, boolean>();
  const walk = (item: WorkItem): boolean => {
    const cached = memo.get(item.id);
    if (cached !== undefined) return cached;
    if (isCancelled(item, graph.byId)) { memo.set(item.id, false); return false; }
    const children = graph.children.get(item.id) ?? [];
    const state = gateFor(item, children.length > 0) === 'passed'
      && children.filter(child => !isCancelled(child, graph.byId)).every(walk);
    memo.set(item.id, state);
    return state;
  };
  return walk(target);
}

export function readyItems(items: WorkItem[]): WorkItem[] {
  const graph = validateGraph(items);
  const parents = new Set(graph.children.keys());
  const eligibleAncestors = (item: WorkItem) => {
    let parent = item.parentId ? graph.byId.get(item.parentId) : undefined;
    while (parent) {
      if (parent.status === 'cancelled' || parent.status === 'blocked' || parent.blocker
        || !sourceAvailable(parent)) return false;
      parent = parent.parentId ? graph.byId.get(parent.parentId) : undefined;
    }
    return true;
  };
  return items.filter(item => sourceAvailable(item) && item.status === 'pending'
    && (item.kind === 'task' || item.kind === 'step') && eligibleAncestors(item)
    && item.decomposition === 'defined' && !parents.has(item.id) && !item.blocker
    && (item.dependsOn ?? []).every(id => prerequisiteSatisfied(items, id)));
}
