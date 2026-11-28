import { invariant, type WorkItem, type Progress, type Project } from './contracts.ts';

export function isVerified(item: WorkItem): boolean {
  return item.observation === 'observed' && item.status === 'done'
    && item.verification?.state === 'passed'
    && item.verification.scopeRevision === item.revision
    && item.verification.evidenceIds.length > 0;
}

/** Count-based progress. Parents, milestones and cancelled branches never inflate work progress. */
export function rollup(items: WorkItem[], rootId?: string): Progress {
  const byId = new Map<string, WorkItem>();
  for (const item of items) {
    invariant(!byId.has(item.id), 'duplicate_item', 'Work item identities must be unique.');
    invariant(item.weight === undefined || (Number.isFinite(item.weight) && item.weight > 0), 'invalid_weight', 'Weights must be finite and positive.');
    byId.set(item.id, item);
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
  }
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
  const parents = new Set(scoped.map(x => x.parentId).filter(Boolean));
  const cancelled = (item: WorkItem) => {
    let current: WorkItem | undefined = item;
    while (current) {
      if (current.status === 'cancelled') return true;
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return false;
  };
  const result: Progress = {
    definedLeaves: 0, verifiedLeaves: 0, doneUnverifiedLeaves: 0, cancelledLeaves: 0,
    scopeGaps: 0, unobservedItems: 0, milestoneCount: 0,
    knownScopePercent: null, overallPercent: null, allKnownLeavesVerified: false,
    acceptedComplete: null, basis: 'verified-defined-leaves',
  };
  for (const item of scoped) {
    const leaf = !parents.has(item.id);
    if (cancelled(item)) { if (leaf && item.kind !== 'milestone') result.cancelledLeaves++; continue; }
    if (item.observation === 'unobserved') result.unobservedItems++;
    if (item.kind === 'milestone') { result.milestoneCount++; continue; }
    if (item.decomposition !== 'defined' || (leaf && item.kind === 'epic')) result.scopeGaps++;
    if (!leaf || item.decomposition !== 'defined' || item.observation !== 'observed' || item.kind === 'epic') continue;
    result.definedLeaves++;
    if (isVerified(item)) result.verifiedLeaves++;
    else if (item.status === 'done') result.doneUnverifiedLeaves++;
  }
  if (result.definedLeaves > 0) result.knownScopePercent = 100 * result.verifiedLeaves / result.definedLeaves;
  if (!result.scopeGaps && !result.unobservedItems) result.overallPercent = result.knownScopePercent;
  result.allKnownLeavesVerified = result.definedLeaves > 0 && result.knownScopePercent === 100;
  return result;
}

export function projectSummary(project: Project) {
  return { id: project.id, name: project.name, sourceMode: project.sourceMode,
    observation: project.sourceMode === 'unobserved'
      ? { state: 'unobserved', reason: 'No qualified task adapter is connected.' }
      : { state: 'fixture', reason: 'Bundled sample observations; no live OMP connection.' },
    progress: project.sourceMode === 'unobserved' ? null : rollup(project.items) };
}

export function readyItems(items: WorkItem[]): WorkItem[] {
  rollup(items); // Refuse malformed hierarchy before recommending work.
  const byId = new Map(items.map(x => [x.id, x] as const));
  const parents = new Set(items.map(x => x.parentId));
  const eligibleAncestors = (item: WorkItem) => {
    let parent = item.parentId ? byId.get(item.parentId) : undefined;
    while (parent) {
      if (parent.status === 'cancelled' || parent.status === 'blocked' || parent.blocker || parent.observation !== 'observed') return false;
      parent = parent.parentId ? byId.get(parent.parentId) : undefined;
    }
    return true;
  };
  return items.filter(item => item.observation === 'observed' && item.status === 'pending'
    && (item.kind === 'task' || item.kind === 'step') && eligibleAncestors(item)
    && item.decomposition === 'defined' && !parents.has(item.id) && !item.blocker
    && (item.dependsOn ?? []).every(id => { const dependency = byId.get(id); return !!dependency && isVerified(dependency); }));
}
