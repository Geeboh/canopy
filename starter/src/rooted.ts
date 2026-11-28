import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_PATH_LENGTH = 4096;
const DEFAULT_MAX_ENTRIES = 500;
const MAX_ENTRIES = 500;
const DEFAULT_MAX_BYTES = 1024 * 1024;
const MAX_BYTES = 1024 * 1024;
const MAX_PROTOCOL_BYTES = 8 * 1024 * 1024;
const DEFAULT_BINARY_PATH = process.env.CANOPY_ROOTED_BINARY || fileURLToPath(new URL('../native/rooted', import.meta.url));

export interface RootDescriptor {
  canonicalPath: string;
  directoryIdentity: string;
}

export interface RootedDirectory extends RootDescriptor {}

export interface RootedEntry {
  name: string;
  available: boolean;
}

export interface RootedListing {
  directoryIdentity: string;
  entries: RootedEntry[];
  truncated: boolean;
}

export interface RootedRead {
  bytes: number;
  data: Buffer;
  truncated: boolean;
}

export interface RootedListOptions {
  maxEntries?: number;
  signal?: AbortSignal;
}

export interface RootedReadOptions {
  maxBytes?: number;
  signal?: AbortSignal;
}

export class RootedError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = statusForCode(code)) {
    super(message);
    this.name = 'RootedError';
    this.code = code;
    this.status = status;
  }
}

function statusForCode(code: string): number {
  if (code === 'outside_root') return 403;
  if (code === 'invalid_path' || code === 'invalid_operation') return 400;
  if (code === 'rooted_busy') return 429;
  if (code === 'rooted_unavailable' || code === 'rooted_timeout') return 503;
  return 409;
}

function abortError(): Error {
  const error = new Error('The rooted operation was aborted.');
  error.name = 'AbortError';
  return error;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RootedError('protocol_error', 'The rooted helper returned invalid data.');
  return value as Record<string, unknown>;
}

function stringField(value: Record<string, unknown>, field: string): string {
  const result = value[field];
  if (typeof result !== 'string') throw new RootedError('protocol_error', 'The rooted helper returned invalid data.');
  return result;
}

function booleanField(value: Record<string, unknown>, field: string): boolean {
  const result = value[field];
  if (typeof result !== 'boolean') throw new RootedError('protocol_error', 'The rooted helper returned invalid data.');
  return result;
}

function numberField(value: Record<string, unknown>, field: string): number {
  const result = value[field];
  if (typeof result !== 'number' || !Number.isSafeInteger(result) || result < 0) throw new RootedError('protocol_error', 'The rooted helper returned invalid data.');
  return result;
}

function validateAbsolutePath(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_PATH_LENGTH || !path.isAbsolute(value) || hasControl(value)) {
    throw new RootedError('invalid_path', 'Choose an absolute local root folder.');
  }
  return value;
}

function validateRelativePath(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_PATH_LENGTH || path.isAbsolute(value) || path.win32.isAbsolute(value)
    || value.includes('\\') || hasControl(value) || value.split('/').some(component => component === '..')) {
    throw new RootedError('invalid_path', 'Choose a relative folder or file path.');
  }
  return value;
}

function hasControl(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (index + 1 >= value.length || next < 0xdc00 || next > 0xdfff) return true;
      index++;
    } else if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}
function identityParts(identity: string): [string, string] {
  const match = /^local:([0-9]+):([0-9]+)$/.exec(identity);
  if (!match) throw new RootedError('invalid_root', 'The approved root identity is invalid.');
  return [match[1], match[2]];
}

function validateRoot(root: RootDescriptor): RootDescriptor {
  validateAbsolutePath(root.canonicalPath);
  identityParts(root.directoryIdentity);
  return root;
}

function validateBound(value: number | undefined, fallback: number, maximum: number, field: string): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result < 1 || result > maximum) throw new RootedError('invalid_bound', `${field} is outside the supported bound.`);
  return result;
}

function decodeResponse(output: Buffer): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output.toString('utf8'));
  } catch {
    throw new RootedError('protocol_error', 'The rooted helper returned invalid data.');
  }
  const result = record(parsed);
  if (result.ok === false) {
    const code = typeof result.code === 'string' ? result.code : 'protocol_error';
    const message = typeof result.message === 'string' ? result.message : 'The rooted helper rejected the operation.';
    throw new RootedError(code, message);
  }
  if (result.ok !== true) throw new RootedError('protocol_error', 'The rooted helper returned invalid data.');
  return result;
}

export class RootedClient {
  readonly binaryPath: string;
  private active = 0;

  constructor(binaryPath = DEFAULT_BINARY_PATH) {
    this.binaryPath = path.resolve(binaryPath);
  }

  async inspectRoot(absolutePath: unknown, expectedDirectoryIdentity?: string): Promise<RootedDirectory> {
    const rootPath = validateAbsolutePath(absolutePath);
    let result: Record<string, unknown>;
    if (expectedDirectoryIdentity === undefined) {
      result = await this.execute(['inspect', rootPath]);
      const canonicalPath = stringField(result, 'canonicalPath');
      const directoryIdentity = stringField(result, 'directoryIdentity');
      identityParts(directoryIdentity);
      if (!path.isAbsolute(canonicalPath) || hasControl(canonicalPath)) throw new RootedError('protocol_error', 'The rooted helper returned an invalid root path.');
      return { canonicalPath, directoryIdentity };
    }
    const [device, inode] = identityParts(expectedDirectoryIdentity);
    result = await this.execute(['inspect', rootPath, device, inode, '.']);
    const directoryIdentity = stringField(result, 'directoryIdentity');
    identityParts(directoryIdentity);
    if (directoryIdentity !== expectedDirectoryIdentity) throw new RootedError('root_changed', 'The approved root identity changed.');
    return { canonicalPath: rootPath, directoryIdentity };
  }

  async inspectDirectory(root: RootDescriptor, relativePath: unknown, signal?: AbortSignal): Promise<RootedDirectory> {
    validateRoot(root);
    const relative = validateRelativePath(relativePath);
    const [device, inode] = identityParts(root.directoryIdentity);
    const result = await this.execute(['inspect', root.canonicalPath, device, inode, relative], signal);
    const directoryIdentity = stringField(result, 'directoryIdentity');
    identityParts(directoryIdentity);
    return { canonicalPath: path.posix.resolve(root.canonicalPath, relative), directoryIdentity };
  }

  async listDirectory(root: RootDescriptor, relativePath: unknown, options: RootedListOptions = {}): Promise<RootedListing> {
    validateRoot(root);
    const relative = validateRelativePath(relativePath);
    const maximum = validateBound(options.maxEntries, DEFAULT_MAX_ENTRIES, MAX_ENTRIES, 'maxEntries');
    const [device, inode] = identityParts(root.directoryIdentity);
    const result = await this.execute(['list', root.canonicalPath, device, inode, relative, String(maximum)], options.signal);
    const rawEntries = result.entries;
    if (!Array.isArray(rawEntries) || rawEntries.length > maximum) throw new RootedError('protocol_error', 'The rooted helper returned invalid entries.');
    const entries = rawEntries.map(value => {
      const item = record(value);
      return { name: stringField(item, 'name'), available: booleanField(item, 'available') };
    });
    const directoryIdentity = stringField(result, 'directoryIdentity');
    identityParts(directoryIdentity);
    return { directoryIdentity, entries, truncated: booleanField(result, 'truncated') };
  }

  async readFile(root: RootDescriptor, relativePath: unknown, options: RootedReadOptions = {}): Promise<RootedRead> {
    validateRoot(root);
    const relative = validateRelativePath(relativePath);
    const maximum = validateBound(options.maxBytes, DEFAULT_MAX_BYTES, MAX_BYTES, 'maxBytes');
    const [device, inode] = identityParts(root.directoryIdentity);
    const result = await this.execute(['read', root.canonicalPath, device, inode, relative, String(maximum)], options.signal);
    const encoded = stringField(result, 'data');
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) throw new RootedError('protocol_error', 'The rooted helper returned invalid file data.');
    const data = Buffer.from(encoded, 'base64');
    const bytes = numberField(result, 'bytes');
    if (bytes !== data.length || bytes > maximum) throw new RootedError('protocol_error', 'The rooted helper returned invalid file data.');
    return { bytes, data, truncated: booleanField(result, 'truncated') };
  }
  private execute(arguments_: string[], signal?: AbortSignal): Promise<Record<string, unknown>> {
    if (signal?.aborted) return Promise.reject(abortError());
    if (this.active >= 8) return Promise.reject(new RootedError('rooted_busy', 'Filesystem observation is busy. Retry after current requests finish.'));
    this.active++;
    const { promise, resolve, reject } = Promise.withResolvers<Record<string, unknown>>();
    const child = spawn(this.binaryPath, arguments_, { stdio: ['ignore', 'pipe', 'ignore'] });
    const stdout = child.stdout;
    const chunks: Buffer[] = [];
    let outputLength = 0;
    let settled = false;
    let abort = () => {};
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      signal?.removeEventListener('abort', abort);
      callback();
    };
    const deadline = setTimeout(() => {
      child.kill('SIGKILL');
      finish(() => reject(new RootedError('rooted_timeout', 'Filesystem observation exceeded its time limit.')));
    }, 5000);
    abort = () => {
      if (settled) return;
      child.kill('SIGTERM');
      finish(() => reject(abortError()));
    };
    if (!stdout) {
      child.kill('SIGKILL');
      finish(() => reject(new RootedError('rooted_unavailable', 'The rooted helper is unavailable.')));
      return promise;
    }
    stdout.on('data', (chunk: Buffer) => {
      if (settled) return;
      outputLength += chunk.length;
      if (outputLength > MAX_PROTOCOL_BYTES) {
        child.kill('SIGKILL');
        finish(() => reject(new RootedError('protocol_limit', 'The rooted helper returned too much data.')));
        return;
      }
      chunks.push(chunk);
    });
    child.once('error', () => {
      finish(() => reject(new RootedError('rooted_unavailable', 'The rooted helper is unavailable.')));
    });
    child.once('close', code => {
      this.active--;
      finish(() => {
        if (code !== 0 && chunks.length === 0) {
          reject(new RootedError('rooted_unavailable', 'The rooted helper is unavailable.'));
          return;
        }
        try { resolve(decodeResponse(Buffer.concat(chunks))); } catch (error) { reject(error); }
      });
    });
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    return promise;
  }
}

export { RootedClient as RootedFilesystem };

export const rooted = new RootedClient();

export function inspectRoot(absolutePath: unknown, expectedDirectoryIdentity?: string): Promise<RootedDirectory> {
  return rooted.inspectRoot(absolutePath, expectedDirectoryIdentity);
}

export function inspectDirectory(root: RootDescriptor, relativePath: unknown, signal?: AbortSignal): Promise<RootedDirectory> {
  return rooted.inspectDirectory(root, relativePath, signal);
}

export function listDirectory(root: RootDescriptor, relativePath: unknown, options?: RootedListOptions): Promise<RootedListing> {
  return rooted.listDirectory(root, relativePath, options);
}

export function readFile(root: RootDescriptor, relativePath: unknown, options?: RootedReadOptions): Promise<RootedRead> {
  return rooted.readFile(root, relativePath, options);
}
