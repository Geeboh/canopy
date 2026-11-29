import { createHash } from 'node:crypto';
import type { WorkItem } from '../contracts.ts';
import type {
  SourceCriterion,
  SourceEvidence,
  SourceIdentity,
  SourceWorkerObservation,
  TaskSourceProjection,
} from '../source-contracts.ts';

type RecordValue = Record<string, unknown>;
type TaskStatus = 'pending' | 'active' | 'blocked' | 'review' | 'done' | 'cancelled';
type StepStatus = 'pending' | 'active' | 'done' | 'skipped';
type CriterionStatus = 'pending' | 'satisfied' | 'failed' | 'skipped' | 'passed' | 'unknown' | 'not-required';
type EvidencePassed = boolean | 'unknown';

type ParsedQuality = {
  source: string;
  reproducible: boolean;
  verifier: string;
  artifactRefs: string[];
  command: string | null;
  observedOutput: string | null;
};

type ParsedEvidence = {
  rawId: string;
  id: string;
  taskRawId: string;
  type: string;
  level: string;
  summary: string;
  passed: EvidencePassed;
  references: string[];
  quality: ParsedQuality;
  createdAt: string;
  supersedes: string[];
  qualityIssues: string[];
};

type ParsedCriterion = {
  rawId: string;
  id: string;
  text: string;
  status: CriterionStatus;
  evidenceIds: string[];
  note: string | undefined;
};

type ParsedStep = {
  rawId: string;
  id: string;
  taskRawId: string;
  text: string;
  expectedOutput: string;
  status: StepStatus;
  decompositionStatus: 'needs_breakdown' | 'breaking_down' | 'atomic' | 'deferred';
  parentStepId: string | undefined;
  childStepIds: string[];
  depth: number;
  evidenceIds: string[];
  criterionIds: string[];
  evidenceRequired: boolean;
};

type ParsedBlocker = {
  reason: string;
  resolvedAt: string | undefined;
};

type ParsedTask = {
  rawId: string;
  id: string;
  origin: string;
  title: string;
  objective: string;
  status: TaskStatus;
  parentId: string | undefined;
  dependencies: string[];
  planSteps: ParsedStep[];
  criteria: ParsedCriterion[];
  evidence: ParsedEvidence[];
  blockers: ParsedBlocker[];
  warnings: string[];
};

type Bounds = {
  strings: number;
  characters: number;
  containers: number;
};

type AcceptanceResult = {
  state: 'passed' | 'failed' | 'unknown' | 'not-required';
  evidenceIds: string[];
  criterionIds: string[];
  reasons: string[];
};

const MAX_TASKS = 10_000;
const MAX_STEPS = 100_000;
const MAX_CRITERIA = 100_000;
const MAX_EVIDENCE = 100_000;
const MAX_ARRAY_LENGTH = 100_000;
const MAX_OBJECT_KEYS = 100_000;
const MAX_CONTAINERS = 1_000_000;
const MAX_DEPTH = 64;
const MAX_STRINGS = 1_000_000;
const MAX_STRING_CHARACTERS = 32_000_000;
const MAX_ID_LENGTH = 512;
const MAX_TEXT_LENGTH = 16_384;
const MAX_EVIDENCE_SUMMARY_LENGTH = 500;
const MAX_EVIDENCE_REFERENCE_LENGTH = 300;
const MAX_EVIDENCE_OUTPUT_LENGTH = 1_000;
const SHA256_LENGTH = 64;

const TASK_STATUSES = new Set<TaskStatus>(['pending', 'active', 'blocked', 'review', 'done', 'cancelled']);
const STEP_STATUSES = new Set<StepStatus>(['pending', 'active', 'done', 'skipped']);
const CRITERION_STATUSES = new Set<CriterionStatus>([
  'pending',
  'satisfied',
  'failed',
  'skipped',
  'passed',
  'unknown',
  'not-required',
]);
const VERIFIERS = new Set(['agent', 'tool', 'user', 'external']);
const BLOCKED_BY = new Set(['user', 'external', 'environment', 'dependency', 'ambiguity']);
const EVIDENCE_TYPES_REQUIRING_OUTPUT = new Set(['command', 'test', 'dogfood']);
const DECOMPOSITION_STATUSES = new Set<ParsedStep['decompositionStatus']>(['needs_breakdown', 'breaking_down', 'atomic', 'deferred']);

function isRecord(value: unknown): value is RecordValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function has(record: RecordValue, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function fail(message: string): never {
  throw new Error(`pi-tasks normalization failed: ${message}`);
}

function object(value: unknown, label: string): RecordValue {
  if (!isRecord(value)) fail(`${label} must be an object`);
  return value;
}

function boundedString(value: unknown, label: string, max: number, required = true): string {
  if (typeof value !== 'string') fail(`${label} must be a string`);
  if (value.length > max) fail(`${label} exceeds ${max} characters`);
  if (required && value.trim().length === 0) fail(`${label} must not be blank`);
  return value;
}

function id(value: unknown, label: string): string {
  const result = boundedString(value, label, MAX_ID_LENGTH);
  if (result.includes('\u0000')) fail(`${label} contains a NUL`);
  return result;
}

function optionalString(record: RecordValue, key: string, label: string, max = MAX_TEXT_LENGTH): string | undefined {
  if (!has(record, key) || record[key] === undefined || record[key] === null) return undefined;
  return boundedString(record[key], label, max);
}

function nullableString(record: RecordValue, key: string, label: string, max = MAX_TEXT_LENGTH): string | null {
  if (!has(record, key) || record[key] === undefined || record[key] === null) return null;
  return boundedString(record[key], label, max);
}

function requiredString(record: RecordValue, key: string, label: string, max = MAX_TEXT_LENGTH): string {
  if (!has(record, key)) fail(`${label} is missing`);
  return boundedString(record[key], label, max);
}

function requiredBoolean(record: RecordValue, key: string, label: string): boolean {
  if (typeof record[key] !== 'boolean') fail(`${label} must be a boolean`);
  return record[key] as boolean;
}

function requiredNumber(record: RecordValue, key: string, label: string): number {
  if (typeof record[key] !== 'number' || !Number.isSafeInteger(record[key])) {
    fail(`${label} must be a safe integer`);
  }
  return record[key] as number;
}

function requiredArray(record: RecordValue, key: string, label: string): unknown[] {
  if (!has(record, key) || !Array.isArray(record[key])) fail(`${label} must be an array`);
  const result = record[key] as unknown[];
  if (result.length > MAX_ARRAY_LENGTH) fail(`${label} exceeds ${MAX_ARRAY_LENGTH} entries`);
  return result;
}

function optionalArray(record: RecordValue, key: string, label: string): unknown[] | undefined {
  if (!has(record, key) || record[key] === undefined || record[key] === null) return undefined;
  return requiredArray(record, key, label);
}

function enumValue<T extends string>(value: unknown, label: string, values: Set<T>): T {
  if (typeof value !== 'string' || !values.has(value as T)) fail(`${label} has an unsupported value`);
  return value as T;
}

function uniqueStrings(values: string[], label: string): string[] {
  if (new Set(values).size !== values.length) fail(`${label} contains duplicate values`);
  return values;
}

function stringArray(values: unknown[], label: string, max = MAX_ID_LENGTH): string[] {
  return values.map((value, index) => boundedString(value, `${label}[${index}]`, max));
}

function isoTimestamp(value: unknown, label: string): string {
  const timestamp = boundedString(value, label, 64);
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString() !== timestamp) {
    fail(`${label} must be an ISO timestamp`);
  }
  return timestamp;
}

function optionalIsoTimestamp(record: RecordValue, key: string, label: string): string | undefined {
  if (!has(record, key) || record[key] === undefined || record[key] === null) return undefined;
  return isoTimestamp(record[key], label);
}

function parsePassed(value: unknown, label: string): EvidencePassed {
  if (value === 'unknown') return value;
  if (typeof value === 'boolean') return value;
  fail(`${label} must be true, false, or unknown`);
}

function preflight(value: unknown, label: string, bounds: Bounds, depth = 0, active = new Set<object>()): void {
  if (value === undefined || value === null || typeof value === 'boolean') return;
  if (typeof value === 'string') {
    if (value.length > MAX_TEXT_LENGTH * 2) fail(`${label} exceeds bounded string length`);
    bounds.strings += 1;
    bounds.characters += value.length;
    if (bounds.strings > MAX_STRINGS) fail(`snapshot exceeds ${MAX_STRINGS} strings`);
    if (bounds.characters > MAX_STRING_CHARACTERS) fail(`snapshot exceeds bounded string data`);
    return;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail(`${label} contains a non-finite number`);
    return;
  }
  if (typeof value !== 'object') fail(`${label} contains an unsupported value`);
  if (depth > MAX_DEPTH) fail(`${label} exceeds maximum nesting depth`);
  if (active.has(value)) fail(`${label} contains a cyclic object`);
  active.add(value);
  try {
    bounds.containers += 1;
    if (bounds.containers > MAX_CONTAINERS) fail(`snapshot exceeds bounded containers`);
    if (Array.isArray(value)) {
      if (value.length > MAX_ARRAY_LENGTH) fail(`${label} exceeds ${MAX_ARRAY_LENGTH} entries`);
      for (const [index, entry] of value.entries()) preflight(entry, `${label}[${index}]`, bounds, depth + 1, active);
    } else {
      if (!isRecord(value)) fail(`${label} contains a non-plain object`);
      const keys = Object.keys(value);
      if (keys.length > MAX_OBJECT_KEYS) fail(`${label} exceeds ${MAX_OBJECT_KEYS} fields`);
      for (const key of keys) {
        preflight(key, `${label}.<key>`, bounds, depth + 1, active);
        preflight(value[key], `${label}.${key}`, bounds, depth + 1, active);
      }
    }
  } finally {
    active.delete(value);
  }
}

function stable(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value) ?? 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((entry) => stable(entry)).join(',')}]`;
  if (!isRecord(value)) fail('cannot hash a non-plain value');
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
    .join(',')}}`;
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function sourceId(prefix: 'w' | 'c' | 'e', projectId: string, origin: string, kind: string, rawId: string): string {
  return `${prefix}_${sha256(stable([projectId, origin, kind, rawId]))}`;
}

function contractRevision(value: unknown): number {
  const digest = sha256(stable(value));
  const revision = Number.parseInt(digest.slice(0, 13), 16);
  return Number.isSafeInteger(revision) && revision > 0 ? revision : 1;
}

function sourceStatusToWorkStatus(status: TaskStatus | StepStatus): WorkItem['status'] {
  return status === 'skipped' ? 'cancelled' : status;
}

function criterionState(status: CriterionStatus): SourceCriterion['state'] {
  if (status === 'satisfied' || status === 'passed') return 'passed';
  if (status === 'failed') return 'failed';
  if (status === 'skipped' || status === 'not-required') return 'not-required';
  return 'unknown';
}

function decomposition(status: ParsedStep['decompositionStatus'], sourceStatus: TaskStatus | StepStatus): WorkItem['decomposition'] {
  if (sourceStatus === 'cancelled' || sourceStatus === 'skipped') return 'defined';
  return status === 'atomic' ? 'defined' : 'needs-breakdown';
}

function parseQuality(value: unknown, label: string): ParsedQuality {
  const quality = object(value, label);
  const artifactRefs = uniqueStrings(
    stringArray(requiredArray(quality, 'artifactRefs', `${label}.artifactRefs`), `${label}.artifactRefs`, MAX_EVIDENCE_REFERENCE_LENGTH),
    `${label}.artifactRefs`,
  );
  const command = nullableString(quality, 'command', `${label}.command`, MAX_EVIDENCE_REFERENCE_LENGTH);
  const observedOutput = nullableString(quality, 'observedOutput', `${label}.observedOutput`, MAX_EVIDENCE_OUTPUT_LENGTH);
  return {
    source: boundedString(quality.source, `${label}.source`, MAX_EVIDENCE_REFERENCE_LENGTH, false),
    reproducible: requiredBoolean(quality, 'reproducible', `${label}.reproducible`),
    verifier: enumValue(quality.verifier, `${label}.verifier`, VERIFIERS),
    artifactRefs,
    command,
    observedOutput,
  };
}

function semanticQualityIssues(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!isRecord(value)) return ['semantic assessment is malformed'];
  const decision = value.decision;
  const confidence = value.confidence;
  const issues = value.issues;
  if (typeof decision !== 'string' || (decision !== 'supported' && decision !== 'unsupported' && decision !== 'uncertain')) {
    return ['semantic assessment decision is invalid'];
  }
  if (typeof confidence !== 'number' || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    return ['semantic assessment confidence is invalid'];
  }
  if (!Array.isArray(issues) || !issues.every((issue) => typeof issue === 'string')) {
    return ['semantic assessment issues are invalid'];
  }
  if (decision !== 'supported' || confidence < 0.7 || issues.length > 0) return ['semantic assessment is not supported'];
  return [];
}

function evidenceQualityIssues(raw: RecordValue, evidence: ParsedEvidence): string[] {
  const issues: string[] = [];
  if (!evidence.quality.source.trim()) issues.push('quality source is missing');
  if (!evidence.quality.reproducible) issues.push('evidence is not reproducible');
  if (evidence.quality.artifactRefs.length === 0) issues.push('artifact references are missing');
  if (EVIDENCE_TYPES_REQUIRING_OUTPUT.has(evidence.type) && !evidence.quality.observedOutput?.trim()) {
    issues.push('observed output is missing');
  }
  if (evidence.type === 'command' && !evidence.quality.command?.trim()) issues.push('command is missing');
  if (evidence.passed === true && evidence.type !== 'note' && evidence.level === 'not_verified') {
    issues.push('passing evidence is not verified');
  }
  if (evidence.type !== 'note' && evidence.references.length === 0) issues.push('trace references are missing');
  if (evidence.passed === true) issues.push(...semanticQualityIssues(raw.semanticAssessment));
  return issues;
}

function parseEvidence(projectId: string, taskRawId: string, origin: string, value: unknown, index: number): ParsedEvidence {
  const raw = object(value, `task ${taskRawId} evidence[${index}]`);
  const rawId = id(raw.id, `task ${taskRawId} evidence[${index}].id`);
  const taskId = requiredString(raw, 'taskId', `task ${taskRawId} evidence[${index}].taskId`, MAX_ID_LENGTH);
  if (taskId !== taskRawId) fail(`evidence ${rawId} has the wrong task owner`);
  const type = requiredString(raw, 'type', `evidence ${rawId}.type`, MAX_ID_LENGTH);
  const level = requiredString(raw, 'level', `evidence ${rawId}.level`, MAX_ID_LENGTH);
  const summary = requiredString(raw, 'summary', `evidence ${rawId}.summary`, MAX_EVIDENCE_SUMMARY_LENGTH);
  const references = uniqueStrings(
    stringArray(requiredArray(raw, 'references', `evidence ${rawId}.references`), `evidence ${rawId}.references`, MAX_EVIDENCE_REFERENCE_LENGTH),
    `evidence ${rawId}.references`,
  );
  const quality = parseQuality(raw.quality, `evidence ${rawId}.quality`);
  const evidence: ParsedEvidence = {
    rawId,
    id: sourceId('e', projectId, origin, 'evidence', rawId),
    taskRawId,
    type,
    level,
    summary,
    passed: parsePassed(raw.passed, `evidence ${rawId}.passed`),
    references,
    quality,
    createdAt: isoTimestamp(raw.createdAt, `evidence ${rawId}.createdAt`),
    supersedes: uniqueStrings(
      stringArray(optionalArray(raw, 'supersedes', `evidence ${rawId}.supersedes`) ?? [], `evidence ${rawId}.supersedes`),
      `evidence ${rawId}.supersedes`,
    ),
    qualityIssues: [],
  };
  evidence.qualityIssues = evidenceQualityIssues(raw, evidence);
  return evidence;
}


function parseCriterion(projectId: string, taskRawId: string, origin: string, value: unknown, index: number): ParsedCriterion {
  const raw = object(value, `task ${taskRawId} criterion[${index}]`);
  const rawId = id(raw.id, `task ${taskRawId} criterion[${index}].id`);
  return {
    rawId,
    id: sourceId('c', projectId, origin, 'criterion', rawId),
    text: requiredString(raw, 'text', `criterion ${rawId}.text`),
    status: enumValue(raw.status, `criterion ${rawId}.status`, CRITERION_STATUSES),
    evidenceIds: uniqueStrings(
      stringArray(requiredArray(raw, 'evidenceIds', `criterion ${rawId}.evidenceIds`), `criterion ${rawId}.evidenceIds`),
      `criterion ${rawId}.evidenceIds`,
    ),
    note: optionalString(raw, 'note', `criterion ${rawId}.note`),
  };
}

function parseStep(projectId: string, taskRawId: string, origin: string, value: unknown, index: number): ParsedStep {
  const raw = object(value, `task ${taskRawId} step[${index}]`);
  const rawId = id(raw.id, `task ${taskRawId} step[${index}].id`);
  const taskId = requiredString(raw, 'taskId', `step ${rawId}.taskId`, MAX_ID_LENGTH);
  if (taskId !== taskRawId) fail(`step ${rawId} has the wrong task owner`);
  const parentStepIdValue = nullableString(raw, 'parentStepId', `step ${rawId}.parentStepId`, MAX_ID_LENGTH);
  return {
    rawId,
    id: sourceId('w', projectId, origin, 'step', rawId),
    taskRawId,
    text: requiredString(raw, 'text', `step ${rawId}.text`),
    expectedOutput: requiredString(raw, 'expectedOutput', `step ${rawId}.expectedOutput`),
    status: enumValue(raw.status, `step ${rawId}.status`, STEP_STATUSES),
    decompositionStatus: enumValue(raw.decompositionStatus, `step ${rawId}.decompositionStatus`, DECOMPOSITION_STATUSES),
    parentStepId: parentStepIdValue ?? undefined,
    childStepIds: uniqueStrings(
      stringArray(requiredArray(raw, 'childStepIds', `step ${rawId}.childStepIds`), `step ${rawId}.childStepIds`),
      `step ${rawId}.childStepIds`,
    ),
    depth: requiredNumber(raw, 'depth', `step ${rawId}.depth`),
    evidenceIds: uniqueStrings(
      stringArray(requiredArray(raw, 'evidenceIds', `step ${rawId}.evidenceIds`), `step ${rawId}.evidenceIds`),
      `step ${rawId}.evidenceIds`,
    ),
    criterionIds: uniqueStrings(
      stringArray(requiredArray(raw, 'criterionIds', `step ${rawId}.criterionIds`), `step ${rawId}.criterionIds`),
      `step ${rawId}.criterionIds`,
    ),
    evidenceRequired: requiredBoolean(raw, 'evidenceRequired', `step ${rawId}.evidenceRequired`),
  };
}

function parseBlockers(taskRawId: string, value: unknown): ParsedBlocker[] {
  const blockers = Array.isArray(value) ? value : fail(`task ${taskRawId}.blockers must be an array`);
  if (blockers.length > MAX_ARRAY_LENGTH) fail(`task ${taskRawId}.blockers exceeds ${MAX_ARRAY_LENGTH} entries`);
  return blockers.map((entry, index) => {
    const raw = object(entry, `task ${taskRawId} blocker[${index}]`);
    const blockerTaskId = requiredString(raw, 'taskId', `task ${taskRawId} blocker[${index}].taskId`, MAX_ID_LENGTH);
    if (blockerTaskId !== taskRawId) fail(`blocker on task ${taskRawId} has the wrong task owner`);
    enumValue(raw.blockedBy, `task ${taskRawId} blocker[${index}].blockedBy`, BLOCKED_BY);
    requiredString(raw, 'neededToUnblock', `task ${taskRawId} blocker[${index}].neededToUnblock`);
    requiredString(raw, 'id', `task ${taskRawId} blocker[${index}].id`, MAX_ID_LENGTH);
    const resolvedAt = optionalIsoTimestamp(raw, 'resolvedAt', `task ${taskRawId} blocker[${index}].resolvedAt`);
    isoTimestamp(raw.since, `task ${taskRawId} blocker[${index}].since`);
    return {
      reason: requiredString(raw, 'reason', `task ${taskRawId} blocker[${index}].reason`),
      resolvedAt,
    };
  });
}

function parseTask(projectId: string, rawId: string, origin: string, value: unknown): ParsedTask {
  const raw = object(value, `task ${rawId}`);
  if (id(raw.id, `task ${rawId}.id`) !== rawId) fail(`task map key ${rawId} does not match task.id`);
  const parentIdValue = nullableString(raw, 'parentId', `task ${rawId}.parentId`, MAX_ID_LENGTH);
  const dependencies = uniqueStrings(
    stringArray(requiredArray(raw, 'dependencies', `task ${rawId}.dependencies`), `task ${rawId}.dependencies`),
    `task ${rawId}.dependencies`,
  );
  const planStepsRaw = requiredArray(raw, 'planSteps', `task ${rawId}.planSteps`);
  const criteriaRaw = requiredArray(raw, 'acceptanceCriteria', `task ${rawId}.acceptanceCriteria`);
  if (criteriaRaw.length === 0) fail(`task ${rawId} has no acceptance criteria`);
  const evidenceRaw = requiredArray(raw, 'evidence', `task ${rawId}.evidence`);
  const warnings = stringArray(requiredArray(raw, 'warnings', `task ${rawId}.warnings`), `task ${rawId}.warnings`, MAX_TEXT_LENGTH);
  const blockers = parseBlockers(rawId, raw.blockers);
  isoTimestamp(raw.createdAt, `task ${rawId}.createdAt`);
  isoTimestamp(raw.updatedAt, `task ${rawId}.updatedAt`);
  const planSteps = planStepsRaw.map((entry, index) => parseStep(projectId, rawId, origin, entry, index));
  const criteria = criteriaRaw.map((entry, index) => parseCriterion(projectId, rawId, origin, entry, index));
  const evidence = evidenceRaw.map((entry, index) => parseEvidence(projectId, rawId, origin, entry, index));
  return {
    rawId,
    id: sourceId('w', projectId, origin, 'task', rawId),
    origin,
    title: requiredString(raw, 'title', `task ${rawId}.title`),
    objective: requiredString(raw, 'objective', `task ${rawId}.objective`),
    status: enumValue(raw.status, `task ${rawId}.status`, TASK_STATUSES),
    parentId: parentIdValue ?? undefined,
    dependencies,
    planSteps,
    criteria,
    evidence,
    blockers,
    warnings,
  };
}

function assertAcyclic(graph: Map<string, string[]>, label: string): void {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (node: string): void => {
    if (visiting.has(node)) fail(`${label} contains a cycle`);
    if (visited.has(node)) return;
    visiting.add(node);
    for (const next of graph.get(node) ?? []) visit(next);
    visiting.delete(node);
    visited.add(node);
  };
  for (const node of graph.keys()) visit(node);
}

function validateTaskRelationships(tasks: ParsedTask[]): void {
  const taskMap = new Map(tasks.map((task) => [task.rawId, task]));
  const origins = new Set<string>();
  const parentGraph = new Map<string, string[]>();
  const dependencyGraph = new Map<string, string[]>();
  for (const task of tasks) {
    if (origins.has(task.origin)) fail(`task origin ${task.origin} is reused in one project`);
    origins.add(task.origin);
    if (task.parentId !== undefined) {
      if (!taskMap.has(task.parentId)) fail(`task ${task.rawId} has a dangling parent`);
      if (task.parentId === task.rawId) fail(`task ${task.rawId} is its own parent`);
      parentGraph.set(task.rawId, [task.parentId]);
    } else {
      parentGraph.set(task.rawId, []);
    }
    for (const dependency of task.dependencies) {
      if (!taskMap.has(dependency)) fail(`task ${task.rawId} has a dangling dependency`);
    }
    dependencyGraph.set(task.rawId, [...task.dependencies]);
    const stepMap = new Map(task.planSteps.map((step) => [step.rawId, step]));
    if (stepMap.size !== task.planSteps.length) fail(`task ${task.rawId} has duplicate plan step IDs`);
    const criterionMap = new Map(task.criteria.map((criterion) => [criterion.rawId, criterion]));
    if (criterionMap.size !== task.criteria.length) fail(`task ${task.rawId} has duplicate criterion IDs`);
    const evidenceMap = new Map(task.evidence.map((entry) => [entry.rawId, entry]));
    if (evidenceMap.size !== task.evidence.length) fail(`task ${task.rawId} has duplicate evidence IDs`);
    for (const criterion of task.criteria) {
      for (const evidenceId of criterion.evidenceIds) {
        if (!evidenceMap.has(evidenceId)) fail(`criterion ${criterion.rawId} has a dangling evidence reference`);
      }
      if ((criterion.status === 'satisfied' || criterion.status === 'passed') && criterion.evidenceIds.length === 0) {
        fail(`criterion ${criterion.rawId} is satisfied without evidence`);
      }
      if (criterion.status === 'skipped' && !criterion.note?.trim()) fail(`criterion ${criterion.rawId} skipped without a note`);
    }
    for (const step of task.planSteps) {
      if (step.depth < 0) fail(`step ${step.rawId} has a negative depth`);
      if (step.parentStepId !== undefined && !stepMap.has(step.parentStepId)) {
        fail(`step ${step.rawId} has a dangling parent`);
      }
      for (const childId of step.childStepIds) {
        const child = stepMap.get(childId);
        if (!child || child.parentStepId !== step.rawId) fail(`step ${step.rawId} has a dangling child relationship`);
      }
      if (step.parentStepId === undefined) {
        if (step.depth !== 0) fail(`root step ${step.rawId} has a nonzero depth`);
      } else {
        const parent = stepMap.get(step.parentStepId);
        if (!parent || parent.depth + 1 !== step.depth || !parent.childStepIds.includes(step.rawId)) {
          fail(`step ${step.rawId} has an inconsistent parent relationship`);
        }
      }
      for (const criterionId of step.criterionIds) {
        if (!criterionMap.has(criterionId)) fail(`step ${step.rawId} has a dangling criterion reference`);
      }
      for (const evidenceId of step.evidenceIds) {
        if (!evidenceMap.has(evidenceId)) fail(`step ${step.rawId} has a dangling evidence reference`);
      }
    }
    const stepGraph = new Map<string, string[]>();
    for (const step of task.planSteps) stepGraph.set(step.rawId, step.parentStepId ? [step.parentStepId] : []);
    assertAcyclic(stepGraph, `task ${task.rawId} step hierarchy`);
    for (const evidence of task.evidence) {
      for (const supersededId of evidence.supersedes) {
        const superseded = evidenceMap.get(supersededId);
        if (!superseded) fail(`evidence ${evidence.rawId} supersedes missing evidence`);
        if (evidence.passed !== true || superseded.passed !== false) {
          fail(`evidence ${evidence.rawId} has invalid supersession`);
        }
        if (Date.parse(evidence.createdAt) <= Date.parse(superseded.createdAt)) {
          fail(`evidence ${evidence.rawId} is not later than superseded evidence`);
        }
        for (const criterion of task.criteria) {
          if (criterion.evidenceIds.includes(supersededId) && !criterion.evidenceIds.includes(evidence.rawId)) {
            fail(`evidence ${evidence.rawId} does not relink superseded criterion evidence`);
          }
        }
        for (const step of task.planSteps) {
          if (step.evidenceIds.includes(supersededId) && !step.evidenceIds.includes(evidence.rawId)) {
            fail(`evidence ${evidence.rawId} does not relink superseded step evidence`);
          }
        }
      }
    }
  }
  assertAcyclic(parentGraph, 'task hierarchy');
  assertAcyclic(dependencyGraph, 'task dependencies');
}

function sourceEvidenceState(passed: EvidencePassed): SourceEvidence['state'] {
  if (passed === true) return 'passed';
  if (passed === false) return 'failed';
  return 'unknown';
}

function evidenceSupersededForScope(task: ParsedTask, rawEvidenceId: string, scopeIds: string[]): boolean {
  return task.evidence.some((candidate) =>
    candidate.passed === true &&
    candidate.supersedes.includes(rawEvidenceId) &&
    Date.parse(candidate.createdAt) > Date.parse(task.evidence.find((entry) => entry.rawId === rawEvidenceId)?.createdAt ?? '') &&
    scopeIds.includes(candidate.rawId),
  );
}

function evaluateEvidence(task: ParsedTask, rawEvidenceIds: string[]): { state: 'passed' | 'failed' | 'unknown'; ids: string[]; reasons: string[] } {
  const evidenceMap = new Map(task.evidence.map((entry) => [entry.rawId, entry]));
  const ids: string[] = [];
  const reasons: string[] = [];
  let state: 'passed' | 'failed' | 'unknown' = 'passed';
  for (const rawId of rawEvidenceIds) {
    const evidence = evidenceMap.get(rawId);
    if (!evidence) fail(`evidence ${rawId} is missing from its owner task`);
    ids.push(evidence.id);
    if (evidence.passed === false && !evidenceSupersededForScope(task, rawId, rawEvidenceIds)) {
      state = 'failed';
      reasons.push(`failed evidence ${evidence.id}`);
    } else if (evidence.passed === 'unknown') {
      if (state !== 'failed') state = 'unknown';
      reasons.push(`unknown evidence ${evidence.id}`);
    } else if (evidence.passed === true && evidence.qualityIssues.length > 0) {
      state = 'failed';
      reasons.push(`evidence quality gate ${evidence.id}`);
    }
  }
  if (rawEvidenceIds.length === 0) return { state: 'unknown', ids, reasons: ['required evidence is missing'] };
  return { state, ids, reasons };
}

function makeAcceptance(
  task: ParsedTask,
  itemKind: 'task' | 'step',
  itemRawId: string,
): AcceptanceResult {
  const criterionIds = itemKind === 'task'
    ? task.criteria.map((criterion) => criterion.id)
    : (task.planSteps.find((step) => step.rawId === itemRawId)?.criterionIds ?? []).map((criterionId) => {
        const criterion = task.criteria.find((entry) => entry.rawId === criterionId);
        return criterion?.id ?? '';
      }).filter(Boolean);
  if (task.status === 'cancelled' && itemKind === 'task') {
    return { state: 'not-required', evidenceIds: [], criterionIds, reasons: ['source scope is cancelled'] };
  }
  const step = itemKind === 'step' ? task.planSteps.find((entry) => entry.rawId === itemRawId) : undefined;
  if (step && (task.status === 'cancelled' || step.status === 'skipped')) {
    return { state: 'not-required', evidenceIds: [], criterionIds, reasons: ['source scope is skipped or cancelled'] };
  }
  const failed: string[] = [];
  const unknown: string[] = [];
  const evidenceIds: string[] = [];
  if (itemKind === 'step' && step) {
    if (step.status === 'done' && step.decompositionStatus !== 'atomic') unknown.push('step still needs breakdown');
    if (step.status !== 'done') unknown.push(`step source status is ${step.status}`);
    if (step.status === 'done' && step.evidenceRequired) {
      const evidence = evaluateEvidence(task, step.evidenceIds);
      evidenceIds.push(...evidence.ids);
      if (evidence.state === 'failed') failed.push(...evidence.reasons);
      if (evidence.state === 'unknown') unknown.push(...evidence.reasons);
    }
    if (step.status === 'done' && !step.evidenceRequired) {
      return { state: 'not-required', evidenceIds: [], criterionIds, reasons: ['source explicitly marks evidence as not required'] };
    }
  }
  if (itemKind === 'task') {
    for (const criterion of task.criteria) {
      if (criterion.status === 'failed') {
        failed.push(`criterion ${criterion.id} failed`);
      } else if (criterion.status === 'pending' || criterion.status === 'unknown') {
        unknown.push(`criterion ${criterion.id} is not satisfied`);
      } else if (criterion.status === 'satisfied' || criterion.status === 'passed') {
        const evidence = evaluateEvidence(task, criterion.evidenceIds);
        evidenceIds.push(...evidence.ids);
        if (evidence.state === 'failed') failed.push(...evidence.reasons);
        if (evidence.state === 'unknown') unknown.push(...evidence.reasons);
      }
    }
    for (const planStep of task.planSteps) {
      if (planStep.status === 'skipped') continue;
      if (planStep.status !== 'done') unknown.push(`step ${planStep.rawId} is not complete`);
      if (planStep.status === 'done' && planStep.decompositionStatus !== 'atomic') unknown.push(`step ${planStep.rawId} still needs breakdown`);
      if (planStep.status === 'done' && planStep.evidenceRequired) {
        const evidence = evaluateEvidence(task, planStep.evidenceIds);
        evidenceIds.push(...evidence.ids);
        if (evidence.state === 'failed') failed.push(...evidence.reasons);
        if (evidence.state === 'unknown') unknown.push(...evidence.reasons);
      }
    }
    const unresolvedBlockers = task.blockers.filter((blocker) => blocker.resolvedAt === undefined);
    if (unresolvedBlockers.length > 0) failed.push('source blocker is unresolved');
    if (task.status === 'blocked') failed.push('source status is blocked');
    if (task.status !== 'done') unknown.push(`task source status is ${task.status}`);
    if (task.warnings.some((warning) => /^(Forced completion:|off_plan:|scope_change:)/.test(warning))) {
      unknown.push('source completion has an unresolved override or scope warning');
    }
    if (task.planSteps.length === 0) unknown.push('task scope has no defined plan steps');
  }
  const uniqueEvidenceIds = [...new Set(evidenceIds)];
  const uniqueReasons = [...new Set([...failed, ...unknown])];
  const state = failed.length > 0 ? 'failed' : unknown.length > 0 ? 'unknown' : 'passed';
  return { state, evidenceIds: uniqueEvidenceIds, criterionIds, reasons: uniqueReasons.length > 0 ? uniqueReasons : ['source gates satisfied'] };
}

function contractRevisionForTask(task: ParsedTask): number {
  return contractRevision({
    kind: 'task',
    id: task.rawId,
    title: task.title,
    objective: task.objective,
    criteria: task.criteria.map((criterion) => ({ id: criterion.rawId, text: criterion.text })),
    steps: task.planSteps.map((step) => ({
      id: step.rawId,
      text: step.text,
      expectedOutput: step.expectedOutput,
      decompositionStatus: step.decompositionStatus,
      parentStepId: step.parentStepId ?? null,
      criterionIds: step.criterionIds,
      evidenceRequired: step.evidenceRequired,
    })),
  });
}

function contractRevisionForStep(task: ParsedTask, step: ParsedStep): number {
  return contractRevision({
    kind: 'step',
    taskId: task.rawId,
    id: step.rawId,
    text: step.text,
    expectedOutput: step.expectedOutput,
    decompositionStatus: step.decompositionStatus,
    parentStepId: step.parentStepId ?? null,
    criterionIds: step.criterionIds,
    evidenceRequired: step.evidenceRequired,
  });
}

function verification(acceptance: AcceptanceResult, revision: number): WorkItem['verification'] | undefined {
  if (acceptance.state === 'passed') return { state: 'passed', evidenceIds: acceptance.evidenceIds, scopeRevision: revision };
  if (acceptance.state === 'failed') return { state: 'failed', evidenceIds: acceptance.evidenceIds, scopeRevision: revision };
  if (acceptance.state === 'unknown') return { state: 'unverified', evidenceIds: acceptance.evidenceIds, scopeRevision: revision };
  return undefined;
}

function workItemAcceptance(acceptance: AcceptanceResult, task: ParsedTask, revision: number): NonNullable<WorkItem['acceptance']> {
  return {
    state: acceptance.state,
    revision,
    sourceId: task.origin,
    criterionIds: acceptance.criterionIds,
    evidenceIds: acceptance.evidenceIds,
    reasons: acceptance.reasons,
  };
}

function parseWorkers(state: RecordValue): SourceWorkerObservation[] {
  const values = optionalArray(state, 'workers', 'snapshot.state.workers') ?? [];
  return values.map((value, index) => {
    const worker = object(value, `snapshot.state.workers[${index}]`);
    return {
      id: id(requiredString(worker, 'id', `snapshot.state.workers[${index}].id`), `snapshot.state.workers[${index}].id`),
      name: boundedString(worker.name ?? worker.id, `snapshot.state.workers[${index}].name`, MAX_TEXT_LENGTH),
      state: enumValue(worker.state ?? 'unknown', `snapshot.state.workers[${index}].state`, new Set(['running', 'idle', 'parked', 'aborted', 'unknown'] as const)),
      itemId: nullableString(worker, 'itemId', `snapshot.state.workers[${index}].itemId`, MAX_ID_LENGTH),
      usage: null,
    };
  });
}
function normalizeState(snapshot: RecordValue, identity: SourceIdentity): {
  reason: string;
  state: RecordValue;
  tasksRecord: RecordValue;
  sourceTime: string | null;
  sourceRevision: string | null;
  sourceWarnings: string[];
  workers: SourceWorkerObservation[];
} {
  if (snapshot.version !== 1) fail('snapshot version must be 1');
  if (snapshot.widgetId !== 'pi-tasks') fail('snapshot widgetId must be pi-tasks');
  const reason = boundedString(snapshot.reason, 'snapshot.reason', MAX_ID_LENGTH);
  const state = object(snapshot.state, 'snapshot.state');
  const tasksRecord = object(state.tasks, 'snapshot.state.tasks');
  const sourceTime = nullableString(state, 'lastUpdatedAt', 'snapshot.state.lastUpdatedAt', 64);
  const sourceTimeNormalized = sourceTime === null ? null : isoTimestamp(sourceTime, 'snapshot.state.lastUpdatedAt');
  const sourceRevision = optionalString(state, 'revision', 'snapshot.state.revision', SHA256_LENGTH)
    ?? optionalString(state, 'sourceRevision', 'snapshot.state.sourceRevision', SHA256_LENGTH)
    ?? null;
  const warningValues = optionalArray(state, 'warnings', 'snapshot.state.warnings') ?? [];
  const sourceWarnings = stringArray(warningValues, 'snapshot.state.warnings', MAX_TEXT_LENGTH);
  if (identity.projectId.trim().length === 0 || identity.sessionId.trim().length === 0) fail('source identity is incomplete');
  if (Object.keys(identity.taskOrigins).length > MAX_TASKS) fail(`source identity exceeds ${MAX_TASKS} task origins`);
  return { reason, state, tasksRecord, sourceTime: sourceTimeNormalized, sourceRevision, sourceWarnings, workers: parseWorkers(state) };
}

export function normalizePiTasks(snapshot: unknown, identity: SourceIdentity): TaskSourceProjection {
  if (!isRecord(identity)) fail('source identity must be an object');
  preflight(snapshot, 'snapshot', { strings: 0, characters: 0, containers: 0 });
  const snapshotRecord = object(snapshot, 'snapshot');
  const taskOrigins = object(identity.taskOrigins, 'source identity.taskOrigins');
  if (Object.keys(taskOrigins).length > MAX_TASKS) fail(`source identity exceeds ${MAX_TASKS} task origins`);
  const normalizedIdentity: SourceIdentity = {
    projectId: id(identity.projectId, 'source identity.projectId'),
    sessionId: id(identity.sessionId, 'source identity.sessionId'),
    taskOrigins: {},
  };
  for (const [rawTaskId, rawOrigin] of Object.entries(taskOrigins)) {
    const taskId = id(rawTaskId, 'source identity.taskOrigins key');
    normalizedIdentity.taskOrigins[taskId] = id(rawOrigin, `source identity.taskOrigins[${taskId}]`);
  }
  const normalized = normalizeState(snapshotRecord, normalizedIdentity);
  const taskEntries = Object.entries(normalized.tasksRecord);
  if (taskEntries.length > MAX_TASKS) fail(`snapshot exceeds ${MAX_TASKS} tasks`);
  let stepCount = 0;
  let criterionCount = 0;
  let evidenceCount = 0;
  for (const [rawTaskId, value] of taskEntries) {
    id(rawTaskId, 'task map key');
    const task = object(value, `task ${rawTaskId}`);
    const steps = requiredArray(task, 'planSteps', `task ${rawTaskId}.planSteps`);
    const criteria = requiredArray(task, 'acceptanceCriteria', `task ${rawTaskId}.acceptanceCriteria`);
    const evidence = requiredArray(task, 'evidence', `task ${rawTaskId}.evidence`);
    stepCount += steps.length;
    criterionCount += criteria.length;
    evidenceCount += evidence.length;
    if (stepCount > MAX_STEPS) fail(`snapshot exceeds ${MAX_STEPS} steps`);
    if (criterionCount > MAX_CRITERIA) fail(`snapshot exceeds ${MAX_CRITERIA} criteria`);
    if (evidenceCount > MAX_EVIDENCE) fail(`snapshot exceeds ${MAX_EVIDENCE} evidence records`);
    const origin = normalizedIdentity.taskOrigins[rawTaskId];
    if (origin === undefined) fail(`task ${rawTaskId} has no immutable source origin`);
  }
  const tasks = taskEntries
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([rawTaskId, value]) => {
      const origin = normalizedIdentity.taskOrigins[rawTaskId];
      if (origin === undefined) fail(`task ${rawTaskId} has no immutable source origin`);
      return parseTask(normalizedIdentity.projectId, rawTaskId, origin, value);
    });
  validateTaskRelationships(tasks);
  const activeTasks = tasks.filter((task) => task.status === 'active');
  if (activeTasks.length > 1) fail('snapshot contains multiple active tasks');
  const activeTaskId = nullableString(normalized.state, 'activeTaskId', 'snapshot.state.activeTaskId', MAX_ID_LENGTH);
  const taskMap = new Map(tasks.map((task) => [task.rawId, task]));
  if (activeTaskId !== null) {
    const activeTask = taskMap.get(activeTaskId);
    if (!activeTask) fail('snapshot.state.activeTaskId is dangling');
    if (activeTask.status !== 'active') fail('snapshot.state.activeTaskId does not identify an active task');
  }
  const projectionRevision = sha256(stable({ snapshot: snapshotRecord, identity: normalizedIdentity }));
  const sourceRevision = normalized.sourceRevision ?? projectionRevision;
  const criteria: SourceCriterion[] = [];
  const evidence: SourceEvidence[] = [];
  const items: WorkItem[] = [];
  for (const task of tasks) {
    const taskRevision = contractRevisionForTask(task);
    const taskAcceptance = makeAcceptance(task, 'task', task.rawId);
    const taskParentId = task.parentId === undefined ? null : taskMap.get(task.parentId)?.id ?? null;
    const taskItem: WorkItem = {
      id: task.id,
      displayId: task.rawId,
      projectId: normalizedIdentity.projectId,
      parentId: taskParentId,
      title: task.title,
      kind: 'task',
      status: sourceStatusToWorkStatus(task.status),
      observation: 'observed',
      decomposition: task.status === 'cancelled' || (task.planSteps.length > 0 && task.planSteps.every((step) => step.status === 'skipped' || step.decompositionStatus === 'atomic'))
        ? 'defined'
        : 'needs-breakdown',
      revision: taskRevision,
      sourceId: task.origin,
      sourceStatus: task.status,
      contract: task.objective,
      acceptance: workItemAcceptance(taskAcceptance, task, taskRevision),
      verification: verification(taskAcceptance, taskRevision),
    };
    if (task.dependencies.length > 0) taskItem.dependsOn = task.dependencies.map((dependency) => taskMap.get(dependency)?.id ?? fail(`task ${task.rawId} dependency is dangling`));
    const unresolvedBlocker = task.blockers.find((blocker) => blocker.resolvedAt === undefined);
    if (unresolvedBlocker) taskItem.blocker = unresolvedBlocker.reason;
    items.push(taskItem);
    for (const criterion of task.criteria) {
      criteria.push({
        id: criterion.id,
        workItemId: task.id,
        sourceId: task.origin,
        text: criterion.text,
        state: criterionState(criterion.status),
        evidenceIds: criterion.evidenceIds.map((rawEvidenceId) => task.evidence.find((entry) => entry.rawId === rawEvidenceId)?.id ?? fail(`criterion ${criterion.rawId} evidence is dangling`)),
      });
    }
    for (const sourceEvidence of task.evidence) {
      evidence.push({
        id: sourceEvidence.id,
        workItemId: task.id,
        sourceId: task.origin,
        sourceRevision,
        sourceTime: sourceEvidence.createdAt,
        kind: sourceEvidence.type,
        level: sourceEvidence.level,
        summary: sourceEvidence.summary,
        state: sourceEvidenceState(sourceEvidence.passed),
        references: sourceEvidence.references,
        verifier: sourceEvidence.quality.verifier,
        command: sourceEvidence.quality.command,
        observedOutput: sourceEvidence.quality.observedOutput,
        supersedes: sourceEvidence.supersedes.map((rawEvidenceId) => task.evidence.find((entry) => entry.rawId === rawEvidenceId)?.id ?? fail(`evidence ${sourceEvidence.rawId} supersedes dangling evidence`)),
      });
    }
    const stepMap = new Map(task.planSteps.map((step) => [step.rawId, step]));
    for (const step of task.planSteps) {
      const stepRevision = contractRevisionForStep(task, step);
      const stepAcceptance = makeAcceptance(task, 'step', step.rawId);
      const parentId = step.parentStepId === undefined
        ? task.id
        : stepMap.get(step.parentStepId)?.id ?? fail(`step ${step.rawId} parent is dangling`);
      items.push({
        id: step.id,
        displayId: step.rawId,
        projectId: normalizedIdentity.projectId,
        parentId,
        title: step.text,
        kind: 'step',
        status: sourceStatusToWorkStatus(step.status),
        observation: 'observed',
        decomposition: decomposition(step.decompositionStatus, step.status),
        revision: stepRevision,
        sourceId: task.origin,
        sourceStatus: step.status,
        contract: step.expectedOutput,
        acceptance: workItemAcceptance(stepAcceptance, task, stepRevision),
        verification: verification(stepAcceptance, stepRevision),
      });
    }
  }
  return {
    items,
    criteria,
    evidence,
    activeItemId: activeTaskId === null ? null : taskMap.get(activeTaskId)?.id ?? null,
    sourceTime: normalized.sourceTime,
    revision: projectionRevision,
    warnings: normalized.sourceWarnings,
    workers: normalized.workers,
  };
}
