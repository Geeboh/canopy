#!/usr/bin/env node
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { install, installLocked, createLifecycleProvider, readLifecycleOperation, stageRelease, type InstallationNetworkOptions } from './installation.ts';
import { ensureService, controlRequest } from './control-client.ts';
import { readInstallation, type InstallationRecord } from './installation-paths.ts';
import { spawnLifecycleRunner } from './lifecycle-dispatch.ts';

const execute = promisify(execFile);

async function launch(result: Record<string, unknown>) {
  if (typeof result.url !== 'string') throw new Error('Canopy did not return an owner link.');
  if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
    try { await execute('xdg-open', [result.url], { timeout: 5000, maxBuffer: 4096 }); } catch { /* Headless hosts use the one-use link printed below. */ }
  }
  const links = Array.isArray(result.links) ? result.links.filter(value => value && typeof value === 'object') as Array<Record<string, unknown>> : [];
  const lan = links.find(link => link.scope === 'lan' && typeof link.url === 'string');
  if (lan) {
    console.log(`LAN owner link. Copy this one-use link to a device on the configured private network: ${lan.url}`);
    if (typeof result.certSha256 === 'string') console.log(`LAN certificate SHA-256: ${result.certSha256}`);
    if (typeof result.certPath === 'string') console.log(`LAN certificate path: ${result.certPath}`);
    if (result.certSource === 'managed') console.log('LAN HTTPS uses a self-signed certificate. Each browser must explicitly trust this certificate before opening the owner link.');
  } else console.log(`Open this one-use Canopy owner link: ${result.url}`);
}
function parseInstallArgs(args: string[]): { supervision: 'systemd' | 'direct'; network?: InstallationNetworkOptions } {
  let supervision: 'systemd' | 'direct' = 'systemd';
  let mode: 'loopback' | 'lan-fixed' | undefined;
  let bindAddress: string | undefined;
  let tlsCert: string | undefined;
  let tlsKey: string | undefined;
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === '--direct') { if (supervision === 'direct') throw new Error('Use --direct only once.'); supervision = 'direct'; continue; }
    if (argument === '--loopback') { if (mode) throw new Error('Choose either --lan or --loopback.'); mode = 'loopback'; continue; }
    if (argument === '--lan') { if (mode) throw new Error('Choose either --lan or --loopback.'); mode = 'lan-fixed'; continue; }
    const value = args[++index];
    if (!value || value.startsWith('--')) throw new Error(`${argument} requires a value.`);
    if (argument === '--bind-address') bindAddress = value;
    else if (argument === '--tls-cert') tlsCert = value;
    else if (argument === '--tls-key') tlsKey = value;
    else throw new Error('Use canopy install [--direct] [--loopback] or canopy install [--lan] [--bind-address PRIVATE_IPV4] [--tls-cert ABSOLUTE_CERT --tls-key ABSOLUTE_KEY].');
  }
  if (mode === 'loopback' && (bindAddress || tlsCert || tlsKey)) throw new Error('TLS and bind options cannot be used with --loopback.');
  if (tlsCert !== undefined !== (tlsKey !== undefined)) throw new Error('Provide --tls-cert and --tls-key together.');
  if (mode !== 'loopback' && (bindAddress || tlsCert || tlsKey)) mode = 'lan-fixed';
  if (mode === 'lan-fixed' && ((tlsCert !== undefined && !path.isAbsolute(tlsCert)) || (tlsKey !== undefined && !path.isAbsolute(tlsKey)))) throw new Error('LAN TLS paths must be absolute.');
  return { supervision, network: mode ? { mode, bindAddress, tlsCert, tlsKey } : undefined };
}

async function lifecycleContext() {
  const record = await readInstallation();
  const status = await ensureService(record);
  if (typeof status.instanceId !== 'string' || typeof status.pid !== 'number') throw new Error('Canopy service status is missing its identity.');
  const provider = createLifecycleProvider(record, async operationId => {
    if (operationId) {
      await spawnLifecycleRunner(record, operationId);
      await controlRequest(record.paths.socket, 'shutdown');
    } else await controlRequest(record.paths.socket, 'shutdown');
  }, {
    activeSessions: () => typeof status.activeSessions === 'number' ? status.activeSessions : 0,
    serviceIdentity: () => ({ instanceId: status.instanceId as string, pid: status.pid as number }),
  });
  return { record, provider };
}

async function waitForLifecycle(record: InstallationRecord, operationId: string) {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const operation = await readLifecycleOperation(record.paths);
    if (operation?.operationId === operationId && ['committed', 'rolled-back', 'rollback-failed'].includes(operation.phase)) return operation;
    await delay(100);
  }
  throw new Error('Canopy lifecycle health verification timed out. Inspect the retained lifecycle operation record.');
}

async function update(sourcePath: string) {
  const { record, provider } = await lifecycleContext();
  await stageRelease(sourcePath);
  const plan = await provider.plan('update', record.revision);
  const staged = await provider.stage(plan.planId, record.revision);
  const receipt = await provider.apply(staged.planId, staged.expectedRevision);
  if (receipt.status === 'pending-health') {
    const operation = await readLifecycleOperation(record.paths);
    if (!operation?.operationId) throw new Error('Canopy update did not persist its lifecycle operation.');
    const completed = await waitForLifecycle(record, operation.operationId);
    console.log(JSON.stringify(completed.receipt ?? completed, null, 2));
  } else console.log(JSON.stringify(receipt, null, 2));
}

async function uninstall() {
  const { record, provider } = await lifecycleContext();
  const plan = await provider.plan('uninstall', record.revision);
  const staged = await provider.stage(plan.planId, record.revision);
  console.log(JSON.stringify(await provider.apply(staged.planId, staged.expectedRevision), null, 2));
}

try {
  const [action = 'open', ...args] = process.argv.slice(2);
  switch (action) {
  case 'install-locked': {
    if (args.length < 1 || args.length > 2 || (args[0] !== 'systemd' && args[0] !== 'direct')) throw new Error('Invalid installation supervision.');
    const network = args[1] ? JSON.parse(args[1]) as InstallationNetworkOptions : undefined;
    console.log(JSON.stringify(await installLocked(args[0], network)));
    break;
  }
  case 'install': {
    const parsed = parseInstallArgs(args);
    await launch(await install(parsed.supervision, parsed.network));
    break;
  }
    case 'open': {
      if (args.length) throw new Error('Use canopy open without project-local configuration.');
      const record = await readInstallation();
      await ensureService(record);
      await launch(await controlRequest(record.paths.socket, 'owner-link'));
      break;
    }
    case 'stage-release':
      if (args.length !== 1 || !path.isAbsolute(args[0])) throw new Error('Use canopy stage-release /absolute/path/to/compiled-release.');
      console.log(JSON.stringify(await stageRelease(args[0])));
      break;
    case 'update':
      if (args.length !== 2 || args[0] !== '--release' || !path.isAbsolute(args[1])) throw new Error('Use canopy update --release /absolute/path/to/compiled-release.');
      await update(args[1]);
      break;
    case 'uninstall':
      if (args.length) throw new Error('Use canopy uninstall without arguments. Application data and project history are retained.');
      await uninstall();
      break;
    case 'status':
      if (args.length) throw new Error('Use canopy status without arguments.');
      console.log(JSON.stringify(await ensureService(), null, 2));
      break;
    default: throw new Error('Use canopy install, open, status, update, or uninstall.');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
