import { constants } from 'node:fs';
import { access, cp, lstat, mkdir, open, readFile, readdir, realpath, rename, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { invariant, objectInput } from './contracts.ts';
import { ensureService, controlRequest } from './control-client.ts';
import { installationPaths, readInstallation, PACKAGE_NAME, type InstallationRecord } from './installation-paths.ts';

const execute = promisify(execFile);
export async function privateDirectory(directory: string) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const info = await lstat(directory);
  invariant(info.isDirectory() && !info.isSymbolicLink() && info.uid === process.getuid?.() && (info.mode & 0o077) === 0, 'unsafe_installation_directory', 'Canopy requires an owner-only application directory.', 409);
}
export async function writeInstallation(record: InstallationRecord) {
  const filename = path.join(record.paths.state, 'installation.json');
  const temporary = filename + '.' + randomUUID();
  const file = await open(temporary, 'wx', 0o600);
  try { await file.writeFile(JSON.stringify(record, null, 2) + '\n'); await file.sync(); } finally { await file.close(); }
  await rename(temporary, filename);
  const directory = await open(record.paths.state, 'r');
  try { await directory.sync(); } finally { await directory.close(); }
}
async function ompExecutable() {
  for (const directory of (process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute)) {
    const candidate = path.join(directory, 'omp');
    try { await access(candidate, constants.X_OK); return await realpath(candidate); } catch { /* Continue through the trusted executable search path. */ }
  }
  throw new Error('OMP is not installed on the executable search path.');
}
function ompEnvironment() {
  const result: Record<string, string> = {};
  for (const key of ['HOME', 'OMP_PROFILE', 'PI_PROFILE', 'PI_CONFIG_DIR', 'PI_CODING_AGENT_DIR', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']) {
    const value = process.env[key];
    if (value !== undefined) result[key] = value;
  }
  return result;
}
const quoteUnit = (value: string) => {
  invariant(!/[\u0000-\u001f\u007f]/.test(value), 'invalid_service_path', 'Service paths cannot contain control characters.');
  return '"' + value.replaceAll('%', '%%').replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"';
};
async function registerBridge(record: InstallationRecord) {
  const env = { PATH: process.env.PATH, ...record.ompEnvironment };
  const readPlugins = async () => objectInput(JSON.parse((await execute(record.omp, ['plugin', 'list', '--json'], { env, cwd: record.paths.assets, timeout: 15_000, maxBuffer: 2_097_152 })).stdout));
  const installed = await readPlugins();
  const packages = Array.isArray(installed.npm) ? installed.npm : [];
  const previous = packages.find(value => value && typeof value === 'object' && value.name === PACKAGE_NAME);
  if (previous) {
    invariant(typeof previous.path === 'string' && await realpath(previous.path) === record.bridge, 'integration_conflict', 'A different Canopy package already owns this OMP profile. Do not overwrite it.', 409);
    if (previous.enabled === true) return;
    await execute(record.omp, ['plugin', 'enable', PACKAGE_NAME], { env, cwd: record.paths.assets, timeout: 15_000, maxBuffer: 65_536 });
  } else {
    await execute(record.omp, ['plugin', 'link', record.bridge], { env, cwd: record.paths.assets, timeout: 30_000, maxBuffer: 262_144 });
  }
  const observed = await readPlugins();
  invariant(Array.isArray(observed.npm) && observed.npm.some(value => value && typeof value === 'object' && value.name === PACKAGE_NAME && value.enabled === true), 'integration_unverified', 'OMP did not report the Canopy extension as enabled.', 409);
}
async function registerService(record: InstallationRecord) {
  if (record.supervision === 'direct') return;
  const running = await execute('/usr/bin/systemctl', ['--user', 'is-system-running'], { timeout: 5000, maxBuffer: 4096 });
  invariant(running.stdout.trim() === 'running', 'service_manager_unavailable', 'A running systemd user manager is required for this installation.', 503);
  const marker = `# Canopy installation ${record.id}`;
  try {
    const prior = await readFile(record.paths.unit, 'utf8');
    invariant(prior.startsWith(marker + '\n'), 'service_conflict', 'An unrelated canopy.service already exists. It was not changed.', 409);
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  await mkdir(path.dirname(record.paths.unit), { recursive: true });
  const command = ['/usr/bin/flock', '--no-fork', '--nonblock', '--conflict-exit-code', '73', path.join(record.paths.state, 'service.lock'), record.node, path.join(record.release, 'starter/src/service-main.js')].map(quoteUnit).join(' ');
  await writeFile(record.paths.unit, `${marker}\n[Unit]\nDescription=Canopy project dashboard\n\n[Service]\nType=simple\nExecStart=${command}\nEnvironment=${quoteUnit('CANOPY_STATE_DIR=' + record.paths.state)}\nRestart=on-failure\nRestartPreventExitStatus=73\nRestartSec=2\nUMask=0077\n\n[Install]\nWantedBy=default.target\n`, { mode: 0o600 });
  await execute('/usr/bin/systemctl', ['--user', 'link', record.paths.unit], { timeout: 10_000, maxBuffer: 65_536 });
  await execute('/usr/bin/systemctl', ['--user', 'daemon-reload'], { timeout: 10_000, maxBuffer: 65_536 });
  await execute('/usr/bin/systemctl', ['--user', 'enable', '--now', path.basename(record.paths.unit)], { timeout: 15_000, maxBuffer: 65_536 });
}
export async function installLocked(supervision: 'systemd' | 'direct') {
  invariant(Number(process.versions.node.split('.')[0]) >= 24, 'unsupported_runtime', 'Canopy requires Node 24 or newer.', 501);
  invariant(process.platform === 'linux' && process.arch === 'x64', 'unsupported_platform', 'This Canopy build supports Linux x64 only.', 501);
  const paths = installationPaths();
  await privateDirectory(paths.state);
  await privateDirectory(paths.assets);
  let record: InstallationRecord | undefined;
  try { record = await readInstallation(paths); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  if (!record) {
    const marker = path.join(paths.assets, '.canopy-owned');
    try { invariant((await readFile(marker, 'utf8')).trim() === PACKAGE_NAME, 'installation_conflict', 'The application directory belongs to another installation.', 409); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      invariant((await readdir(paths.assets)).length === 0, 'installation_conflict', 'Refusing to overwrite an existing application directory.', 409);
      await writeFile(marker, PACKAGE_NAME + '\n', { flag: 'wx', mode: 0o600 });
    }
    const source = fileURLToPath(new URL('../../', import.meta.url));
    const manifest = objectInput(JSON.parse(await readFile(path.join(source, 'package.json'), 'utf8')));
    invariant(manifest.name === PACKAGE_NAME && typeof manifest.version === 'string' && /^[0-9A-Za-z.-]+$/.test(manifest.version), 'build_required', 'Run the installer from a compiled Canopy release.');
    const filesystem = objectInput(JSON.parse((await execute(path.join(source, 'starter/native/rooted'), ['inspect', paths.state], { timeout: 5000, maxBuffer: 16_384 })).stdout));
    invariant(filesystem.ok === true, 'filesystem_unavailable', 'The bundled rooted filesystem helper is not supported by this host.', 501);
    const omp = await ompExecutable();
    const environment = ompEnvironment();
    const version = (await execute(omp, ['--version'], { env: { PATH: process.env.PATH, ...environment }, timeout: 5000, maxBuffer: 4096 })).stdout.trim();
    invariant(version === 'omp/19.2.1', 'unsupported_omp', 'This milestone is qualified for OMP 19.2.1 only.', 501);
    const release = path.join(paths.assets, 'releases', manifest.version);
    await cp(source, release, { recursive: true, force: false, errorOnExist: false });
    const bridge = path.join(paths.assets, 'bridge');
    await mkdir(path.join(bridge, 'src'), { recursive: true, mode: 0o700 });
    for (const filename of ['extension.js', 'control-client.js', 'installation-paths.js', 'contracts.js']) await cp(path.join(release, 'starter/src', filename), path.join(bridge, 'src', filename));
    await writeFile(path.join(bridge, 'package.json'), JSON.stringify({ name: PACKAGE_NAME, version: manifest.version, type: 'module', private: true, omp: { extensions: ['./src/extension.js'] } }, null, 2) + '\n', { mode: 0o600 });
    await writeFile(path.join(bridge, 'binding.json'), JSON.stringify({ state: paths.state }) + '\n', { mode: 0o600 });
    record = { schemaVersion: 1, id: randomUUID(), version: manifest.version, revision: 1, port: 0, paths, node: process.execPath, omp, ompEnvironment: environment, release, bridge, supervision, installedAt: new Date().toISOString() };
    await writeInstallation(record);
  }
  await registerBridge(record);
  await registerService(record);
  await ensureService(record);
  return controlRequest(record.paths.socket, 'owner-link');
}
export async function install(supervision: 'systemd' | 'direct') {
  const paths = installationPaths();
  await privateDirectory(paths.state);
  const entry = fileURLToPath(new URL('./cli.js', import.meta.url));
  const result = await execute('/usr/bin/flock', ['--exclusive', '--wait', '30', path.join(paths.state, 'installation.lock'), process.execPath, entry, 'install-locked', supervision], { timeout: 60_000, maxBuffer: 262_144, env: process.env });
  return objectInput(JSON.parse(result.stdout));
}
