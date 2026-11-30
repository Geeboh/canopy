import type { SourceCriterion, SourceEvidence, SourceObservation } from './source-contracts.ts';

/** Proposed Canopy contracts. They are NOT claims about installed OMP APIs. */
export type WorkStatus = 'pending' | 'active' | 'blocked' | 'review' | 'done' | 'cancelled';
export interface AcceptanceFact {
  state: 'passed' | 'failed' | 'unknown' | 'not-required';
  revision: number;
  sourceId: string;
  criterionIds: string[];
  evidenceIds: string[];
  reasons: string[];
}
export interface WorkItem {
  id: string;
  displayId: string;
  projectId: string;
  parentId: string | null;
  title: string;
  kind: 'epic' | 'task' | 'step' | 'milestone';
  status: WorkStatus;
  observation: 'observed' | 'unobserved';
  decomposition: 'defined' | 'needs-breakdown' | 'unknown';
  revision: number;
  weight?: number;
  verification?: { state: 'passed' | 'failed' | 'unverified'; evidenceIds: string[]; scopeRevision: number };
  dependsOn?: string[];
  blocker?: string;
  sourceId?: string;
  sourceStatus?: string;
  contract?: string;
  acceptance?: AcceptanceFact;
}
export interface Progress {
  definedLeaves: number;
  verifiedLeaves: number;
  doneUnverifiedLeaves: number;
  cancelledLeaves: number;
  scopeGaps: number;
  unobservedItems: number;
  knownScopePercent: number | null;
  overallPercent: number | null;
  allKnownLeavesVerified: boolean;
  acceptedComplete: boolean | null;
  milestoneCount: number;
  basis: 'verified-defined-leaves';
}
export interface Project {
  id: string;
  name: string;
  sourceMode: 'fixture' | 'unobserved' | 'live';
  sourceLabel: string;
  items: WorkItem[];
  rootId?: string;
  directoryIdentity?: string;
  relativePath?: string;
  metadata?: ProjectMetadata;
  criteria?: SourceCriterion[];
  evidence?: SourceEvidence[];
  sources?: SourceObservation[];
  sourceOrigins?: Record<string, Record<string, string>>;
  workers?: Worker[];
}
/** Administrative lifecycle and ownership are separate from observed task activity. */
export interface ProjectMetadata {
  owner: string | null;
  ownerSource: 'user-configured' | 'unassigned' | 'fixture';
  lifecycleState: 'active' | 'paused' | 'archived';
  lastUpdateAt: string | null;
  git: null | {
    branch: string | null;
    head: string | null;
    lastCommitAt: string | null;
    remote: string | null; // Production adapter must strip credentials before storage/serialization.
    ahead: number | null;
    behind: number | null;
    aheadBehindAsOf: string | null;
    lastPushAt: string | null; // Never inferred from a commit timestamp.
  };
  fileMetrics: null | {
    trackedOrIncludedCount: number;
    logicalBytes: number;
    observedAt: string;
    baselineAt: string | null;
    baselineFiles: number | null;
    baselineBytes: number | null;
    deltaFiles: number | null;
    deltaBytes: number | null;
    policyId: string;
    coverage: 'fixture' | 'complete' | 'partial';
  };
}
export interface WorkerUsageReceipt {
  receiptId: string;
  workerId: string;
  sourceId: string;
  observedAt: string;
  periodStart: string | null;
  periodEnd: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  cost: number | null;
  currency: string | null;
  coverage: 'complete' | 'partial' | 'unknown';
}
export type WorkerUsageObservation = Omit<WorkerUsageReceipt, 'workerId'>;
export interface UsageSummary {
  state: 'observed' | 'fixture' | 'unknown';
  receiptCount: number;
  sourceIds: string[];
  periodStart: string | null;
  periodEnd: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  cost: number | null;
  currency: string | null;
  coverage: 'complete' | 'partial' | 'unknown';
}
export interface Worker {
  id: string;
  projectId: string;
  name: string;
  state: 'running' | 'idle' | 'parked' | 'aborted' | 'unknown';
  itemId: string | null;
  source: 'observed' | 'fixture' | 'unavailable';
  fixture: boolean;
  reportedUsage: WorkerUsageReceipt | null;
}
export interface Capability {
  id: string;
  state: 'fixture' | 'unsupported' | 'available';
  reason: string;
}
export interface SetupState {
  state: 'not-configured' | 'ready' | 'needs-attention';
  step: 'base-roots' | 'import' | 'complete';
  revision: number;
}
export interface DomainEvent {
  schemaVersion: 1;
  cursor: string;
  type: string;
  occurredAt: string;
  projectId?: string;
  payload: unknown;
}
export class DomainError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.status = status;
  }
}
export function invariant(condition: unknown, code: string, message: string, status = 400): asserts condition {
  if (!condition) throw new DomainError(code, message, status);
}
export function objectInput(value: unknown): Record<string, unknown> {
  invariant(!!value && typeof value === 'object' && !Array.isArray(value), 'invalid_input', 'Expected an object.');
  return value as Record<string, unknown>;
}
