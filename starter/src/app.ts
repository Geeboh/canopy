import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SettingsStore, type ScopeRecord, type SettingsRuntime } from './settings.ts';
import { ImportRegistry, type BaseRoot } from './imports.ts';
import { EventJournal } from './journal.ts';
import { FixtureLifecycle, type LifecycleState } from './lifecycle.ts';
import { fixtureProjects, fixtureWorkers } from './adapters/fixture.ts';
import { ompCapabilities } from './adapters/omp.ts';
import { projectSummary, sourceIsCurrent } from './progress.ts';
import { executeCommand, type CommandName } from './commands.ts';
import { aggregateUsage } from './usage.ts';
import { invariant, type Project, type SetupState, type Capability, type WorkerUsageObservation } from './contracts.ts';
import { observePiTasks as applyPiTasksObservation, disconnectSource, observeRuntimeWorker as applyRuntimeWorkerObservation, disconnectRuntimeWorker as applyRuntimeWorkerDisconnect } from './source-runtime.ts';

interface ConfigurationPreview { previewId: string; expectedSetupRevision: number; expectedGlobalRevision: number; roots: BaseRoot[]; beforeSetup: SetupState; expiresAt: number }
interface ConfigurationUndo { undoId: string; settingsUndoId: string; roots: BaseRoot[]; expectedRoots: BaseRoot[]; beforeSetup: SetupState; expectedSetupRevision: number }
export interface AppOptions { mode?: 'fixture' | 'live'; version?: string; ompCommandsInstalled?: boolean; ompWorkerObservationInstalled?: boolean; ompUsageObservationInstalled?: boolean }
interface PersistedState { schemaVersion: 1; mode?: 'fixture' | 'live'; settings: Record<string, ScopeRecord>; settingsRuntime?: SettingsRuntime; roots: BaseRoot[]; registered: Project[]; fixtures: Project[]; setup: SetupState; lifecycle: LifecycleState; configurationPreviews?: ConfigurationPreview[]; configurationUndos?: ConfigurationUndo[] }
export class CanopyApp {
  journal: EventJournal;
  settings: SettingsStore;
  imports: ImportRegistry;
  fixtures: Project[];
  setup: SetupState;
  lifecycle: FixtureLifecycle;
  readonly mode: 'fixture' | 'live';
  readonly version: string;
  configurationPreviews = new Map<string, ConfigurationPreview>();
  configurationUndos = new Map<string, ConfigurationUndo>();
  capabilities: Capability[];
  constructor(journal: EventJournal, options: AppOptions = {}) {
    this.journal = journal;
    this.mode = options.mode ?? 'fixture';
    this.version = options.version ?? '0.1.0-demo';
    this.capabilities = [{ id: 'dashboard', state: 'available', reason: 'Portfolio, project views, settings and journal are available.' },
      ...(this.mode === 'fixture' ? [{ id: 'fixture.telemetry', state: 'fixture' as const, reason: 'Bundled sample observations only.' }] : []),
      ...ompCapabilities(options.ompCommandsInstalled, options.ompWorkerObservationInstalled, options.ompUsageObservationInstalled)];
    const saved = journal.loadSnapshot<PersistedState>();
    invariant(!saved || saved.schemaVersion === 1, 'schema_migration_required', 'Stored data needs a migration before this version can open it.', 409);
    invariant(!saved || (saved.mode ?? 'fixture') === this.mode, 'mode_mismatch', 'Fixture and live services must use separate databases.', 409);
    this.settings = new SettingsStore(saved?.settings, saved?.settingsRuntime);
    this.imports = new ImportRegistry(saved?.roots, saved?.registered);
    if (this.mode === 'live') {
      for (const project of this.imports.registered) {
        project.sources = project.sources?.map(source => source.state === 'current'
          ? { ...source, state: 'stale', reason: 'Service restarted; waiting for a fresh source observation.' }
          : source);
        project.workers = project.workers?.map(worker => ({ ...worker, state: 'unknown', source: 'unavailable', reportedUsage: null }));
      }
    }
    this.fixtures = this.mode === 'fixture' ? saved?.fixtures ?? fixtureProjects() : [];
    this.setup = saved?.setup ?? { state: 'not-configured', step: 'base-roots', revision: 0 };
    if (saved && (!saved.settings || !saved.setup)) {
      this.setup = { state: 'needs-attention', step: 'base-roots', revision: (saved.setup?.revision ?? 0) + 1 };
      for (const root of this.imports.roots) { root.enabled = false; root.revision++; }
    }
    this.lifecycle = new FixtureLifecycle(saved?.lifecycle);
    if (saved?.configurationPreviews) this.configurationPreviews = new Map(saved.configurationPreviews.map(p => [p.previewId, p] as const));
    if (saved?.configurationUndos) this.configurationUndos = new Map(saved.configurationUndos.map(u => [u.undoId, u] as const));
  }
  projects() { return [...this.fixtures, ...this.imports.registered]; }
  storedState(): PersistedState { return structuredClone({ schemaVersion: 1, mode: this.mode, settings: this.settings.exportState(), settingsRuntime: this.settings.exportRuntime(), roots: this.imports.roots, registered: this.imports.registered, fixtures: this.fixtures, setup: this.setup, lifecycle: this.lifecycle.state, configurationPreviews: [...this.configurationPreviews.values()], configurationUndos: [...this.configurationUndos.values()] }); }
  snapshot() {
    const workers = this.mode === 'fixture' ? fixtureWorkers() : this.projects().flatMap(project => project.workers ?? []);
    const usageCapability = this.capabilities.find(capability => capability.id === 'omp.usage-observation');
    const usage = aggregateUsage(workers.flatMap(worker => worker.reportedUsage ? [worker.reportedUsage] : []), this.mode);
    return { schemaVersion: 1, mode: this.mode, liveOmpConnected: this.mode === 'live' && this.projects().some(project => project.sources?.some(sourceIsCurrent) === true), runtimeObserved: this.mode === 'fixture' || this.projects().some(project => project.sources?.some(sourceIsCurrent) === true), cursor: this.journal.cursor(), setup: this.setup,
      preferences: this.settings.read('global').effective,
      projects: this.projects().map(({ directoryIdentity, ...project }) => ({ ...project, ...projectSummary(project) })),
      workers, usage, roots: this.imports.listRoots(), capabilities: this.capabilities, lifecycle: this.lifecycleStatus(),
      demo: this.mode === 'fixture' ? { suggestedRootPath: fileURLToPath(new URL('../fixtures/', import.meta.url)) } : null,
      undoReceipts: [...[...this.settings.undoRecords.values()].filter(u => !u.used && ![...this.configurationUndos.values()].some(c => c.settingsUndoId === u.undoId)).map(u => ({ undoId: u.undoId, kind: 'settings', scopes: Object.keys(u.before) })),
        ...[...this.configurationUndos.values()].map(u => ({ undoId: u.undoId, kind: 'configuration', scopes: ['global-configuration'] }))].slice(-10),
      limitations: this.mode === 'fixture' ? ['OMP, pi-tasks and MCP are not connected.', 'Sample worker activity is not live.', 'Registered directories have no invented task state.', 'Lifecycle actions are simulations.'] : [
        ...(usageCapability?.state === 'available' ? [] : ['Usage observations remain unavailable until the live OMP bridge registers its message usage handler.']),
        'A current source snapshot is required before progress or next-work recommendations are available.',
      ] };
  }
  lifecycleStatus() {
    if (this.mode === 'fixture') return this.lifecycle.status();
    return { mode: 'live', simulated: false, installedVersion: this.version, availableVersion: null, updateAvailable: false,
      installAvailable: false, revision: 0, source: 'controlled-global-link', checkedAt: null, lastReceipt: null,
      realProvider: { status: 'unsupported', reason: 'Release update and uninstall operations are not yet available in this milestone.' } };
  }
  commit(type: string, payload: unknown, projectId?: string) { return this.journal.commit(type, payload, this.storedState(), projectId); }
  command(name: CommandName, input: Record<string, unknown>) { return executeCommand({ mode: this.mode, projects: this.projects(), workers: this.mode === 'fixture' ? fixtureWorkers() : this.projects().flatMap(project => project.workers ?? []), capabilities: this.capabilities, recentEvents: this.journal.recent() }, name, input); }
  observePiTasks(projectId: string, sessionId: unknown, snapshot: unknown) {
    invariant(this.mode === 'live', 'live_only', 'Authoritative observations are available only in live mode.', 409);
    const project = this.imports.registered.find(candidate => candidate.id === projectId);
    invariant(project, 'missing_project', 'Project not found.', 404);
    return applyPiTasksObservation(project, sessionId, snapshot);
  }
  observeRuntimeWorker(projectId: string, sessionId: unknown, name: unknown, state: unknown, usage: WorkerUsageObservation | null = null) {
    invariant(this.mode === 'live', 'live_only', 'Authoritative observations are available only in live mode.', 409);
    if (usage !== null) {
      const usageCapability = this.capabilities.find(candidate => candidate.id === 'omp.usage-observation');
      invariant(usageCapability?.state === 'available', 'capability_unavailable', 'Runtime worker usage observations are not connected.', 501);
    }
    const capability = this.capabilities.find(candidate => candidate.id === 'omp.worker-observation');
    invariant(capability?.state === 'available', 'capability_unavailable', 'Runtime worker observations are not connected.', 501);
    const project = this.imports.registered.find(candidate => candidate.id === projectId);
    invariant(project, 'missing_project', 'Project not found.', 404);
    return applyRuntimeWorkerObservation(project, sessionId, name, state, usage);
  }
  disconnectRuntimeWorker(projectId: string, sessionId: unknown) {
    invariant(this.mode === 'live', 'live_only', 'Authoritative observations are available only in live mode.', 409);
    const project = this.imports.registered.find(candidate => candidate.id === projectId);
    invariant(project, 'missing_project', 'Project not found.', 404);
    return applyRuntimeWorkerDisconnect(project, sessionId);
  }
  disconnectSource(projectId: string, sessionId: unknown, reason: string) {
    invariant(this.mode === 'live', 'live_only', 'Authoritative observations are available only in live mode.', 409);
    const project = this.imports.registered.find(candidate => candidate.id === projectId);
    invariant(project, 'missing_project', 'Project not found.', 404);
    disconnectSource(project, sessionId, reason);
    return project.sources;
  }
  updateProject(projectId: string, changes: Record<string, unknown>) {
    const project = this.imports.registered.find(candidate => candidate.id === projectId);
    invariant(project, 'missing_project', 'Project not found.', 404);
    if (changes.name !== undefined) invariant(typeof changes.name === 'string' && changes.name.trim().length > 0 && changes.name.length <= 200, 'invalid_project_name', 'Choose a project name up to 200 characters.');
    if (changes.owner !== undefined) invariant(changes.owner === null || (typeof changes.owner === 'string' && changes.owner.length <= 200), 'invalid_owner', 'Choose an owner name up to 200 characters.');
    if (changes.lifecycleState !== undefined) invariant(changes.lifecycleState === 'active' || changes.lifecycleState === 'paused' || changes.lifecycleState === 'archived', 'invalid_lifecycle_state', 'Choose active, paused or archived.');
    if (changes.name !== undefined) project.name = (changes.name as string).trim();
    const metadata = project.metadata ?? { owner: null, ownerSource: 'unassigned' as const, lifecycleState: 'active' as const, lastUpdateAt: null, git: null, fileMetrics: null };
    if (changes.owner !== undefined) { metadata.owner = changes.owner as string | null; metadata.ownerSource = metadata.owner === null ? 'unassigned' : 'user-configured'; }
    if (changes.lifecycleState !== undefined) metadata.lifecycleState = changes.lifecycleState as 'active' | 'paused' | 'archived';
    metadata.lastUpdateAt = new Date().toISOString();
    project.metadata = metadata;
    return structuredClone(project);
  }
  completeSetup(skipImport: boolean) {
    invariant(this.imports.roots.some(root => root.enabled), 'base_root_required', 'Choose at least one enabled base folder.');
    invariant(skipImport || this.imports.registered.length > 0, 'import_or_skip', 'Import a project or explicitly choose to skip for now.');
    this.setup = { state: 'ready', step: 'complete', revision: this.setup.revision + 1 };
    return this.setup;
  }
  applyReset(previewId: string) {
    return this.settings.applyReset(previewId);
  }
  undoReset(undoId: string) {
    invariant(![...this.configurationUndos.values()].some(undo => undo.settingsUndoId === undoId), 'configuration_undo_required', 'Use the global-configuration undo receipt for this reset.', 409);
    return this.settings.undo(undoId);
  }
  previewConfigurationReset(expectedRevision: number) {
    invariant(this.setup.revision === expectedRevision, 'revision_conflict', 'Setup changed. Reload before resetting.', 409);
    const preview: ConfigurationPreview = { previewId: randomUUID(), expectedSetupRevision: expectedRevision,
      expectedGlobalRevision: this.settings.read('global').revision, roots: structuredClone(this.imports.roots), beforeSetup: structuredClone(this.setup), expiresAt: Date.now() + 600_000 };
    this.configurationPreviews.set(preview.previewId, preview);
    return { ...preview, scope: 'global-configuration', effect: 'Restore global preferences, suspend base-root approvals and reopen setup. Project overrides, registry and history are preserved.' };
  }
  resetConfiguration(previewId: string) {
    const preview = this.configurationPreviews.get(previewId);
    invariant(preview && preview.expiresAt > Date.now(), 'missing_preview', 'Create a fresh global-configuration reset preview.', 409);
    invariant(this.setup.revision === preview.expectedSetupRevision && this.settings.read('global').revision === preview.expectedGlobalRevision
      && JSON.stringify(this.imports.roots) === JSON.stringify(preview.roots), 'revision_conflict', 'Configuration changed. Create a fresh preview.', 409);
    const settingsPreview = this.settings.previewReset([{ scope: 'global', expectedRevision: preview.expectedGlobalRevision, selection: { kind: 'all' } }]);
    const settingsReset = this.settings.applyReset(settingsPreview.previewId);
    for (const root of this.imports.roots) { root.enabled = false; root.revision++; }
    this.setup = { state: 'not-configured', step: 'base-roots', revision: this.setup.revision + 1 };
    const undo: ConfigurationUndo = { undoId: randomUUID(), settingsUndoId: settingsReset.undoId, roots: preview.roots,
      expectedRoots: structuredClone(this.imports.roots), beforeSetup: preview.beforeSetup, expectedSetupRevision: this.setup.revision };
    this.configurationUndos.set(undo.undoId, undo);
    this.configurationPreviews.delete(previewId);
    return { undoId: undo.undoId, scope: 'global-configuration', setup: this.setup, rootsRequireReapproval: true, preserved: ['project-registry', 'project-overrides', 'history'] };
  }
  undoConfiguration(undoId: string) {
    const undo = this.configurationUndos.get(undoId);
    invariant(undo, 'missing_undo', 'Global-configuration undo receipt not found.', 404);
    invariant(this.setup.revision === undo.expectedSetupRevision && JSON.stringify(this.imports.roots) === JSON.stringify(undo.expectedRoots), 'revision_conflict', 'Setup or base folders changed after reset. Undo would overwrite them.', 409);
    this.settings.undo(undo.settingsUndoId);
    this.imports.roots = undo.roots.map(root => ({ ...root, revision: (this.imports.roots.find(r => r.id === root.id)?.revision ?? root.revision) + 1 }));
    this.setup = { ...undo.beforeSetup, revision: this.setup.revision + 1 };
    this.configurationUndos.delete(undoId);
    return { scope: 'global-configuration', restored: true, setup: this.setup };
  }
  advanceFixture() {
    const item = this.fixtures.flatMap(p => p.items).find(item => item.status === 'active' && item.kind === 'step');
    invariant(item, 'fixture_finished', 'No active fixture step remains. Restart with a fresh isolated demo data directory to replay it.', 409);
    item.status = 'done';
    item.verification = { state: 'passed', scopeRevision: item.revision, evidenceIds: ['fixture:simulated-pass'] };
    return { itemId: item.id, simulated: true, message: 'A fixture verification result was simulated; no real test ran.' };
  }
}
