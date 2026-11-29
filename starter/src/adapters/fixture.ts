import type { Project, ProjectMetadata, WorkItem, Worker } from '../contracts.ts';
function item(projectId: string, id: string, title: string, status: WorkItem['status'], parentId: string | null = null, extra: Partial<WorkItem> = {}): WorkItem {
  return { projectId, id: `${projectId}:${id}`, displayId: id, title, status, parentId: parentId ? `${projectId}:${parentId}` : null,
    kind: 'step', observation: 'observed', decomposition: 'defined', revision: 1, ...extra };
}
const passed = { state: 'passed' as const, scopeRevision: 1, evidenceIds: ['fixture:test-result'] };
function sampleMetadata(): ProjectMetadata {
  return { owner: 'Sample owner', ownerSource: 'fixture', lifecycleState: 'active', lastUpdateAt: '2026-01-01T12:00:00Z',
    git: { branch: 'sample/main', head: 'fixture-commit', lastCommitAt: '2026-01-01T11:00:00Z', remote: null, ahead: null, behind: null, aheadBehindAsOf: null, lastPushAt: null },
    fileMetrics: { trackedOrIncludedCount: 23, logicalBytes: 184_320, observedAt: '2026-01-01T12:00:00Z', baselineAt: '2025-12-31T12:00:00Z', baselineFiles: 21, baselineBytes: 182_272, deltaFiles: 2, deltaBytes: 2048, policyId: 'fixture-included-source-files-v1', coverage: 'fixture' } };
}
export function fixtureProjects(): Project[] {
  return [
    { id: 'tada-demo', name: 'TADA · sample project', sourceMode: 'fixture', sourceLabel: 'Illustrative fixture data', metadata: sampleMetadata(), items: [
      item('tada-demo', 'E7', 'Offline field tools', 'active', null, { kind: 'epic' }),
      item('tada-demo', 'T3', 'Portable route export', 'active', 'E7', { kind: 'task' }),
      item('tada-demo', 'T3-S1', 'Build GeoJSON serializer', 'done', 'T3', { verification: passed }),
      item('tada-demo', 'T3-S2', 'Validate exported routes', 'active', 'T3'),
      item('tada-demo', 'T3-S3', 'Design recovery behavior', 'pending', 'T3', { decomposition: 'needs-breakdown' }),
      item('tada-demo', 'T4', 'Verify offline navigation', 'blocked', 'E7', { kind: 'task', blocker: 'Fixture: route validation is incomplete.', dependsOn: ['tada-demo:T3-S2'] }),
    ] },
    { id: 'documenter-demo', name: 'Documenter · sample project', sourceMode: 'fixture', sourceLabel: 'Illustrative fixture data', metadata: sampleMetadata(), items: [
      item('documenter-demo', 'T1', 'Document ingestion', 'active', null, { kind: 'task' }),
      item('documenter-demo', 'T1-S1', 'Record adapter contract', 'done', 'T1', { verification: passed }),
      item('documenter-demo', 'T1-S2', 'Add parser fixtures', 'pending', 'T1', { dependsOn: ['documenter-demo:T1-S1'] }),
      item('documenter-demo', 'T1-S3', 'Verify authenticated ingestion', 'done', 'T1', { verification: { state: 'unverified', evidenceIds: [], scopeRevision: 1 } }),
    ] },
  ];
}
export function fixtureWorkers(): Worker[] {
  return [{ id: 'fixture-worker-1', projectId: 'tada-demo', name: 'RouteValidator · sample', state: 'running', itemId: 'tada-demo:T3-S2', source: 'fixture', fixture: true, reportedUsage: null }];
}
