import { createServer } from 'node:http';
import { chmod, lstat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { OwnerAuth } from './auth.ts';
import { EventJournal } from './journal.ts';
import { createMutationScheduler, startServer } from './server.ts';
import { readInstallation } from './installation-paths.ts';
import { createLifecycleProvider, readLifecycleOperation, writeInstallation } from './installation.ts';
import { controlRequest } from './control-client.ts';
import { spawnLifecycleRunner as spawnLifecycleRunnerProcess } from './lifecycle-dispatch.ts';
import { COMMANDS, type CommandName } from './commands.ts';
import { DomainError, invariant, objectInput } from './contracts.ts';

const installation = await readInstallation();
const lifecycleOperation = await readLifecycleOperation(installation.paths);
const recoveryOperationId = lifecycleOperation?.phase === 'activated'
  && lifecycleOperation.installationId === installation.id
  && lifecycleOperation.target.version === installation.version
  && lifecycleOperation.target.release === installation.release
  ? lifecycleOperation.operationId
  : null;
const instanceId = randomUUID();
const auth = await OwnerAuth.open(installation.paths.state);
try {
  await controlRequest(installation.paths.socket, 'status');
  throw new DomainError('service_exists', 'A Canopy service is already running.', 409);
} catch (error) {
  if (error instanceof DomainError) throw error;
  const code = (error as NodeJS.ErrnoException).code;
  invariant(code === 'ENOENT' || code === 'ECONNREFUSED', 'control_unavailable', 'Cannot establish control socket ownership.', 409);
  if (code === 'ECONNREFUSED') {
    const info = await lstat(installation.paths.socket);
    invariant(info.isSocket() && info.uid === process.getuid?.(), 'unsafe_socket', 'Refusing to remove an unowned control socket.', 409);
    await unlink(installation.paths.socket);
  }
}
const journal = new EventJournal(path.join(installation.paths.state, 'canopy.sqlite'));
const scheduler = createMutationScheduler();
const activeSessions = new Set<string>();
async function spawnLifecycleRunner(operationId: string) {
  const child = spawn('/usr/bin/flock', ['--no-fork', '--nonblock', '--conflict-exit-code', '74', path.join(installation.paths.state, 'lifecycle-runner.lock'), installation.node, path.join(installation.release, 'starter/src/lifecycle-runner.js'), operationId], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, CANOPY_STATE_DIR: installation.paths.state },
  });
  const started = Promise.withResolvers<void>();
  child.once('spawn', started.resolve);
  child.once('error', started.reject);
  await started.promise;
  child.unref();
}
async function dispatchRestart(operationId: string | null) {
  if (operationId) {
    await spawnLifecycleRunner(operationId);
    setImmediate(() => { void stop().then(() => process.exit(75)).catch(error => { console.error(String(error)); process.exit(1); }); });
    return;
  }
  setImmediate(() => { void stop().then(() => process.exit(0)).catch(error => { console.error(String(error)); process.exit(1); }); });
}
const lifecycle = createLifecycleProvider(installation, dispatchRestart, { activeSessions: () => activeSessions.size, serviceIdentity: () => ({ instanceId, pid: process.pid }) });
const web = await startServer({ journal, auth, lifecycle, scheduler, mode: 'live', version: installation.version, ompCommandsInstalled: true, port: installation.port });
if (installation.port === 0) {
  installation.port = Number(new URL(web.origin).port);
  installation.revision++;
  await writeInstallation(installation);
}
let stopping = false;
function mutate<T>(type: string, action: () => T | Promise<T>, projectId?: string, shouldCommit: (result: T) => boolean = () => true, payload: (result: T) => unknown = result => result): Promise<T> {
  return scheduler.run(async () => {
    const before = structuredClone(web.app.imports.registered);
    const result = await action();
    if (!shouldCommit(result)) return result;
    try { web.app.commit(type, payload(result), projectId); }
    catch {
      web.app.imports.registered = before;
      throw new DomainError('persistence_failed', 'The source observation could not be saved. Reload the dashboard before retrying.', 500);
    }
    return result;
  });
}
async function projectForCwd(cwd: string) {
  invariant(path.isAbsolute(cwd), 'invalid_source', 'A source workspace must use an absolute cwd.');
  const project = web.app.imports.registered.find(candidate => {
    const root = web.app.imports.roots.find(entry => entry.id === candidate.rootId);
    return root && path.resolve(root.canonicalPath, candidate.relativePath ?? '.') === path.resolve(cwd);
  });
  invariant(project, 'unbound_source', 'The source workspace is not a registered Canopy project.', 409);
  const root = web.app.imports.roots.find(entry => entry.id === project.rootId);
  invariant(root, 'missing_root', 'The project base folder is missing.', 409);
  const relative = path.relative(root.canonicalPath, cwd) || '.';
  const resolved = await web.app.imports.resolve(root.id, relative.split(path.sep).join('/'));
  invariant(resolved.directoryIdentity === project.directoryIdentity, 'project_changed', 'The registered project directory identity changed.', 409);
  invariant(path.resolve(resolved.canonicalPath) === path.resolve(cwd), 'project_changed', 'The observed cwd does not match the registered project.', 409);
  return project;
}
const control = createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  try {
    invariant(req.method === 'POST' && req.headers['content-type'] === 'application/json', 'invalid_control', 'Use a JSON control request.');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      invariant(size <= 8 * 1024 * 1024, 'body_too_large', 'Control request exceeds the 8 MiB observation transport limit.', 413);
      chunks.push(chunk);
    }
    const input = objectInput(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    let result: unknown;
    switch (req.url) {
      case '/status': result = { installationId: installation.id, instanceId, version: installation.version, origin: web.origin, pid: process.pid, activeSessions: activeSessions.size, cursor: journal.cursor() }; break;
      case '/owner-link': result = { url: await web.ownerLink(typeof input.target === 'string' ? input.target : '/') }; break;
      case '/observe': {
        const cwd = input.cwd;
        const sessionId = input.sessionId;
        invariant(typeof cwd === 'string' && typeof sessionId === 'string', 'invalid_source', 'A source observation requires cwd and sessionId.');
        const project = await projectForCwd(cwd);
        invariant(input.snapshot !== undefined, 'invalid_source', 'A source observation requires a snapshot.');
        const projection = await mutate(
          'source.observed',
          () => web.app.observePiTasks(project.id, sessionId, input.snapshot),
          project.id,
          value => value.changed !== false,
          value => ({ revision: value.revision, sourceTime: value.sourceTime, itemCount: value.items.length, evidenceCount: value.evidence.length, warningCount: value.warnings.length }),
        );
        activeSessions.add(sessionId);
        result = { projectId: project.id, revision: projection.revision, sourceTime: projection.sourceTime, itemCount: projection.items.length, evidenceCount: projection.evidence.length, warningCount: projection.warnings.length };
        break;
      }
      case '/disconnect': {
        const cwd = input.cwd;
        const sessionId = input.sessionId;
        invariant(typeof cwd === 'string' && typeof sessionId === 'string', 'invalid_source', 'A source disconnect requires cwd and sessionId.');
        const project = await projectForCwd(cwd);
        const reason = typeof input.reason === 'string' && input.reason.length <= 512 ? input.reason : 'OMP session ended.';
        result = await mutate('source.disconnected', () => {
          web.app.disconnectSource(project.id, sessionId, reason);
          return { projectId: project.id, sessionId, reason };
        }, project.id);
        activeSessions.delete(sessionId);
        break;
      }
      case '/command': {
        invariant(typeof input.name === 'string' && (COMMANDS.some(command => command.name === input.name) || input.name === 'fix'), 'unknown_command', 'Unknown Canopy command.');
        const args = input.input === undefined ? {} : objectInput(input.input);
        if (typeof input.cwd === 'string' && args.projectId === undefined) {
          const project = web.app.imports.registered.find(project => {
            const root = web.app.imports.roots.find(root => root.id === project.rootId);
            return root && path.resolve(root.canonicalPath, project.relativePath ?? '.') === path.resolve(String(input.cwd));
          });
          if (project) args.projectId = project.id;
        }
        result = web.app.command(input.name as CommandName, args);
        break;
      }
      case '/shutdown':
        result = { accepted: true, installationId: installation.id };
        setImmediate(() => { stop().catch(error => { console.error(String(error)); process.exitCode = 1; }); });
        break;
      default: throw new DomainError('not_found', 'Control operation not found.', 404);
    }
    res.end(JSON.stringify(result));
  } catch (error) {
    const domain = error instanceof DomainError ? error : new DomainError('control_failed', 'Canopy could not complete the control request.', 500);
    res.writeHead(domain.status);
    res.end(JSON.stringify({ code: domain.code, message: domain.message }));
  }
});
control.requestTimeout = 15_000;
control.headersTimeout = 10_000;
const listening = Promise.withResolvers<void>();
control.once('error', listening.reject);
control.listen(installation.paths.socket, listening.resolve);
await listening.promise;
await chmod(installation.paths.socket, 0o600);
console.log(JSON.stringify({ event: 'canopy.ready', origin: web.origin, installationId: installation.id, version: installation.version }));
if (recoveryOperationId) void spawnLifecycleRunner(recoveryOperationId).catch(error => { console.error(`Lifecycle recovery failed: ${String(error)}`); });
async function stop() {
  if (stopping) return;
  stopping = true;
  const closed = Promise.withResolvers<void>();
  control.close(error => error ? closed.reject(error) : closed.resolve());
  control.closeAllConnections();
  await closed.promise;
  await scheduler.wait();
  await web.close();
  journal.close();
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => { stop().catch(error => { console.error(String(error)); process.exitCode = 1; }); });
