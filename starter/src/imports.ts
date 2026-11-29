import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, readdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { invariant, DomainError, type Project, type ProjectMetadata } from './contracts.ts';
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
const execFileAsync = promisify(execFile);
const FOOTPRINT_LIMIT = 10_000;
async function git(cwd: string, args: string[]): Promise<string | null> {
  try {
    const result = await execFileAsync('git', ['-C', cwd, ...args], { maxBuffer: 64 * 1024 });
    return result.stdout.slice(0, 64 * 1024).trim();
  } catch {
    return null;
  }
}
function safeRemote(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    return url.toString();
  } catch {
    return value.replace(/\/\/[^/@\s]+@/u, '//');
  }
}
async function footprint(root: string): Promise<ProjectMetadata['fileMetrics']> {
  const pending = [root];
  let count = 0;
  let bytes = 0;
  let complete = true;
  while (pending.length && count < FOOTPRINT_LIMIT) {
    const current = pending.pop()!;
    let entries;
    try { entries = await readdir(current, { withFileTypes: true }); }
    catch { complete = false; continue; }
    for (const entry of entries) {
      if (entry.name === '.git') continue;
      const target = path.join(current, entry.name);
      try {
        const info = await lstat(target);
        if (info.isDirectory()) pending.push(target);
        else if (info.isFile()) { count++; bytes += info.size; }
      } catch { complete = false; }
      if (count >= FOOTPRINT_LIMIT) { complete = false; break; }
    }
  }
  if (pending.length) complete = false;
  const observedAt = new Date().toISOString();
  return { trackedOrIncludedCount: count, logicalBytes: bytes, observedAt, baselineAt: observedAt, baselineFiles: count, baselineBytes: bytes, deltaFiles: null, deltaBytes: null, policyId: 'bounded-filesystem-v1', coverage: complete ? 'complete' : 'partial' };
}
async function projectMetadata(canonicalPath: string): Promise<ProjectMetadata> {
  const [branch, head, lastCommitAt, remote, aheadBehind] = await Promise.all([
    git(canonicalPath, ['symbolic-ref', '--short', '-q', 'HEAD']),
    git(canonicalPath, ['rev-parse', 'HEAD']),
    git(canonicalPath, ['log', '-1', '--format=%cI']),
    git(canonicalPath, ['remote', 'get-url', 'origin']),
    git(canonicalPath, ['rev-list', '--left-right', '--count', '@{upstream}...HEAD']),
  ]);
  const [behind, ahead] = (aheadBehind ?? '').split(/\s+/u).map(Number);
  return {
    owner: null,
    ownerSource: 'unassigned',
    lifecycleState: 'active',
    lastUpdateAt: new Date().toISOString(),
    git: branch || head || lastCommitAt || remote ? { branch, head, lastCommitAt, remote: safeRemote(remote), ahead: Number.isFinite(ahead) ? ahead : null, behind: Number.isFinite(behind) ? behind : null, aheadBehindAsOf: aheadBehind ? new Date().toISOString() : null, lastPushAt: null } : null,
    fileMetrics: await footprint(canonicalPath),
  };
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
    const metadata = await projectMetadata(resolved.canonicalPath);
    const project: Project = { id: 'p_' + createHash('sha256').update(resolved.directoryIdentity).digest('hex').slice(0, 16),
      name: preview.name, sourceMode: 'unobserved', sourceLabel: 'Registered directory; waiting for qualified OMP observation',
      rootId: preview.rootId, relativePath: preview.relativePath, directoryIdentity: resolved.directoryIdentity, items: [], sourceOrigins: {},
      metadata };
    this.registered.push(project);
    this.previews.delete(previewId);
    return structuredClone(project);
  }
  async refreshMetadata(projectId: string) {
    const project = this.registered.find(candidate => candidate.id === projectId);
    invariant(project, 'missing_project', 'Project not found.', 404);
    invariant(project.rootId && project.directoryIdentity, 'unobserved_metadata', 'The project has no registered filesystem binding.', 409);
    const resolved = await this.resolve(project.rootId, project.relativePath ?? '.');
    invariant(resolved.directoryIdentity === project.directoryIdentity, 'project_changed', 'The registered project directory identity changed.', 409);
    const previous = project.metadata?.fileMetrics;
    const nextMetadata = await projectMetadata(resolved.canonicalPath);
    const next = nextMetadata.fileMetrics;
    invariant(next, 'metadata_unavailable', 'The footprint scan returned no metrics.', 409);
    const comparable = previous && previous.policyId === next.policyId && previous.coverage === 'complete' && next.coverage === 'complete'
      && previous.baselineFiles !== null && previous.baselineBytes !== null;
    next.baselineAt = previous?.baselineAt ?? previous?.observedAt ?? next.observedAt;
    next.baselineFiles = previous?.baselineFiles ?? previous?.trackedOrIncludedCount ?? next.trackedOrIncludedCount;
    next.baselineBytes = previous?.baselineBytes ?? previous?.logicalBytes ?? next.logicalBytes;
    next.deltaFiles = comparable ? next.trackedOrIncludedCount - next.baselineFiles : null;
    next.deltaBytes = comparable ? next.logicalBytes - next.baselineBytes : null;
    project.metadata = { ...project.metadata, ...nextMetadata, fileMetrics: next, lastUpdateAt: new Date().toISOString() };
    return structuredClone(project.metadata);
  }
}
