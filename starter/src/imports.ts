import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { invariant, DomainError, type Project } from './contracts.ts';
import { rooted, RootedError, type RootDescriptor, type RootedDirectory, type RootedListing } from './rooted.ts';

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
function hasControl(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      index++;
    } else if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}
function relativeInput(value: unknown): string {
  invariant(typeof value === 'string' && value.length > 0 && value.length <= 4096, 'invalid_path', 'Choose a relative folder path.');
  invariant(!hasControl(value) && !path.isAbsolute(value) && !path.win32.isAbsolute(value)
    && !value.includes('\\') && !value.split('/').includes('..'), 'invalid_path', 'Absolute paths, backslashes, parent traversal and control characters are not allowed here.');
  return value;
}
function filesystemError(error: unknown, fallback = 'directory_unavailable'): DomainError {
  if (error instanceof DomainError) return error;
  if (error instanceof RootedError) {
    const status = error.status;
    if (error.code === 'rooted_unavailable') return new DomainError('rooted_unavailable', 'Race-safe rooted filesystem access is unavailable on this host.', status);
    if (error.code === 'outside_root') return new DomainError('outside_root', 'The requested path is outside the selected base folder.', status);
    if (error.code === 'root_changed') return new DomainError('root_changed', 'The approved base folder identity changed.', status);
    if (error.code === 'directory_changed') return new DomainError('directory_changed', 'The selected folder changed while it was inspected.', status);
    if (error.code === 'not_directory') return new DomainError('not_directory', 'Select a directory.', 400);
    if (error.code === 'invalid_path') return new DomainError('invalid_path', 'Choose a valid relative path.', 400);
    return new DomainError(fallback, 'The selected directory is unavailable or cannot be read.', status);
  }
  return new DomainError(fallback, 'The selected directory is unavailable or cannot be read.', 409);
}
function descriptor(root: BaseRoot): RootDescriptor {
  return { canonicalPath: root.canonicalPath, directoryIdentity: root.directoryIdentity };
}
async function directoryInfo(target: string, expectedDirectoryIdentity?: string): Promise<RootedDirectory> {
  try {
    return await rooted.inspectRoot(target, expectedDirectoryIdentity);
  } catch (error) {
    throw filesystemError(error);
  }
}
export class ImportRegistry {
  roots: BaseRoot[];
  previews = new Map<string, ImportPreview>();
  registered: Project[];
  private availability = new Map<string, boolean>();
  constructor(roots: BaseRoot[] = [], projects: Project[] = []) { this.roots = structuredClone(roots); this.registered = structuredClone(projects); }
  listRoots() {
    return this.roots.map(root => {
      const { directoryIdentity, ...display } = root;
      return { ...display, displayPath: root.canonicalPath, available: this.availability.get(root.id) ?? null };
    });
  }
  async addRoot(absolutePath: unknown, label: unknown) {
    invariant(typeof absolutePath === 'string' && path.isAbsolute(absolutePath) && !hasControl(absolutePath), 'invalid_root', 'Choose an absolute local base folder.');
    const info = await directoryInfo(absolutePath);
    invariant(info.canonicalPath !== path.parse(info.canonicalPath).root, 'root_too_broad', 'Choose a project folder, rather than the entire filesystem.');
    invariant(!this.roots.some(root => root.canonicalPath === info.canonicalPath || root.directoryIdentity === info.directoryIdentity), 'duplicate_root', 'This base folder is already registered.', 409);
    const root: BaseRoot = { ...info, id: randomUUID(), hostId: 'local', label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 120) : path.basename(info.canonicalPath), enabled: true, revision: 1 };
    this.roots.push(root);
    this.availability.set(root.id, true);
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
    const info = await directoryInfo(root.canonicalPath, root.directoryIdentity);
    invariant(info.canonicalPath === root.canonicalPath && info.directoryIdentity === root.directoryIdentity, 'root_changed', 'This folder identity changed and needs a new registration.', 409);
    this.availability.set(rootId, true);
    return this.toggleRoot(rootId, expectedRevision, true);
  }
  async resolve(rootId: string, input: unknown) {
    const relativePath = relativeInput(input);
    const root = this.roots.find(r => r.id === rootId);
    invariant(root, 'missing_root', 'Base folder not found.', 404);
    invariant(root.enabled, 'root_disabled', 'This base folder is disabled.', 409);
    const rootRevision = root.revision;
    let freshRoot: RootedDirectory;
    try {
      freshRoot = await directoryInfo(root.canonicalPath, root.directoryIdentity);
    } catch (error) {
      if (error instanceof DomainError && (error.code === 'root_changed' || error.code === 'directory_unavailable' || error.code === 'rooted_unavailable')) this.availability.set(rootId, false);
      throw error;
    }
    invariant(freshRoot.canonicalPath === root.canonicalPath && freshRoot.directoryIdentity === root.directoryIdentity, 'root_changed', 'The base folder identity changed. Register it again.', 409);
    let info: RootedDirectory;
    try {
      info = await rooted.inspectDirectory(descriptor(root), relativePath);
    } catch (error) {
      throw filesystemError(error, 'directory_unavailable');
    }
    invariant(root.enabled && root.revision === rootRevision, 'root_changed', 'The base folder changed during this request.', 409);
    this.availability.set(rootId, true);
    return { root, rootRevision, relativePath, canonicalPath: info.canonicalPath, directoryIdentity: info.directoryIdentity };
  }
  async browse(rootId: string, relativePath: unknown) {
    const resolved = await this.resolve(rootId, relativePath);
    let listing: RootedListing;
    try {
      listing = await rooted.listDirectory(descriptor(resolved.root), resolved.relativePath);
    } catch (error) {
      throw filesystemError(error, 'directory_unavailable');
    }
    const rechecked = await this.resolve(rootId, relativePath);
    invariant(rechecked.rootRevision === resolved.rootRevision && listing.directoryIdentity === resolved.directoryIdentity && rechecked.directoryIdentity === resolved.directoryIdentity,
      'directory_changed', 'The selected folder changed while listing it.', 409);
    const folders = listing.entries.map(entry => ({ name: entry.name, relativePath: path.posix.join(resolved.relativePath, entry.name), available: entry.available }));
    return { rootId, hostId: 'local', relativePath: resolved.relativePath, folders: folders.sort((a, b) => a.name.localeCompare(b.name)), truncated: listing.truncated };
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
