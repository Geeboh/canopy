import { realpath, stat, readdir } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { invariant, DomainError, type Project } from './contracts.ts';

export interface BaseRoot {
  id: string;
  hostId: 'local';
  label: string;
  canonicalPath: string;
  directoryIdentity: string;
  enabled: boolean;
  revision: number;
}
interface ImportPreview {
  previewId: string;
  rootId: string;
  rootRevision: number;
  relativePath: string;
  canonicalPath: string;
  directoryIdentity: string;
  name: string;
  expiresAt: number;
}
export function contained(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}
function relativeInput(value: unknown): string {
  invariant(typeof value === 'string' && value.length > 0 && value.length <= 4096, 'invalid_path', 'Choose a relative folder path.');
  invariant(!value.includes('\0') && !path.isAbsolute(value) && !path.win32.isAbsolute(value)
    && !value.includes('\\') && !value.split('/').includes('..'), 'invalid_path', 'Absolute paths, backslashes and parent traversal are not allowed here.');
  return value;
}
async function directoryInfo(target: string) {
  try {
    const canonicalPath = await realpath(target);
    const info = await stat(canonicalPath);
    invariant(info.isDirectory(), 'not_directory', 'Select a directory.');
    return { canonicalPath, directoryIdentity: `local:${info.dev}:${info.ino}` };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError('directory_unavailable', 'The selected directory is unavailable or cannot be read.', 409);
  }
}
export class ImportRegistry {
  roots: BaseRoot[];
  previews = new Map<string, ImportPreview>();
  registered: Project[];
  constructor(roots: BaseRoot[] = [], projects: Project[] = []) { this.roots = structuredClone(roots); this.registered = structuredClone(projects); }
  listRoots() { return this.roots.map(({ directoryIdentity, ...root }) => ({ ...root, displayPath: root.canonicalPath })); }
  async addRoot(absolutePath: unknown, label: unknown) {
    invariant(typeof absolutePath === 'string' && path.isAbsolute(absolutePath) && !absolutePath.includes('\0'), 'invalid_root', 'Choose an absolute local base folder.');
    const info = await directoryInfo(absolutePath);
    invariant(info.canonicalPath !== path.parse(info.canonicalPath).root, 'root_too_broad', 'Choose a project folder, rather than the entire filesystem.');
    invariant(!this.roots.some(root => root.canonicalPath === info.canonicalPath || root.directoryIdentity === info.directoryIdentity), 'duplicate_root', 'This base folder is already registered.', 409);
    const root: BaseRoot = { ...info, id: randomUUID(), hostId: 'local', label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 120) : path.basename(info.canonicalPath), enabled: true, revision: 1 };
    this.roots.push(root);
    return this.listRoots().find(r => r.id === root.id)!;
  }
  toggleRoot(rootId: string, expectedRevision: number, enabled: boolean) {
    const root = this.roots.find(r => r.id === rootId);
    invariant(root, 'missing_root', 'Base folder not found.', 404);
    invariant(root.revision === expectedRevision, 'revision_conflict', 'The base folder changed. Reload it.', 409);
    invariant(typeof enabled === 'boolean', 'invalid_enabled', 'Enabled must be true or false.');
    root.enabled = enabled;
    root.revision++;
    return this.listRoots().find(r => r.id === rootId)!;
  }
  async approveRoot(rootId: string, expectedRevision: number) {
    const root = this.roots.find(r => r.id === rootId);
    invariant(root, 'missing_root', 'Base folder not found.', 404);
    invariant(root.revision === expectedRevision, 'revision_conflict', 'The base folder changed.', 409);
    const info = await directoryInfo(root.canonicalPath);
    invariant(info.canonicalPath === root.canonicalPath && info.directoryIdentity === root.directoryIdentity, 'root_changed', 'This folder identity changed and needs a new registration.', 409);
    return this.toggleRoot(rootId, expectedRevision, true);
  }
  async resolve(rootId: string, input: unknown) {
    const relativePath = relativeInput(input);
    const root = this.roots.find(r => r.id === rootId);
    invariant(root, 'missing_root', 'Base folder not found.', 404);
    invariant(root.enabled, 'root_disabled', 'This base folder is disabled.', 409);
    const rootRevision = root.revision;
    const freshRoot = await directoryInfo(root.canonicalPath);
    invariant(freshRoot.canonicalPath === root.canonicalPath && freshRoot.directoryIdentity === root.directoryIdentity, 'root_changed', 'The base folder identity changed. Register it again.', 409);
    const requested = path.resolve(root.canonicalPath, relativePath);
    invariant(contained(root.canonicalPath, requested), 'outside_root', 'The folder is outside the selected base folder.', 403);
    const info = await directoryInfo(requested);
    invariant(contained(root.canonicalPath, info.canonicalPath), 'outside_root', 'The folder resolves outside the selected base folder.', 403);
    invariant(root.enabled && root.revision === rootRevision, 'root_changed', 'The base folder changed during this request.', 409);
    return { root, rootRevision, relativePath, ...info };
  }
  async browse(rootId: string, relativePath: unknown) {
    const resolved = await this.resolve(rootId, relativePath);
    let entries;
    try { entries = await readdir(resolved.canonicalPath, { withFileTypes: true }); }
    catch { throw new DomainError('directory_unavailable', 'This folder cannot be listed.', 409); }
    const folders: { name: string; relativePath: string; available: boolean }[] = [];
    for (const entry of entries.slice(0, 500)) {
      if (entry.name.startsWith('.') || (!entry.isDirectory() && !entry.isSymbolicLink())) continue;
      const child = path.posix.join(resolved.relativePath, entry.name);
      try { await this.resolve(rootId, child); folders.push({ name: entry.name, relativePath: child, available: true }); }
      catch { folders.push({ name: entry.name, relativePath: child, available: false }); }
    }
    const rechecked = await this.resolve(rootId, relativePath);
    invariant(rechecked.directoryIdentity === resolved.directoryIdentity, 'directory_changed', 'The selected folder changed while listing it.', 409);
    return { rootId, hostId: 'local', relativePath: resolved.relativePath, folders: folders.sort((a, b) => a.name.localeCompare(b.name)), truncated: entries.length > 500 };
  }
  async preview(rootId: string, relativePath: unknown) {
    const resolved = await this.resolve(rootId, relativePath);
    const duplicate = this.registered.find(project => project.directoryIdentity === resolved.directoryIdentity);
    const preview: ImportPreview = { previewId: randomUUID(), rootId, rootRevision: resolved.rootRevision,
      relativePath: resolved.relativePath, canonicalPath: resolved.canonicalPath, directoryIdentity: resolved.directoryIdentity,
      name: path.basename(resolved.canonicalPath), expiresAt: Date.now() + 600_000 };
    this.previews.set(preview.previewId, preview);
    return { previewId: preview.previewId, rootId, hostId: 'local', relativePath: preview.relativePath, name: preview.name,
      duplicateProjectId: duplicate?.id ?? null, sourceMode: 'unobserved', action: 'register-directory-only', expiresAt: preview.expiresAt,
      explanation: 'Registers this folder without changing its files. Live OMP observation is not implemented in this starter.' };
  }
  async register(previewId: string) {
    const preview = this.previews.get(previewId);
    invariant(preview, 'missing_preview', 'Import preview not found.', 404);
    invariant(preview.expiresAt > Date.now(), 'expired_preview', 'Import preview expired.', 409);
    const resolved = await this.resolve(preview.rootId, preview.relativePath);
    invariant(resolved.rootRevision === preview.rootRevision && resolved.directoryIdentity === preview.directoryIdentity && resolved.canonicalPath === preview.canonicalPath,
      'preview_conflict', 'The folder or base folder changed. Preview the import again.', 409);
    const duplicate = this.registered.find(p => p.directoryIdentity === resolved.directoryIdentity);
    invariant(!duplicate, 'duplicate_project', 'This directory is already registered as a project.', 409);
    const project: Project = { id: 'p_' + createHash('sha256').update(resolved.directoryIdentity).digest('hex').slice(0, 16),
      name: preview.name, sourceMode: 'unobserved', sourceLabel: 'Registered directory; OMP observation unavailable',
      rootId: preview.rootId, relativePath: preview.relativePath, directoryIdentity: resolved.directoryIdentity, items: [],
      metadata: { owner: null, ownerSource: 'unassigned', lifecycleState: 'active', lastUpdateAt: new Date().toISOString(), git: null, fileMetrics: null } };
    this.registered.push(project);
    this.previews.delete(previewId);
    return structuredClone(project);
  }
}
