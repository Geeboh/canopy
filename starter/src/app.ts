import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SettingsStore, type ScopeRecord, type SettingsRuntime } from './settings.ts';
import { ImportRegistry, type BaseRoot } from './imports.ts';
import { EventJournal } from './journal.ts';
import { FixtureLifecycle, type LifecycleState } from './lifecycle.ts';
import { fixtureProjects, fixtureWorkers } from './adapters/fixture.ts';
import { ompCapabilities } from './adapters/omp.ts';
import { projectSummary } from './progress.ts';
import { executeCommand, type CommandName } from './commands.ts';
import { invariant, type Project, type SetupState, type Capability } from './contracts.ts';

interface ConfigurationPreview { previewId: string; expectedSetupRevision: number; expectedGlobalRevision: number; roots: BaseRoot[]; beforeSetup: SetupState; expiresAt: number }
interface ConfigurationUndo { undoId: string; settingsUndoId: string; roots: BaseRoot[]; expectedRoots: BaseRoot[]; beforeSetup: SetupState; expectedSetupRevision: number }
interface PersistedState { schemaVersion: 1; settings: Record<string, ScopeRecord>; settingsRuntime?: SettingsRuntime; roots: BaseRoot[]; registered: Project[]; fixtures: Project[]; setup: SetupState; lifecycle: LifecycleState; configurationPreviews?: ConfigurationPreview[]; configurationUndos?: ConfigurationUndo[] }
export class CanopyApp {
  journal: EventJournal;
  settings: SettingsStore;
  imports: ImportRegistry;
  fixtures: Project[];
  setup: SetupState;
  lifecycle: FixtureLifecycle;
  configurationPreviews = new Map<string, ConfigurationPreview>();
  configurationUndos = new Map<string, ConfigurationUndo>();
  capabilities: Capability[] = [{ id: 'dashboard', state: 'available', reason: 'Local portfolio, project views, settings and journal are implemented.' },
    { id: 'fixture.telemetry', state: 'fixture', reason: 'Bundled sample data and explicitly simulated events only.' }, ...ompCapabilities()];
  constructor(journal: EventJournal) {
    this.journal = journal;
    const saved = journal.loadSnapshot<PersistedState>();
    invariant(!saved || saved.schemaVersion === 1, 'schema_migration_required', 'Stored data needs a migration before this version can open it.', 409);
    this.settings = new SettingsStore(saved?.settings, saved?.settingsRuntime);
    this.imports = new ImportRegistry(saved?.roots, saved?.registered);
    this.fixtures = saved?.fixtures ?? fixtureProjects();
    this.setup = saved?.setup ?? { state: 'not-configured', step: 'base-roots', revision: 0 };
    this.lifecycle = new FixtureLifecycle(saved?.lifecycle);
    if (saved?.configurationPreviews) this.configurationPreviews = new Map(saved.configurationPreviews.map(p => [p.previewId, p] as const));
    if (saved?.configurationUndos) this.configurationUndos = new Map(saved.configurationUndos.map(u => [u.undoId, u] as const));
  }
  projects() { return [...this.fixtures, ...this.imports.registered]; }
  storedState(): PersistedState { return structuredClone({ schemaVersion: 1, settings: this.settings.exportState(), settingsRuntime: this.settings.exportRuntime(), roots: this.imports.roots, registered: this.imports.registered, fixtures: this.fixtures, setup: this.setup, lifecycle: this.lifecycle.state, configurationPreviews: [...this.configurationPreviews.values()], configurationUndos: [...this.configurationUndos.values()] }); }
  snapshot() {
    return { schemaVersion: 1, mode: 'fixture', liveOmpConnected: false, cursor: this.journal.cursor(), setup: this.setup,
      projects: this.projects().map(({ directoryIdentity, ...project }) => ({ ...project, ...projectSummary(project) })),
      workers: fixtureWorkers(), roots: this.imports.listRoots(), capabilities: this.capabilities, lifecycle: this.lifecycle.status(),
      demo: { suggestedRootPath: fileURLToPath(new URL('../fixtures/', import.meta.url)) },
      undoReceipts: [...[...this.settings.undoRecords.values()].filter(u => !u.used && ![...this.configurationUndos.values()].some(c => c.settingsUndoId === u.undoId)).map(u => ({ undoId: u.undoId, kind: 'settings', scopes: Object.keys(u.before) })),
        ...[...this.configurationUndos.values()].map(u => ({ undoId: u.undoId, kind: 'configuration', scopes: ['global-configuration'] }))].slice(-10),
      limitations: ['OMP, pi-tasks and MCP are not connected.', 'Sample worker activity is not live.', 'Registered directories have no invented task state.', 'Lifecycle actions are simulations.'] };
  }
  commit(type: string, payload: unknown, projectId?: string) { return this.journal.commit(type, payload, this.storedState(), projectId); }
  command(name: CommandName, input: Record<string, unknown>) { return executeCommand({ projects: this.projects(), workers: fixtureWorkers(), capabilities: this.capabilities, recentEvents: this.journal.recent() }, name, input); }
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
