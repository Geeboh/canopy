import { homedir } from 'node:os';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { invariant, objectInput } from './contracts.ts';

export const PACKAGE_NAME = '@geeboh/canopy';
export interface InstallationPaths { state: string; assets: string; unit: string; socket: string }
export interface InstallationRecord {
  schemaVersion: 1;
  id: string;
  version: string;
  revision: number;
  port: number;
  paths: InstallationPaths;
  node: string;
  omp: string;
  ompEnvironment: Record<string, string>;
  release: string;
  bridge: string;
  supervision: 'systemd' | 'direct';
  installedAt: string;
}
export function installationPaths(): InstallationPaths {
  const isolated = process.env.CANOPY_HOME;
  const state = process.env.CANOPY_STATE_DIR || (isolated ? path.join(isolated, 'state') : path.join(process.env.XDG_STATE_HOME || path.join(homedir(), '.local/state'), 'canopy'));
  const assets = isolated ? path.join(isolated, 'app') : path.join(process.env.XDG_DATA_HOME || path.join(homedir(), '.local/share'), 'canopy');
  const config = isolated ? path.join(isolated, 'config') : process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config');
  invariant([state, assets, config].every(value => path.isAbsolute(value) && !/[\u0000-\u001f\u007f]/.test(value)), 'invalid_installation_path', 'Canopy installation directories must be absolute paths without control characters.');
  const socket = path.join(state, 'control.sock');
  invariant(Buffer.byteLength(socket) < 104, 'socket_path_too_long', 'The Canopy state path is too long for a Linux control socket.');
  const unitName = isolated ? `canopy-qa-${createHash('sha256').update(state).digest('hex').slice(0, 12)}.service` : 'canopy.service';
  return { state, assets, socket, unit: path.join(config, 'systemd/user', unitName) };
}
export async function readInstallation(paths = installationPaths()): Promise<InstallationRecord> {
  const record = objectInput(JSON.parse(await readFile(path.join(paths.state, 'installation.json'), 'utf8')));
  invariant(record.schemaVersion === 1 && typeof record.id === 'string' && /^[a-f0-9-]{36}$/.test(record.id), 'invalid_installation', 'Installation identity is missing or unsupported.', 409);
  const storedPaths = objectInput(record.paths);
  invariant(storedPaths.state === paths.state && storedPaths.socket === paths.socket && typeof storedPaths.assets === 'string' && typeof storedPaths.unit === 'string', 'invalid_installation', 'Installation paths do not match this service.', 409);
  invariant(path.isAbsolute(storedPaths.assets) && path.isAbsolute(storedPaths.unit) && /^canopy(?:-qa-[a-f0-9]{12})?\.service$/.test(path.basename(storedPaths.unit)), 'invalid_installation', 'Invalid application or service-unit path.', 409);
  for (const key of ['version', 'node', 'omp', 'release', 'bridge', 'installedAt']) invariant(typeof record[key] === 'string', 'invalid_installation', `Installation field ${key} is invalid.`, 409);
  invariant(Number.isInteger(record.port) && Number(record.port) >= 0 && Number(record.port) <= 65535, 'invalid_installation', 'Invalid dashboard port.', 409);
  for (const key of ['node', 'omp', 'release', 'bridge']) invariant(path.isAbsolute(String(record[key])), 'invalid_installation', 'Installation executables and assets must have absolute paths.', 409);
  invariant(record.supervision === 'systemd' || record.supervision === 'direct', 'invalid_installation', 'Unknown service supervision.', 409);
  invariant(Number.isSafeInteger(record.revision) && Number(record.revision) > 0, 'invalid_installation', 'Invalid installation revision.', 409);
  const environment = objectInput(record.ompEnvironment);
  invariant(Object.entries(environment).every(([key, value]) => ['HOME', 'OMP_PROFILE', 'PI_PROFILE', 'PI_CONFIG_DIR', 'PI_CODING_AGENT_DIR', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME'].includes(key) && typeof value === 'string'), 'invalid_installation', 'Unexpected OMP environment fields.', 409);
  return record as unknown as InstallationRecord;
}
