import type { WorkItem, WorkerUsageReceipt } from './contracts.ts';

export interface SourceIdentity {
  projectId: string;
  sessionId: string;
  taskOrigins: Record<string, string>;
}

export interface SourceCriterion {
  id: string;
  workItemId: string;
  sourceId: string;
  text: string;
  state: 'passed' | 'failed' | 'unknown' | 'not-required';
  evidenceIds: string[];
}

export interface SourceEvidence {
  id: string;
  workItemId: string;
  sourceId: string;
  sourceRevision: string;
  sourceTime: string;
  kind: string;
  level: string;
  summary: string;
  state: 'passed' | 'failed' | 'unknown';
  references: string[];
  verifier: string;
  command: string | null;
  observedOutput: string | null;
  supersedes: string[];
}
export interface SourceWorkerObservation {
  id: string;
  name: string;
  state: 'running' | 'idle' | 'parked' | 'aborted' | 'unknown';
  itemId: string | null;
  usage: WorkerUsageReceipt | null;
}

export interface TaskSourceProjection {
  changed?: boolean;
  items: WorkItem[];
  criteria: SourceCriterion[];
  evidence: SourceEvidence[];
  activeItemId: string | null;
  sourceTime: string | null;
  revision: string;
  warnings: string[];
  workers: SourceWorkerObservation[];
}

export interface SourceObservation {
  sessionId: string;
  generation: string;
  revision: string | null;
  state: 'current' | 'stale' | 'disconnected' | 'error';
  sourceTime: string | null;
  receivedAt: string;
  lastSeenAt: string;
  reason: string | null;
}
