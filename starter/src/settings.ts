import { randomUUID, createHash } from 'node:crypto';
import { invariant } from './contracts.ts';

export const DEFAULTS = Object.freeze({
  'appearance.theme': 'dark',
  'appearance.density': 'comfortable',
  'wbs.showDone': true,
  'wbs.defaultDepth': 2,
  'notifications.enabled': true,
  'notifications.staleAfterSeconds': 60,
  'layout.projectIndexView': 'cards',
});
export type SettingKey = keyof typeof DEFAULTS;
export type SettingValue = string | boolean | number;
export type ScopeId = 'global' | `project:${string}`;
export interface ScopeRecord { revision: number; overrides: Partial<Record<SettingKey, SettingValue>> }
export type ResetSelection = { kind: 'field'; key: SettingKey } | { kind: 'section'; section: string } | { kind: 'all' };
export interface ResetTarget { scope: ScopeId; expectedRevision: number; selection: ResetSelection }
export interface ResetPreview { previewId: string; createdAt: number; expiresAt: number; targets: ResetTarget[]; capturedScopes: ScopeId[]; snapshot: Record<string, ScopeRecord>; globalSnapshot: ScopeRecord; configurationHash: string }
export interface UndoRecord { undoId: string; before: Record<string, ScopeRecord>; expectedRevisions: Record<string, number>; used: boolean }
export interface SettingsRuntime { previews: ResetPreview[]; undoRecords: UndoRecord[] }
const clone = <T>(v: T): T => structuredClone(v);
const validScope = (scope: string): scope is ScopeId => scope === 'global' || /^project:[a-zA-Z0-9._-]{1,128}$/.test(scope);
function validValue(key: SettingKey, value: unknown): boolean {
  switch (key) {
    case 'appearance.theme': return typeof value === 'string' && ['dark', 'light', 'system'].includes(value);
    case 'appearance.density': return typeof value === 'string' && ['comfortable', 'compact'].includes(value);
    case 'layout.projectIndexView': return typeof value === 'string' && ['cards', 'table'].includes(value);
    case 'wbs.showDone': case 'notifications.enabled': return typeof value === 'boolean';
    case 'wbs.defaultDepth': return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 20;
    case 'notifications.staleAfterSeconds': return Number.isInteger(value) && Number(value) >= 5 && Number(value) <= 86400;
    default: return false;
  }
}
function keysFor(selection: ResetSelection): SettingKey[] {
  invariant(selection && ['field', 'section', 'all'].includes(selection.kind), 'invalid_reset', 'Choose a field, section or all-settings reset.');
  const keys = Object.keys(DEFAULTS) as SettingKey[];
  if (selection.kind === 'all') return keys;
  if (selection.kind === 'field') { invariant(Object.hasOwn(DEFAULTS, selection.key), 'unknown_setting', 'Unknown setting.'); return [selection.key]; }
  const selected = keys.filter(key => key.startsWith(selection.section + '.'));
  invariant(selected.length, 'unknown_section', 'Unknown settings section.');
  return selected;
}
export class SettingsStore {
  scopes = new Map<ScopeId, ScopeRecord>();
  previews = new Map<string, ResetPreview>();
  undoRecords = new Map<string, UndoRecord>();
  constructor(state?: Record<string, ScopeRecord>, runtime?: SettingsRuntime) {
    this.scopes.set('global', { revision: 0, overrides: {} });
    if (state) for (const [scope, value] of Object.entries(state)) { invariant(validScope(scope), 'invalid_scope', 'Invalid stored settings scope.'); this.scopes.set(scope, clone(value)); }
    if (runtime) { this.previews = new Map(runtime.previews.map(p => [p.previewId, clone(p)] as const)); this.undoRecords = new Map(runtime.undoRecords.map(u => [u.undoId, clone(u)] as const)); }
  }
  ensure(scope: ScopeId): ScopeRecord {
    invariant(validScope(scope), 'invalid_scope', 'Invalid settings scope.');
    if (!this.scopes.has(scope)) this.scopes.set(scope, { revision: 0, overrides: {} });
    return this.scopes.get(scope)!;
  }
  exportState(): Record<string, ScopeRecord> { return Object.fromEntries([...this.scopes].map(([key, value]) => [key, clone(value)])); }
  exportRuntime(): SettingsRuntime { return clone({ previews: [...this.previews.values()], undoRecords: [...this.undoRecords.values()] }); }
  read(scope: ScopeId) {
    const local = this.ensure(scope);
    const global = this.ensure('global');
    const effective: Record<string, SettingValue> = {};
    const provenance: Record<string, string> = {};
    for (const key of Object.keys(DEFAULTS) as SettingKey[]) {
      // Presence, not truthiness: false and zero are genuine overrides.
      if (scope !== 'global' && Object.hasOwn(local.overrides, key)) { effective[key] = local.overrides[key]!; provenance[key] = scope; }
      else if (Object.hasOwn(global.overrides, key)) { effective[key] = global.overrides[key]!; provenance[key] = 'global'; }
      else { effective[key] = DEFAULTS[key]; provenance[key] = 'default'; }
    }
    return { scope, revision: local.revision, globalRevision: global.revision, overrides: clone(local.overrides), effective, provenance };
  }
  patch(scope: ScopeId, expectedRevision: number, changes: Record<string, unknown>, expectedGlobalRevision?: number) {
    const current = this.ensure(scope);
    invariant(current.revision === expectedRevision, 'revision_conflict', 'Settings changed. Reload before applying this change.', 409);
    invariant(expectedGlobalRevision === undefined || this.ensure('global').revision === expectedGlobalRevision,
      'revision_conflict', 'Inherited global settings changed. Reload before applying this change.', 409);
    invariant(changes && typeof changes === 'object' && !Array.isArray(changes), 'invalid_settings', 'Expected a settings map.');
    for (const [key, value] of Object.entries(changes)) invariant(Object.hasOwn(DEFAULTS, key) && validValue(key as SettingKey, value), 'invalid_setting', `Invalid setting: ${key}.`);
    current.overrides = { ...current.overrides, ...clone(changes) } as Partial<Record<SettingKey, SettingValue>>;
    current.revision++;
    return this.read(scope);
  }
  previewReset(targets: ResetTarget[]) {
    invariant(Array.isArray(targets) && targets.length > 0 && targets.length <= 1000, 'invalid_reset', 'A reset needs a bounded, explicit target list.');
    invariant(new Set(targets.map(t => t.scope)).size === targets.length, 'duplicate_scope', 'Each settings scope may appear once.');
    const snapshot: Record<string, ScopeRecord> = {};
    for (const target of targets) {
      const current = this.ensure(target.scope);
      invariant(current.revision === target.expectedRevision, 'revision_conflict', 'A selected settings scope changed.', 409);
      keysFor(target.selection);
      snapshot[target.scope] = clone(current);
    }
    const globalSnapshot = clone(this.ensure('global'));
    const preview: ResetPreview = { previewId: randomUUID(), createdAt: Date.now(), expiresAt: Date.now() + 600_000,
      targets: clone(targets), capturedScopes: targets.map(t => t.scope), snapshot, globalSnapshot,
      configurationHash: createHash('sha256').update(JSON.stringify({ snapshot, globalSnapshot })).digest('hex') };
    this.previews.set(preview.previewId, preview);
    return clone(preview);
  }
  applyReset(previewId: string) {
    const preview = this.previews.get(previewId);
    invariant(preview, 'missing_preview', 'This reset preview is missing or was already used.', 404);
    invariant(preview.expiresAt > Date.now(), 'expired_preview', 'This reset preview expired.', 409);
    invariant(this.ensure('global').revision === preview.globalSnapshot.revision, 'revision_conflict', 'Inherited global settings changed. Create a fresh preview.', 409);
    // Check every scope before changing any of them. Newly registered projects are not added.
    for (const target of preview.targets) invariant(this.ensure(target.scope).revision === target.expectedRevision, 'revision_conflict', 'A captured scope changed. Create a new preview.', 409);
    const expectedRevisions: Record<string, number> = {};
    for (const target of preview.targets) {
      const current = this.ensure(target.scope);
      for (const key of keysFor(target.selection)) delete current.overrides[key];
      current.revision++;
      expectedRevisions[target.scope] = current.revision;
    }
    const undo: UndoRecord = { undoId: randomUUID(), before: clone(preview.snapshot), expectedRevisions, used: false };
    this.undoRecords.set(undo.undoId, undo);
    this.previews.delete(previewId);
    return { undoId: undo.undoId, capturedScopes: preview.capturedScopes, configurationHash: preview.configurationHash,
      states: preview.capturedScopes.map(scope => this.read(scope)) };
  }
  undo(undoId: string) {
    const undo = this.undoRecords.get(undoId);
    invariant(undo && !undo.used, 'missing_undo', 'This undo receipt is missing or was already used.', 404);
    for (const [scope, revision] of Object.entries(undo.expectedRevisions)) invariant(this.ensure(scope as ScopeId).revision === revision, 'revision_conflict', 'A reset scope changed after reset; undo would overwrite it.', 409);
    for (const [scope, before] of Object.entries(undo.before)) {
      const current = this.ensure(scope as ScopeId);
      current.overrides = clone(before.overrides);
      current.revision++;
    }
    undo.used = true;
    return { restoredScopes: Object.keys(undo.before), states: Object.keys(undo.before).map(scope => this.read(scope as ScopeId)) };
  }
}
