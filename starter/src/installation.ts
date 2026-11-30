import { constants } from 'node:fs';
import { access, cp, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { generateKeyPairSync, randomUUID, sign, verify, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { invariant, objectInput } from './contracts.ts';
import { ensureService, controlRequest } from './control-client.ts';
import { installationPaths, readInstallation, PACKAGE_NAME, type InstallationRecord } from './installation-paths.ts';
import { generateManagedTlsIdentity, loopbackNetwork, networkEqual, selectPrivateIPv4, validateLanBindAddress, validateTlsIdentity, type DashboardNetwork, type TlsIdentity } from './network.ts';
import type { LifecycleAction } from './lifecycle.ts';
const execute = promisify(execFile);
export interface InstallationNetworkOptions {
  mode: 'loopback' | 'lan-fixed';
  bindAddress?: string;
  tlsCert?: string;
  tlsKey?: string;
}
interface RequestedNetwork {
  network?: DashboardNetwork;
  generatedIdentity?: TlsIdentity;
}
async function requestedNetwork(existing: DashboardNetwork | undefined, options: InstallationNetworkOptions | undefined, stateDirectory: string): Promise<RequestedNetwork> {
  if (options?.mode === 'loopback') return { network: loopbackNetwork(existing?.port ?? 0) };
  const automaticLan = options?.mode === 'lan-fixed' || (!existing && !options) || (existing?.mode === 'lan-fixed' && !options);
  if (!automaticLan) return {};
  const bindAddress = selectPrivateIPv4(options?.bindAddress);
  await validateLanBindAddress(bindAddress);
  const hasCert = options?.tlsCert !== undefined;
  const hasKey = options?.tlsKey !== undefined;
  invariant(hasCert === hasKey, 'lan_configuration_invalid', 'Provide --tls-cert and --tls-key together.');
  if (hasCert && hasKey) {
    const tls = await validateTlsIdentity(options!.tlsCert!, options!.tlsKey!, bindAddress);
    return { network: { mode: 'lan-fixed', bindAddress, port: existing?.port ?? 0, tls } };
  }
  if (existing === undefined) {
    const tls = await generateManagedTlsIdentity(stateDirectory, bindAddress);
    return { network: { mode: 'lan-fixed', bindAddress, port: 0, tls }, generatedIdentity: tls };
  }
  if (existing.mode === 'lan-fixed' && existing.bindAddress === bindAddress) {
    try {
      const tls = await validateTlsIdentity(existing.tls.certPath, existing.tls.keyPath, bindAddress, existing.tls.certSha256, existing.tls.source);
      return { network: { ...existing, tls } };
    } catch {
      // Rotate any invalid identity into a newly validated managed identity.
    }
  }
  const tls = await generateManagedTlsIdentity(stateDirectory, bindAddress);
  return { network: { mode: 'lan-fixed', bindAddress, port: existing.port, tls }, generatedIdentity: tls };
}
async function removeManagedIdentity(identity: TlsIdentity | undefined, retained?: DashboardNetwork) {
  if (!identity || identity.source !== 'managed') return;
  if (retained?.mode === 'lan-fixed' && retained.tls.certPath === identity.certPath && retained.tls.keyPath === identity.keyPath) return;
  await Promise.allSettled([rm(identity.certPath, { force: true }), rm(identity.keyPath, { force: true })]);
}
async function stopForNetworkChange(record: InstallationRecord) {
  try { await controlRequest(record.paths.socket, 'shutdown'); } catch { /* The service may already be stopped. */ }
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try { await controlRequest(record.paths.socket, 'status'); }
    catch { return; }
    await delay(50);
  }
  throw new Error('The existing Canopy service did not stop before its network configuration changed.');
}
const SUPPORTED_OMP_VERSIONS: Record<string, true> = { 'omp/19.2.1': true, 'omp/19.3.0': true };
export async function privateDirectory(directory: string) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const info = await lstat(directory);
  invariant(info.isDirectory() && !info.isSymbolicLink() && info.uid === process.getuid?.() && (info.mode & 0o077) === 0, 'unsafe_installation_directory', 'Canopy requires an owner-only application directory.', 409);
}
async function atomicWriteJson(filename: string, value: unknown) {
  const temporary = filename + '.' + randomUUID();
  const file = await open(temporary, 'wx', 0o600);
  try { await file.writeFile(JSON.stringify(value, null, 2) + '\n'); await file.sync(); } finally { await file.close(); }
  await rename(temporary, filename);
  const directory = await open(path.dirname(filename), 'r');
  try { await directory.sync(); } finally { await directory.close(); }
}
export async function writeInstallation(record: InstallationRecord) {
  await atomicWriteJson(path.join(record.paths.state, 'installation.json'), record);
}
async function ompExecutable() {
  for (const directory of (process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute)) {
    const candidate = path.join(directory, 'omp');
    try { await access(candidate, constants.X_OK); return await realpath(candidate); } catch { /* Continue through the trusted executable search path. */ }
  }
  throw new Error('OMP is not installed on the executable search path.');
}
interface CompiledPackage {
  source: string;
  version: string;
}
async function currentCompiledPackage(): Promise<CompiledPackage> {
  const source = fileURLToPath(new URL('../../', import.meta.url));
  const manifest = objectInput(JSON.parse(await readFile(path.join(source, 'package.json'), 'utf8')));
  invariant(manifest.name === PACKAGE_NAME && typeof manifest.version === 'string' && /^[0-9A-Za-z.-]+$/u.test(manifest.version), 'build_required', 'Run the installer from a compiled Canopy release.');
  return { source, version: manifest.version };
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
export type Supervision = 'systemd' | 'direct';
export function selectSupervision(requested: Supervision, systemdAvailable: boolean, existing?: Supervision): Supervision {
  if (requested === 'direct' || existing === 'direct') return 'direct';
  return systemdAvailable ? 'systemd' : 'direct';
}
async function userSystemdAvailable(): Promise<boolean> {
  try {
    const result = await execute('/usr/bin/systemctl', ['--user', 'is-system-running'], { timeout: 5000, maxBuffer: 4096 });
    return result.stdout.trim() === 'running';
  } catch {
    return false;
  }
}
async function resolveSupervision(requested: Supervision, existing?: Supervision): Promise<Supervision> {
  return selectSupervision(requested, await userSystemdAvailable(), existing);
}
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
export async function writeServiceUnit(record: InstallationRecord) {
  invariant(record.supervision === 'systemd', 'service_manager_unavailable', 'A systemd service unit is required for this installation.', 503);
  const marker = `# Canopy installation ${record.id}`;
  try {
    const prior = await readFile(record.paths.unit, 'utf8');
    invariant(prior.startsWith(marker + '\n'), 'service_conflict', 'An unrelated canopy.service already exists. It was not changed.', 409);
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  await mkdir(path.dirname(record.paths.unit), { recursive: true });
  const command = ['/usr/bin/flock', '--no-fork', '--nonblock', '--conflict-exit-code', '73', path.join(record.paths.state, 'service.lock'), record.node, path.join(record.release, 'starter/src/service-main.js')].map(quoteUnit).join(' ');
  await writeFile(record.paths.unit, `${marker}\n[Unit]\nDescription=Canopy project dashboard\n\n[Service]\nType=simple\nKillMode=process\nExecStart=${command}\nEnvironment=${quoteUnit('CANOPY_STATE_DIR=' + record.paths.state)}\nRestart=on-failure\nRestartPreventExitStatus=73\nRestartSec=2\nUMask=0077\n\n[Install]\nWantedBy=default.target\n`, { mode: 0o600 });
  await execute('/usr/bin/systemctl', ['--user', 'daemon-reload'], { timeout: 10_000, maxBuffer: 65_536 });
}
const BRIDGE_FILES = ['extension.js', 'control-client.js', 'installation-paths.js', 'network.js', 'contracts.js', 'adapters/omp.js'];
export async function copyReleaseBridge(release: string, bridge: string) {
  for (const filename of BRIDGE_FILES) {
    const destination = path.join(bridge, 'src', filename);
    await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
    await cp(path.join(release, 'starter/src', filename), destination);
  }
}
async function registerService(record: InstallationRecord) {
  if (record.supervision === 'direct') return;
  if (!await userSystemdAvailable()) {
    record.supervision = 'direct';
    await writeInstallation(record);
    return;
  }
  await writeServiceUnit(record);
  await execute('/usr/bin/systemctl', ['--user', 'link', record.paths.unit], { timeout: 10_000, maxBuffer: 65_536 });
  await execute('/usr/bin/systemctl', ['--user', 'enable', '--now', path.basename(record.paths.unit)], { timeout: 15_000, maxBuffer: 65_536 });
}
const ROLLBACK_DIAGNOSTIC_LIMIT = 512;
function rollbackErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, ROLLBACK_DIAGNOSTIC_LIMIT);
}
function withRollbackDiagnostic(error: unknown, rollbackError: unknown) {
  const primary = error instanceof Error ? error : new Error(String(error));
  primary.message = `${primary.message} Rollback failed: ${rollbackErrorMessage(rollbackError)}`;
  return primary;
}
async function rollbackInstallation(record: InstallationRecord, previousNetwork: DashboardNetwork | undefined, previousSupervision: Supervision | undefined, generatedIdentity: TlsIdentity | undefined, incrementRevision: boolean, releaseActivation?: RetainedReleaseActivation) {
  if (releaseActivation) {
    record.release = releaseActivation.previousRelease;
    record.version = releaseActivation.previousVersion;
    await cp(releaseActivation.bridgeBackup, record.bridge, { recursive: true, force: true });
    await rm(releaseActivation.candidateRelease, { recursive: true, force: true });
  }
  if (previousNetwork) record.network = previousNetwork;
  if (previousSupervision) record.supervision = previousSupervision;
  record.supervision = await resolveSupervision(record.supervision);
  if (incrementRevision) record.revision++;
  await writeInstallation(record);
  await removeManagedIdentity(generatedIdentity, previousNetwork);
  await registerService(record);
  await ensureService(record);
}

export async function installLocked(supervision: 'systemd' | 'direct', networkOptions?: InstallationNetworkOptions) {
  invariant(Number(process.versions.node.split('.')[0]) >= 24, 'unsupported_runtime', 'Canopy requires Node 24 or newer.', 501);
  invariant(process.platform === 'linux' && process.arch === 'x64', 'unsupported_platform', 'This Canopy build supports Linux x64 only.', 501);
  const paths = installationPaths();
  await privateDirectory(paths.state);
  await privateDirectory(paths.assets);
  let record: InstallationRecord | undefined;
  try { record = await readInstallation(paths); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  let compiled: CompiledPackage | undefined;
  if (record) compiled = await currentCompiledPackage();
  const networkRequest = await requestedNetwork(record?.network, networkOptions, paths.state);
  const selectedSupervision = await resolveSupervision(supervision, record?.supervision);
  const requested = networkRequest.network;
  const generatedIdentity = networkRequest.generatedIdentity;
  if (!record) {
    const marker = path.join(paths.assets, '.canopy-owned');
    try { invariant((await readFile(marker, 'utf8')).trim() === PACKAGE_NAME, 'installation_conflict', 'The application directory belongs to another installation.', 409); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      invariant((await readdir(paths.assets)).length === 0, 'installation_conflict', 'Refusing to overwrite an existing application directory.', 409);
      await writeFile(marker, PACKAGE_NAME + '\n', { flag: 'wx', mode: 0o600 });
    }
    compiled = await currentCompiledPackage();
    const filesystem = objectInput(JSON.parse((await execute(path.join(compiled.source, 'starter/native/rooted'), ['inspect', paths.state], { timeout: 5000, maxBuffer: 16_384 })).stdout));
    invariant(filesystem.ok === true, 'filesystem_unavailable', 'The bundled rooted filesystem helper is not supported by this host.', 501);
    const omp = await ompExecutable();
    const environment = ompEnvironment();
    const version = (await execute(omp, ['--version'], { env: { PATH: process.env.PATH, ...environment }, timeout: 5000, maxBuffer: 4096 })).stdout.trim();
    invariant(SUPPORTED_OMP_VERSIONS[version] === true, 'unsupported_omp', 'This milestone is qualified for OMP 19.2.1 and 19.3.0 only.', 501);
    const release = path.join(paths.assets, 'releases', compiled.version);
    await cp(compiled.source, release, { recursive: true, force: false, errorOnExist: false });
    const bridge = path.join(paths.assets, 'bridge');
    await mkdir(path.join(bridge, 'src'), { recursive: true, mode: 0o700 });
    for (const filename of BRIDGE_FILES) {
      const destination = path.join(bridge, 'src', filename);
      await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
      await cp(path.join(release, 'starter/src', filename), destination);
    }
    await writeFile(path.join(bridge, 'package.json'), JSON.stringify({ name: PACKAGE_NAME, version: compiled.version, type: 'module', private: true, omp: { extensions: ['./src/extension.js'] } }, null, 2) + '\n', { mode: 0o600 });
    await writeFile(path.join(bridge, 'binding.json'), JSON.stringify({ state: paths.state }) + '\n', { mode: 0o600 });
    record = { schemaVersion: 2, id: randomUUID(), version: compiled.version, revision: 1, network: requested ?? loopbackNetwork(0), paths, node: process.execPath, omp, ompEnvironment: environment, release, bridge, supervision: selectedSupervision, installedAt: new Date().toISOString() };
    await writeInstallation(record);
  }
  let stagedRelease: ReleaseCandidate | undefined;
  if (compiled && compiled.version !== record.version) stagedRelease = await prepareRetainedRelease(record, compiled.source, compiled.version);
  let previousNetwork: DashboardNetwork | undefined;
  let previousSupervision: Supervision | undefined;
  let releaseActivation: RetainedReleaseActivation | undefined;
  const networkChanged = requested !== undefined && !networkEqual(record.network, requested);
  const supervisionChanged = record.supervision !== selectedSupervision;
  const releaseChanged = stagedRelease !== undefined;
  if (networkChanged || supervisionChanged || releaseChanged) {
    previousNetwork = networkChanged ? record.network : undefined;
    previousSupervision = supervisionChanged ? record.supervision : undefined;
    await stopForNetworkChange(record);
    try {
      if (stagedRelease) releaseActivation = await activateRetainedRelease(record, stagedRelease);
      if (requested) record.network = requested;
      record.supervision = selectedSupervision;
      record.revision++;
      await writeInstallation(record);
    } catch (error) {
      try {
        await rollbackInstallation(record, previousNetwork, previousSupervision, generatedIdentity, false, releaseActivation);
      } catch (rollbackError) {
        throw withRollbackDiagnostic(error, rollbackError);
      }
      throw error;
    }
  }
  try {
    await registerBridge(record);
    await registerService(record);
    await ensureService(record);
  } catch (error) {
    if (previousNetwork || previousSupervision || releaseActivation) {
      try {
        await rollbackInstallation(record, previousNetwork, previousSupervision, generatedIdentity, true, releaseActivation);
      } catch (rollbackError) {
        throw withRollbackDiagnostic(error, rollbackError);
      }
    }
    throw error;
  }
  if (releaseActivation) await rm(releaseActivation.bridgeBackup, { recursive: true, force: true }).catch(() => {});
  if (previousNetwork?.mode === 'lan-fixed') await removeManagedIdentity(previousNetwork.tls, requested);
  return controlRequest(record.paths.socket, 'owner-link');
}

export async function install(supervision: 'systemd' | 'direct', networkOptions?: InstallationNetworkOptions) {
  const paths = installationPaths();
  await privateDirectory(paths.state);
  const entry = fileURLToPath(new URL('./cli.js', import.meta.url));
  const args = ['--exclusive', '--wait', '30', path.join(paths.state, 'installation.lock'), process.execPath, entry, 'install-locked', supervision];
  if (networkOptions) args.push(JSON.stringify(networkOptions));
  const result = await execute('/usr/bin/flock', args, { timeout: 60_000, maxBuffer: 262_144, env: process.env });
  return objectInput(JSON.parse(result.stdout));
}
const ATTESTATION_FILES = ['starter/src/service-main.js', 'starter/src/lifecycle-runner.js', 'starter/src/network.js', 'starter/src/installation.js', 'starter/src/extension.js', 'starter/src/control-client.js', 'starter/src/installation-paths.js', 'starter/src/contracts.js', 'starter/src/adapters/omp.js'];
async function releaseKeys(record: InstallationRecord) {
  const privatePath = path.join(record.paths.state, 'release-signing-key.pem');
  const publicPath = path.join(record.paths.state, 'release-signing-public.pem');
  try { return { privateKey: await readFile(privatePath, 'utf8'), publicKey: await readFile(publicPath, 'utf8') }; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const keys = generateKeyPairSync('ed25519');
  const privateKey = keys.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
  const publicKey = keys.publicKey.export({ format: 'pem', type: 'spki' }).toString();
  await writeFile(privatePath, privateKey, { mode: 0o600, flag: 'wx' });
  await writeFile(publicPath, publicKey, { mode: 0o600, flag: 'wx' });
  return { privateKey, publicKey };
}
async function releasePayload(release: string) {
  const packageBytes = await readFile(path.join(release, 'package.json'));
  invariant(packageBytes.byteLength <= 1_048_576, 'invalid_release', 'Release package metadata is too large.', 409);
  const packageJson = objectInput(JSON.parse(packageBytes.toString('utf8')));
  const files: Record<string, string> = {};
  for (const relative of ATTESTATION_FILES) {
    const bytes = await readFile(path.join(release, relative));
    files[relative] = createHash('sha256').update(bytes).digest('hex');
  }
  return JSON.stringify({ package: packageJson, files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) });
}
async function attestRelease(record: InstallationRecord, release: string) {
  const { privateKey, publicKey } = await releaseKeys(record);
  const payload = await releasePayload(release);
  const signature = sign(null, Buffer.from(payload), privateKey).toString('base64');
  const keyId = createHash('sha256').update(publicKey).digest('hex').slice(0, 16);
  await writeFile(path.join(release, '.canopy-attestation.json'), JSON.stringify({ algorithm: 'ed25519', keyId, signature }) + '\n', { mode: 0o600, flag: 'wx' });
}
async function verifyReleaseRuntime(record: InstallationRecord, release: string) {
  for (const relative of ATTESTATION_FILES) {
    await execute(record.node, ['--check', path.join(release, relative)], { cwd: release, timeout: 5_000, maxBuffer: 16_384 });
  }
}
async function verifyRelease(record: InstallationRecord, release: string) {
  const { publicKey } = await releaseKeys(record);
  const raw = objectInput(JSON.parse(await readFile(path.join(release, '.canopy-attestation.json'), 'utf8')));
  invariant(raw.algorithm === 'ed25519' && typeof raw.signature === 'string', 'invalid_release_signature', 'The release attestation is invalid.', 409);
  const keyId = createHash('sha256').update(publicKey).digest('hex').slice(0, 16);
  invariant(raw.keyId === keyId && verify(null, Buffer.from(await releasePayload(release)), publicKey, Buffer.from(raw.signature, 'base64')), 'invalid_release_signature', 'The release attestation does not match this installation.', 409);
  await verifyReleaseRuntime(record, release);
}
export async function stageRelease(sourcePath: string, paths = installationPaths()) {
  invariant(path.isAbsolute(sourcePath), 'invalid_release_path', 'Release staging requires an absolute path.');
  const source = await realpath(sourcePath);
  const manifest = objectInput(JSON.parse(await readFile(path.join(source, 'package.json'), 'utf8')));
  invariant(manifest.name === PACKAGE_NAME && typeof manifest.version === 'string' && /^[0-9A-Za-z.-]+$/u.test(manifest.version), 'invalid_release', 'The release package identity is invalid.', 409);
  await access(path.join(source, 'starter/src/service-main.js'));
  const record = await readInstallation(paths);
  const destination = path.join(record.paths.assets, 'releases', manifest.version);
  invariant(path.resolve(source) !== path.resolve(destination), 'invalid_release_path', 'The active release cannot stage itself.', 409);
  await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  await cp(source, destination, { recursive: true, force: false, errorOnExist: true });
  await attestRelease(record, destination);
  return { version: manifest.version, path: destination, staged: true };
}
export interface ReleaseCandidate { version: string; path: string; attestation: 'verified' }
interface RetainedReleaseActivation { previousRelease: string; previousVersion: string; previousRevision: number; bridgeBackup: string; candidateRelease: string }
export async function prepareRetainedRelease(record: InstallationRecord, sourcePath: string, expectedVersion: string): Promise<ReleaseCandidate> {
  let staged: { version: string; path: string; staged: boolean } | undefined;
  try {
    staged = await stageRelease(sourcePath, record.paths);
    invariant(staged.version === expectedVersion, 'invalid_release', 'The compiled Canopy release version changed while staging.', 409);
    await verifyRelease(record, staged.path);
  } catch (error) {
    if (staged) await rm(staged.path, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  invariant(staged !== undefined, 'invalid_release', 'The compiled Canopy release was not staged.', 409);
  return { version: staged.version, path: staged.path, attestation: 'verified' };
}
export async function activateRetainedRelease(record: InstallationRecord, candidate: ReleaseCandidate): Promise<RetainedReleaseActivation> {
  invariant(candidate.attestation === 'verified', 'invalid_release', 'The retained Canopy release was not verified.', 409);
  invariant(candidate.version !== record.version, 'invalid_release', 'The retained Canopy release is already active.', 409);
  const activation: RetainedReleaseActivation = {
    previousRelease: record.release,
    previousVersion: record.version,
    previousRevision: record.revision,
    bridgeBackup: path.join(record.paths.state, `.bridge-rollback-${randomUUID()}`),
    candidateRelease: candidate.path,
  };
  await cp(record.bridge, activation.bridgeBackup, { recursive: true, force: false, errorOnExist: true });
  try {
    record.release = candidate.path;
    record.version = candidate.version;
    record.revision++;
    await copyReleaseBridge(record.release, record.bridge);
    await writeInstallation(record);
  } catch (error) {
    try {
      record.release = activation.previousRelease;
      record.version = activation.previousVersion;
      record.revision = activation.previousRevision + 1;
      await cp(activation.bridgeBackup, record.bridge, { recursive: true, force: true });
      await writeInstallation(record);
      await rm(activation.candidateRelease, { recursive: true, force: true });
    } catch (rollbackError) {
      throw withRollbackDiagnostic(error, rollbackError);
    }
    throw error;
  }
  return activation;
}
export interface LifecycleReceipt { receiptId: string; action: LifecycleAction; status: 'applied' | 'pending-health' | 'rolled-back' | 'failed' | 'deferred'; simulated: false; revision: number; backup: string | null; retainedData: boolean; restartRequired: boolean; activeSessions?: number; purgedAssets?: boolean; occurredAt: string; error?: string }
export interface LifecycleOperation {
  schemaVersion: 1;
  operationId: string;
  installationId: string;
  action: 'update';
  phase: 'prepared' | 'activated' | 'checking' | 'committed' | 'rollback-started' | 'rolled-back' | 'rollback-failed';
  previous: { release: string; version: string; revision: number; instanceId: string | null; pid: number | null };
  target: { release: string; version: string; revision: number };
  backup: string;
  createdAt: string;
  receipt?: LifecycleReceipt;
  error?: string;
}
interface LivePlan { planId: string; action: LifecycleAction; expectedRevision: number; status: 'planned' | 'staged'; candidate?: ReleaseCandidate; expiresAt: number }
interface LifecycleProviderOptions { activeSessions?: () => number; serviceIdentity?: () => { instanceId: string; pid: number } }
export async function readLifecycleOperation(paths = installationPaths()): Promise<LifecycleOperation | null> {
  try {
    const raw = objectInput(JSON.parse(await readFile(path.join(paths.state, 'lifecycle-operation.json'), 'utf8')));
    invariant(raw.schemaVersion === 1 && typeof raw.operationId === 'string' && typeof raw.installationId === 'string' && raw.action === 'update' && typeof raw.phase === 'string', 'invalid_lifecycle_operation', 'The lifecycle operation record is invalid.', 409);
    return raw as unknown as LifecycleOperation;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
export async function writeLifecycleOperation(record: InstallationRecord, operation: LifecycleOperation) {
  await atomicWriteJson(path.join(record.paths.state, 'lifecycle-operation.json'), operation);
}
async function candidates(record: InstallationRecord): Promise<ReleaseCandidate[]> {
  const root = path.join(record.paths.assets, 'releases');
  let names: string[];
  try { names = await readdir(root); } catch { return []; }
  const result: ReleaseCandidate[] = [];
  for (const version of names.filter(value => /^[0-9A-Za-z.-]+$/u.test(value)).slice(0, 32)) {
    const release = path.join(root, version);
    try {
      const manifest = objectInput(JSON.parse(await readFile(path.join(release, 'package.json'), 'utf8')));
      invariant(manifest.name === PACKAGE_NAME && manifest.version === version, 'invalid_release', 'The candidate release identity does not match its package manifest.', 409);
      await access(path.join(release, 'starter/src/service-main.js'));
      await verifyRelease(record, release);
      result.push({ version, path: release, attestation: 'verified' });
    } catch {
      // Invalid candidates never become lifecycle options.
    }
  }
  return result.sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));
}
export function createLifecycleProvider(record: InstallationRecord, restart: (operationId: string | null) => Promise<void> | void = () => {}, options: LifecycleProviderOptions = {}) {
  const plans = new Map<string, LivePlan>();
  const status = async () => {
    const available = (await candidates(record)).filter(candidate => candidate.version !== record.version).at(-1) ?? null;
    const activation = await readLifecycleOperation(record.paths);
    return {
      mode: 'live',
      simulated: false,
      installedVersion: record.version,
      availableVersion: available?.version ?? null,
      updateAvailable: available !== null,
      installAvailable: false,
      revision: record.revision,
      source: 'trusted-local-release',
      checkedAt: new Date().toISOString(),
      activation: activation ? { phase: activation.phase, receipt: activation.receipt ?? null, error: activation.error ?? null } : null,
      realProvider: { status: 'available', reason: 'Release candidates are accepted only from the owner-controlled Canopy data directory.' },
    };
  };
  const validate = (plan: LivePlan, expectedRevision: number) => {
    invariant(plan.expiresAt > Date.now(), 'expired_plan', 'The lifecycle plan expired.', 409);
    invariant(plan.expectedRevision === expectedRevision && record.revision === expectedRevision, 'revision_conflict', 'Lifecycle state changed. Create a fresh plan.', 409);
  };
  return {
    async status() { return status(); },
    async plan(action: LifecycleAction, expectedRevision: number) {
      invariant(action === 'update' || action === 'uninstall' || action === 'purge', 'unsupported_action', 'Live installations support update, uninstall or explicit asset purge only.', 501);
      invariant(expectedRevision === record.revision, 'revision_conflict', 'Lifecycle state changed. Refresh the page.', 409);
      const candidate = action === 'update' ? (await candidates(record)).filter(value => value.version !== record.version).at(-1) : undefined;
      invariant(action !== 'update' || candidate, 'release_unavailable', 'No verified local release candidate is available.', 409);
      const plan: LivePlan = { planId: randomUUID(), action, expectedRevision, status: 'planned', candidate, expiresAt: Date.now() + 600_000 };
      const activeSessions = options.activeSessions?.() ?? 0;
      plans.set(plan.planId, plan);
      const changes = action === 'update' ? [`Activate ${candidate!.version}`, 'Restart the Canopy service and verify its new identity before committing.']
        : action === 'uninstall' ? ['Disable the Canopy OMP bridge.', 'Stop the global Canopy service.', 'Retain application data and project history.']
          : ['Remove Canopy application assets only.', 'Retain state, project history and backups.', 'The service stops after the purge is scheduled.'];
      return { ...plan, simulated: false, scope: 'global-user-installation', activeSessions, deferAvailable: action === 'update', changes, userDataPolicy: action === 'purge' ? 'retain-state-purge-assets' : 'preserve' };
    },
    async stage(planId: string, expectedRevision: number) {
      const plan = plans.get(planId);
      invariant(plan && plan.status === 'planned', 'invalid_plan', 'A planned lifecycle receipt is required.', 409);
      validate(plan, expectedRevision);
      if (plan.action === 'update') {
        const available = (await candidates(record)).find(candidate => candidate.version === plan.candidate?.version);
        invariant(available, 'release_unavailable', 'The staged release changed or disappeared. Create a fresh plan.', 409);
        plan.candidate = available;
      }
      plan.status = 'staged';
      record.revision++;
      plan.expectedRevision = record.revision;
      await writeInstallation(record);
      return { ...plan, simulated: false, verification: 'manifest, package identity, attestation and runtime syntax verified' };
    },
    async apply(planId: string, expectedRevision: number) {
      const plan = plans.get(planId);
      invariant(plan && plan.status === 'staged', 'invalid_plan', 'Stage this lifecycle plan before applying it.', 409);
      validate(plan, expectedRevision);
      const activeSessions = options.activeSessions?.() ?? 0;
      if (plan.action === 'update' && activeSessions > 0) {
        return { receiptId: randomUUID(), action: plan.action, status: 'deferred', simulated: false, revision: record.revision, backup: null, retainedData: true, restartRequired: false, activeSessions, occurredAt: new Date().toISOString(), error: 'Active OMP sessions remain. Apply again after those sessions disconnect.' } satisfies LifecycleReceipt;
      }
      const backup = path.join(record.paths.state, 'backups', `${new Date().toISOString().replaceAll(':', '')}-${record.revision}`);
      await mkdir(backup, { recursive: true, mode: 0o700 });
      await cp(path.join(record.paths.state, 'installation.json'), path.join(backup, 'installation.json'));
      try { await cp(path.join(record.paths.state, 'canopy.sqlite'), path.join(backup, 'canopy.sqlite')); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      const before = { release: record.release, version: record.version, revision: record.revision };
      const operation: LifecycleOperation | null = plan.action === 'update'
        ? { schemaVersion: 1, operationId: randomUUID(), installationId: record.id, action: 'update', phase: 'prepared', previous: { ...before, instanceId: options.serviceIdentity?.().instanceId ?? null, pid: options.serviceIdentity?.().pid ?? null }, target: { release: plan.candidate!.path, version: plan.candidate!.version, revision: record.revision + 1 }, backup, createdAt: new Date().toISOString() }
        : null;
      if (operation) {
        await cp(record.bridge, path.join(backup, 'bridge'), { recursive: true });
        if (record.supervision === 'systemd') {
          try { await cp(record.paths.unit, path.join(backup, 'service.unit')); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
        }
        await writeLifecycleOperation(record, operation);
      }
      try {
        if (plan.action === 'update') {
          invariant(plan.candidate, 'release_unavailable', 'No staged release candidate exists.', 409);
          record.release = plan.candidate.path;
          record.version = plan.candidate.version;
          await copyReleaseBridge(record.release, record.bridge);
          if (record.supervision === 'systemd') await writeServiceUnit(record);
        } else if (plan.action === 'uninstall') {
          await execute(record.omp, ['plugin', 'disable', PACKAGE_NAME], { env: { PATH: process.env.PATH, ...record.ompEnvironment }, cwd: record.paths.assets, timeout: 15_000, maxBuffer: 65_536 });
        } else {
          invariant(path.isAbsolute(record.paths.assets) && path.basename(record.paths.assets) === 'canopy', 'purge_scope_invalid', 'The application asset boundary is invalid.', 409);
          await rm(record.paths.assets, { recursive: true, force: true });
        }
        record.revision++;
        await writeInstallation(record);
        if (operation) {
          operation.phase = 'activated';
          operation.target.revision = record.revision;
          const pending: LifecycleReceipt = { receiptId: randomUUID(), action: 'update', status: 'pending-health', simulated: false, revision: record.revision, backup, retainedData: true, restartRequired: true, occurredAt: new Date().toISOString() };
          operation.receipt = pending;
          await writeLifecycleOperation(record, operation);
          await restart(operation.operationId);
          plan.status = 'staged';
          return pending;
        }
      } catch (error) {
        if (operation) {
          operation.phase = 'rollback-started';
          operation.error = error instanceof Error ? error.message.slice(0, 512) : String(error).slice(0, 512);
          await writeLifecycleOperation(record, operation);
        }
        record.release = before.release;
        record.version = before.version;
        record.revision = before.revision + 1;
        try {
          if (operation) {
            await cp(path.join(backup, 'bridge'), record.bridge, { recursive: true, force: true });
            if (record.supervision === 'systemd') await writeServiceUnit(record);
          } else {
            await copyReleaseBridge(before.release, record.bridge);
          }
          await writeInstallation(record);
          if (operation) {
            operation.phase = 'rolled-back';
            operation.receipt = { receiptId: randomUUID(), action: 'update', status: 'rolled-back', simulated: false, revision: record.revision, backup, retainedData: true, restartRequired: false, occurredAt: new Date().toISOString(), error: operation.error };
            await writeLifecycleOperation(record, operation);
          }
        } catch (restoreError) {
          if (operation) {
            operation.phase = 'rollback-failed';
            operation.error = restoreError instanceof Error ? restoreError.message.slice(0, 512) : String(restoreError).slice(0, 512);
            await writeLifecycleOperation(record, operation);
          }
        }
        plan.status = 'staged';
        return operation?.receipt ?? { receiptId: randomUUID(), action: plan.action, status: 'rolled-back', simulated: false, revision: record.revision, backup, retainedData: true, restartRequired: false, occurredAt: new Date().toISOString(), error: error instanceof Error ? error.message.slice(0, 512) : String(error).slice(0, 512) } satisfies LifecycleReceipt;
      }
      plan.status = 'staged';
      const receipt: LifecycleReceipt = { receiptId: randomUUID(), action: plan.action, status: 'applied', simulated: false, revision: record.revision, backup, retainedData: true, restartRequired: true, purgedAssets: plan.action === 'purge', occurredAt: new Date().toISOString() };
      if (plan.action === 'uninstall' || plan.action === 'purge') {
        if (record.supervision === 'systemd') void execute('/usr/bin/systemctl', ['--user', 'disable', path.basename(record.paths.unit)], { timeout: 10_000, maxBuffer: 65_536 }).finally(() => setImmediate(() => { void restart(null); }));
        else setImmediate(() => { void restart(null); });
      }
      return receipt;
    },
  };
}
