import { constants, type Stats } from 'node:fs';
import { lstat, mkdir, open, rename, unlink, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DomainError, invariant } from './contracts.ts';

const AUTH_FILENAME = 'owner-auth.json';
const TOKEN_BYTES = 32;
const PAIRING_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PAIRINGS = 32;
const MAX_SESSIONS = 64;

type SecretRecord = { hash: string; expiresAt: number };
type AuthState = {
  schemaVersion: 1;
  installationId: string;
  pairings: SecretRecord[];
  sessions: SecretRecord[];
};

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isNodeError = (error: unknown, code: string) => error instanceof Error && 'code' in error && error.code === code;
const stateError = (code: string, message: string, status = 500) => new DomainError(code, message, status);

function validateRecord(value: unknown): SecretRecord | undefined {
  if (!isRecord(value) || Object.keys(value).length !== 2 || typeof value.hash !== 'string' || typeof value.expiresAt !== 'number') return undefined;
  if (!/^[0-9a-f]{64}$/.test(value.hash) || !Number.isSafeInteger(value.expiresAt) || value.expiresAt < 0) return undefined;
  return { hash: value.hash, expiresAt: value.expiresAt };
}

function parseState(value: unknown): AuthState {
  if (!isRecord(value) || Object.keys(value).length !== 4 || value.schemaVersion !== 1 || typeof value.installationId !== 'string'
    || !/^[0-9a-f]{32}$/.test(value.installationId) || !Array.isArray(value.pairings) || !Array.isArray(value.sessions)
    || value.pairings.length > MAX_PAIRINGS || value.sessions.length > MAX_SESSIONS) {
    throw stateError('auth_state_corrupt', 'Owner authentication state is corrupt and must be restored by the owner.');
  }
  const pairings: SecretRecord[] = [];
  const sessions: SecretRecord[] = [];
  const hashes = new Set<string>();
  for (const item of value.pairings) {
    const record = validateRecord(item);
    if (!record || hashes.has(record.hash)) throw stateError('auth_state_corrupt', 'Owner authentication state is corrupt and must be restored by the owner.');
    hashes.add(record.hash);
    pairings.push(record);
  }
  for (const item of value.sessions) {
    const record = validateRecord(item);
    if (!record || hashes.has(record.hash)) throw stateError('auth_state_corrupt', 'Owner authentication state is corrupt and must be restored by the owner.');
    hashes.add(record.hash);
    sessions.push(record);
  }
  return { schemaVersion: 1, installationId: value.installationId, pairings, sessions };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function equalHash(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left, 'hex');
  const rightBytes = Buffer.from(right, 'hex');
  return leftBytes.byteLength === rightBytes.byteLength && timingSafeEqual(leftBytes, rightBytes);
}

function freshInstallation(): AuthState {
  return { schemaVersion: 1, installationId: randomBytes(16).toString('hex'), pairings: [], sessions: [] };
}

async function verifyPrivateDirectory(directory: string, create: boolean): Promise<void> {
  if (create) {
    try { await mkdir(directory, { recursive: true, mode: 0o700 }); }
    catch { throw stateError('auth_state_unavailable', 'Owner authentication state directory is unavailable.'); }
  }
  let info: Stats;
  try { info = await lstat(directory); }
  catch { throw stateError('auth_state_unavailable', 'Owner authentication state directory is unavailable.'); }
  invariant(info.isDirectory() && !info.isSymbolicLink(), 'auth_state_directory', 'Owner authentication state directory must be a real private directory.', 500);
  invariant((info.mode & 0o7777) === 0o700 && info.uid === process.getuid?.(), 'auth_state_permissions', 'Owner authentication state directory must belong to this user and be inaccessible to others.', 500);
}

export class OwnerAuth {
  readonly cookieName: string;
  private readonly stateDirectory: string;
  private readonly authPath: string;
  private state: AuthState;
  private mutationQueue: Promise<unknown> = Promise.resolve();

  private constructor(stateDirectory: string, state: AuthState) {
    this.stateDirectory = stateDirectory;
    this.authPath = path.join(stateDirectory, AUTH_FILENAME);
    this.state = state;
    this.cookieName = `canopy_owner_${state.installationId}`;
  }

  static async open(stateDirectory: string): Promise<OwnerAuth> {
    invariant(typeof stateDirectory === 'string' && stateDirectory.length > 0 && !stateDirectory.includes('\0') && path.isAbsolute(stateDirectory),
      'invalid_auth_state', 'Owner authentication state directory must be an absolute path.');
    const directory = path.resolve(stateDirectory);
    await verifyPrivateDirectory(directory, true);
    const authPath = path.join(directory, AUTH_FILENAME);
    let info: Stats | undefined;
    try { info = await lstat(authPath); }
    catch (error) {
      if (!isNodeError(error, 'ENOENT')) throw stateError('auth_state_unavailable', 'Owner authentication state is unavailable.');
    }
    if (!info) {
      const state = freshInstallation();
      await OwnerAuth.persist(directory, authPath, state);
      return new OwnerAuth(directory, state);
    }
    invariant(info.isFile() && !info.isSymbolicLink() && (info.mode & 0o7777) === 0o600 && info.nlink === 1,
      'auth_state_permissions', 'Owner authentication state file must be a private regular file.', 500);
    let handle: FileHandle;
    try { handle = await open(authPath, constants.O_RDONLY | constants.O_NOFOLLOW); }
    catch { throw stateError('auth_state_unavailable', 'Owner authentication state is unavailable.'); }
    try {
      const current = await handle.stat();
      invariant(current.isFile() && current.nlink === 1 && (current.mode & 0o7777) === 0o600 && current.uid === process.getuid?.() && current.size <= 65_536,
        'auth_state_permissions', 'Owner authentication state file must be a private regular file.', 500);
      let parsed: unknown;
      try { parsed = JSON.parse(await handle.readFile({ encoding: 'utf8' })); }
      catch { throw stateError('auth_state_corrupt', 'Owner authentication state is corrupt and must be restored by the owner.'); }
      return new OwnerAuth(directory, parseState(parsed));
    } finally {
      await handle.close();
    }
  }

  private static async persist(directory: string, authPath: string, state: AuthState): Promise<void> {
    await verifyPrivateDirectory(directory, false);
    let current: Stats | undefined;
    try { current = await lstat(authPath); }
    catch (error) { if (!isNodeError(error, 'ENOENT')) throw stateError('auth_state_unavailable', 'Owner authentication state is unavailable.'); }
    if (current) invariant(current.isFile() && !current.isSymbolicLink() && (current.mode & 0o7777) === 0o600 && current.nlink === 1,
      'auth_state_permissions', 'Owner authentication state file must be a private regular file.', 500);

    const temporaryPath = path.join(directory, `.${AUTH_FILENAME}.${randomBytes(16).toString('hex')}.tmp`);
    let temporary: FileHandle | undefined;
    let renamed = false;
    try {
      temporary = await open(temporaryPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      await temporary.chmod(0o600);
      await temporary.writeFile(`${JSON.stringify(state)}\n`, { encoding: 'utf8' });
      await temporary.sync();
      await temporary.close();
      temporary = undefined;
      await rename(temporaryPath, authPath);
      renamed = true;
      const directoryHandle = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      try { await directoryHandle.sync(); }
      finally { await directoryHandle.close(); }
    } catch (error) {
      throw error instanceof DomainError ? error : stateError('auth_state_persist_failed', 'Owner authentication state could not be saved.');
    } finally {
      if (temporary) await temporary.close().catch(() => {});
      if (!renamed) await unlink(temporaryPath).catch(() => {});
    }
  }

  private mutate<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.mutationQueue.then(operation, operation);
    this.mutationQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  private static expired(state: AuthState, now: number): AuthState {
    return {
      schemaVersion: 1,
      installationId: state.installationId,
      pairings: state.pairings.filter(record => record.expiresAt > now),
      sessions: state.sessions.filter(record => record.expiresAt > now),
    };
  }

  private async save(next: AuthState): Promise<void> {
    await OwnerAuth.persist(this.stateDirectory, this.authPath, next);
    this.state = next;
  }

  private static token(value: string, code: string, label: string): string {
    invariant(typeof value === 'string' && /^[0-9a-f]{64}$/.test(value), code, `${label} is invalid or expired.`, 401);
    return value;
  }

  async issuePairing(): Promise<string> {
    return this.mutate(async () => {
      const now = Date.now();
      const current = OwnerAuth.expired(this.state, now);
      invariant(current.pairings.length < MAX_PAIRINGS, 'pairing_limit', 'Too many outstanding owner pairings.', 429);
      const token = randomBytes(TOKEN_BYTES).toString('hex');
      const next: AuthState = {
        schemaVersion: 1,
        installationId: current.installationId,
        pairings: [...current.pairings, { hash: hashToken(token), expiresAt: now + PAIRING_TTL_MS }],
        sessions: current.sessions,
      };
      await this.save(next);
      return token;
    });
  }

  async exchange(pairingToken: string): Promise<string> {
    return this.mutate(async () => {
      const token = OwnerAuth.token(pairingToken, 'invalid_pairing', 'Pairing token');
      const now = Date.now();
      const current = OwnerAuth.expired(this.state, now);
      const candidate = hashToken(token);
      let matched = -1;
      for (let index = 0; index < current.pairings.length; index++) {
        if (equalHash(candidate, current.pairings[index].hash) && matched < 0) matched = index;
      }
      if (matched < 0) {
        if (current.pairings.length !== this.state.pairings.length || current.sessions.length !== this.state.sessions.length) await this.save(current);
        invariant(false, 'invalid_pairing', 'Pairing token is invalid or expired.', 401);
      }
      if (current.sessions.length >= MAX_SESSIONS) {
        if (current.pairings.length !== this.state.pairings.length || current.sessions.length !== this.state.sessions.length) await this.save(current);
        throw new DomainError('session_limit', 'Too many browser sessions are active.', 429);
      }
      const sessionToken = randomBytes(TOKEN_BYTES).toString('hex');
      const next: AuthState = {
        schemaVersion: 1,
        installationId: current.installationId,
        pairings: current.pairings.filter((_, index) => index !== matched),
        sessions: [...current.sessions, { hash: hashToken(sessionToken), expiresAt: now + SESSION_TTL_MS }],
      };
      await this.save(next);
      return sessionToken;
    });
  }

  authorize(sessionToken: string): boolean {
    if (typeof sessionToken !== 'string' || !/^[0-9a-f]{64}$/.test(sessionToken)) return false;
    const candidate = hashToken(sessionToken);
    let authorized = false;
    const now = Date.now();
    for (const record of this.state.sessions) {
      if (record.expiresAt > now && equalHash(candidate, record.hash)) authorized = true;
    }
    return authorized;
  }

  async revokeAll(): Promise<void> {
    return this.mutate(async () => {
      const next: AuthState = { schemaVersion: 1, installationId: this.state.installationId, pairings: [], sessions: [] };
      await this.save(next);
    });
  }
}

