import { createServer } from 'node:http';
import { chmod, lstat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { OwnerAuth } from './auth.ts';
import { EventJournal } from './journal.ts';
import { startServer } from './server.ts';
import { readInstallation } from './installation-paths.ts';
import { writeInstallation } from './installation.ts';
import { controlRequest } from './control-client.ts';
import { COMMANDS, type CommandName } from './commands.ts';
import { DomainError, invariant, objectInput } from './contracts.ts';

const installation = await readInstallation();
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
const web = await startServer({ journal, auth, mode: 'live', version: installation.version, ompCommandsInstalled: true, port: installation.port });
if (installation.port === 0) {
  installation.port = Number(new URL(web.origin).port);
  installation.revision++;
  await writeInstallation(installation);
}
let stopping = false;
const control = createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  try {
    invariant(req.method === 'POST' && req.headers['content-type'] === 'application/json', 'invalid_control', 'Use a JSON control request.');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      invariant(size <= 65_536, 'body_too_large', 'Control request is too large.', 413);
      chunks.push(chunk);
    }
    const input = objectInput(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    let result: unknown;
    switch (req.url) {
      case '/status': result = { installationId: installation.id, instanceId, version: installation.version, origin: web.origin, pid: process.pid, cursor: journal.cursor() }; break;
      case '/owner-link': result = { url: await web.ownerLink(typeof input.target === 'string' ? input.target : '/') }; break;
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
async function stop() {
  if (stopping) return;
  stopping = true;
  const closed = Promise.withResolvers<void>();
  control.close(error => error ? closed.reject(error) : closed.resolve());
  control.closeAllConnections();
  await closed.promise;
  await web.close();
  journal.close();
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => { stop().catch(error => { console.error(String(error)); process.exitCode = 1; }); });
