import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { controlRequest, ensureService } from '../dist/starter/src/control-client.js';

const execute = promisify(execFile);
const cli = fileURLToPath(new URL('../dist/starter/src/cli.js', import.meta.url));
const packageDirectory = fileURLToPath(new URL('../dist/', import.meta.url));
const omp = process.env.OMP_BIN ?? 'omp';
async function stopped(socket) {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    try { await controlRequest(socket, 'status'); }
    catch (error) { if (['ENOENT', 'ECONNREFUSED'].includes(error.code)) return; if (!['ECONNRESET', 'EPIPE'].includes(error.code)) throw error; }
    await delay(20);
  }
  throw new Error('The isolated service did not stop.');
}
async function commandInventory(omp, env, cwd, sessions) {
  const child = spawn(omp, ['--mode', 'rpc', '--model', 'openai/gpt-4.1', '--api-key', 'canopy-integration-no-inference', '--no-ui', '--no-skills', '--no-rules', '--no-context-files', '--no-title', '--no-lsp', '--no-pty', '--offline', '--session-dir', sessions, '--cwd', cwd], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  const response = Promise.withResolvers();
  const exit = Promise.withResolvers();
  let output = '', errors = '';
  const timer = setTimeout(() => response.reject(new Error(`OMP command inventory timed out. ${errors}`)), 15_000);
  child.once('error', response.reject);
  child.once('close', code => { exit.resolve(code); response.reject(new Error(`OMP exited before command inventory: ${code}. ${errors}`)); });
  child.stderr.on('data', chunk => { errors = (errors + chunk).slice(-16_384); });
  child.stdout.on('data', chunk => {
    output += chunk;
    const lines = output.split('\n');
    output = lines.pop() ?? '';
    for (const line of lines) {
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      if (event.type === 'extension_error') response.reject(new Error(event.error));
      if (event.type === 'response' && event.id === 'canopy-commands') response.resolve(event);
    }
  });
  child.stdin.write(JSON.stringify({ id: 'canopy-commands', type: 'get_available_commands' }) + '\n');
  try {
    const result = await response.promise;
    assert.equal(result.success, true, result.error);
    return result.data;
  } finally {
    clearTimeout(timer);
    child.stdin.end();
    const kill = setTimeout(() => child.kill('SIGKILL'), 3000);
    await exit.promise;
    clearTimeout(kill);
  }
}

test('standard OMP package manifest links in an isolated user profile', { timeout: 30_000 }, async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'cnp-package-'));
  const home = path.join(folder, 'home');
  await mkdir(home);
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    PI_CONFIG_DIR: path.join(folder, 'omp'),
    OMP_PROFILE: 'canopy-package',
    PI_PROFILE: 'canopy-package',
  };
  try {
    await execute(omp, ['plugin', 'link', packageDirectory], { env, cwd: folder, timeout: 15_000, maxBuffer: 65_536 });
    const inventory = JSON.parse((await execute(omp, ['plugin', 'list', '--json'], { env, cwd: folder, timeout: 15_000, maxBuffer: 262_144 })).stdout);
    const plugin = inventory.npm.find(value => value?.name === '@geeboh/canopy');
    assert.ok(plugin, 'OMP must list the linked Canopy package.');
    assert.equal(plugin.enabled, true);
    assert.deepEqual(plugin.manifest.extensions, ['./starter/src/extension.js']);
  } finally {
    await execute(omp, ['plugin', 'uninstall', '@geeboh/canopy'], { env, cwd: folder, timeout: 15_000, maxBuffer: 65_536 }).catch(() => {});
    await rm(folder, { recursive: true, force: true });
  }
});

test('fresh bare install auto-selects LAN HTTPS and prints trust diagnostics', { timeout: 60_000 }, async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'cnp-auto-lan-'));
  const home = path.join(folder, 'home');
  const project = path.join(folder, 'project');
  await mkdir(home); await mkdir(project);
  const env = { PATH: process.env.PATH, HOME: home, PI_CONFIG_DIR: path.join(folder, 'omp'), PI_PROFILE: 'canopy-auto-lan', CANOPY_HOME: path.join(folder, 'canopy'), XDG_CACHE_HOME: path.join(folder, 'cache'), XDG_DATA_HOME: path.join(folder, 'data'), XDG_STATE_HOME: path.join(folder, 'state'), XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS };
  let record;
  try {
    const result = await execute(process.execPath, [cli, 'install', '--direct'], { cwd: project, env, timeout: 45_000, maxBuffer: 262_144 });
    record = JSON.parse(await readFile(path.join(env.CANOPY_HOME, 'state/installation.json'), 'utf8'));
    assert.equal(record.network.mode, 'lan-fixed');
    assert.equal(record.network.tls.source, 'managed');
    assert.ok(record.network.tls.certPath.startsWith(path.join(env.CANOPY_HOME, 'state') + path.sep));
    assert.ok(record.network.tls.keyPath.startsWith(path.join(env.CANOPY_HOME, 'state') + path.sep));
    assert.match(result.stdout, /LAN owner link/);
    assert.match(result.stdout, /LAN certificate SHA-256/);
    assert.match(result.stdout, /self-signed certificate/);
    const status = await controlRequest(record.paths.socket, 'status');
    assert.match(status.origin, new RegExp(`^https://${record.network.bindAddress.replaceAll('.', '\\.')}:\\d+$`));
    const repeated = await execute(process.execPath, [cli, 'install', '--direct'], { cwd: project, env, timeout: 45_000, maxBuffer: 262_144 });
    const reused = JSON.parse(await readFile(path.join(env.CANOPY_HOME, 'state/installation.json'), 'utf8'));
    assert.equal(reused.network.tls.certPath, record.network.tls.certPath);
    assert.equal(reused.network.tls.certSha256, record.network.tls.certSha256);
    assert.match(repeated.stdout, /LAN certificate SHA-256/);
  } finally {
    if (record) {
      await controlRequest(record.paths.socket, 'shutdown').catch(() => {});
      await stopped(record.paths.socket).catch(() => {});
      await execute(record.omp, ['plugin', 'uninstall', '@geeboh/canopy'], { env, cwd: project, timeout: 15_000, maxBuffer: 65_536 }).catch(() => {});
    }
    await rm(folder, { recursive: true, force: true });
  }
});

for (const supervision of ['direct', 'systemd']) test(`${supervision} global install serves two launches and registers wbs in actual OMP`, { timeout: 60_000 }, async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'cnp-'));
  const home = path.join(folder, 'home');
  const project = path.join(folder, 'project');
  await mkdir(home); await mkdir(project);
  const env = { PATH: process.env.PATH, HOME: home, PI_CONFIG_DIR: path.join(folder, 'omp'), OMP_PROFILE: supervision === 'systemd' ? 'canopy-qa' : undefined, PI_PROFILE: 'canopy-qa', CANOPY_HOME: path.join(folder, 'canopy'), XDG_CACHE_HOME: path.join(folder, 'cache'), XDG_DATA_HOME: path.join(folder, 'data'), XDG_STATE_HOME: path.join(folder, 'state'), XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS };
  let record;
  try {
    const launch = () => execute(process.execPath, [cli, 'install', '--loopback', ...(supervision === 'direct' ? ['--direct'] : [])], { cwd: project, env, timeout: 45_000, maxBuffer: 262_144 });
    const [first, second] = await Promise.all([launch(), launch()]);
    assert.match(first.stdout, /one-use Canopy owner link/);
    assert.match(second.stdout, /one-use Canopy owner link/);
    record = JSON.parse(await readFile(path.join(env.CANOPY_HOME, 'state/installation.json'), 'utf8'));
    const before = await controlRequest(record.paths.socket, 'status');
    if (supervision === 'direct') assert.equal(record.ompEnvironment.PI_PROFILE, 'canopy-qa');
    await execute(record.omp, ['plugin', 'disable', '@geeboh/canopy'], { env, cwd: project, timeout: 10_000 });
    await launch();
    assert.equal((await controlRequest(record.paths.socket, 'status')).instanceId, before.instanceId, 'Repairing registration must reuse the running service.');
    const concurrent = await Promise.all([ensureService(record), ensureService(record)]);
    assert.ok(concurrent.every(status => status.instanceId === before.instanceId));
    const link = first.stdout.match(/http:\/\/127\.0\.0\.1:\d+\/\?bootstrap=[^\s]+/)[0];
    const paired = await fetch(link, { redirect: 'manual' });
    assert.equal(paired.status, 303);
    const cookie = paired.headers.get('set-cookie').split(';')[0];
    const snapshot = await (await fetch(before.origin + '/api/v1/snapshot', { headers: { Cookie: cookie } })).json();
    assert.equal(snapshot.mode, 'live');
    assert.deepEqual(snapshot.projects, []);
    assert.equal(snapshot.runtimeObserved, false);
    const diagnosis = await controlRequest(record.paths.socket, 'command', { name: 'doctor', input: {} });
    assert.equal(diagnosis.installedInOmp, true);
    assert.equal(snapshot.capabilities.find(capability => capability.id === 'omp.commands').state, 'available');
    const inventory = await commandInventory(record.omp, env, project, path.join(folder, 'sessions'));
    const commands = Array.isArray(inventory) ? inventory : inventory.commands;
    assert.ok(commands.some(command => command.name === 'wbs'), 'Actual OMP must discover the globally installed wbs command.');
    assert.deepEqual(await readdir(project), [], 'Installation must not write project-local configuration.');
    await controlRequest(record.paths.socket, 'shutdown');
    await stopped(record.paths.socket);
    const restarted = await ensureService(record);
    assert.notEqual(restarted.instanceId, before.instanceId);
    assert.equal(restarted.origin, before.origin, 'Dashboard origin must survive service restart so existing tabs can reconnect.');
    const authorized = await fetch(restarted.origin + '/api/v1/snapshot', { headers: { Cookie: cookie } });
    assert.equal(authorized.status, 200, 'Owner session must survive service restart.');
  } finally {
    if (!record) {
      try { record = JSON.parse(await readFile(path.join(env.CANOPY_HOME, 'state/installation.json'), 'utf8')); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    if (record) {
      await controlRequest(record.paths.socket, 'shutdown').catch(() => {});
      await stopped(record.paths.socket);
      if (record.supervision === 'systemd') {
        await execute('/usr/bin/systemctl', ['--user', 'disable', '--now', path.basename(record.paths.unit)], { timeout: 10_000 });
        await execute('/usr/bin/systemctl', ['--user', 'daemon-reload'], { timeout: 10_000 });
      }
    }
    await rm(folder, { recursive: true, force: true });
  }
});
