import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createHttpsServer, type ServerOptions } from 'node:https';
import { readFile } from 'node:fs/promises';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { CanopyApp, type AppOptions } from './app.ts';
import { EventJournal } from './journal.ts';
import { DomainError, invariant, objectInput, type DomainEvent } from './contracts.ts';
import { COMMANDS, type CommandName } from './commands.ts';
import type { ScopeId, ResetTarget } from './settings.ts';
import type { LifecycleAction } from './lifecycle.ts';
import type { OwnerAuth } from './auth.ts';
import { isPrivateIPv4, loopbackNetwork, networkHost, networkOrigin, validateLanBindAddress, validateTlsIdentity, type DashboardNetwork } from './network.ts';
const webRoot = fileURLToPath(new URL('../web/', import.meta.url));
const equalSecret = (a: string, b: string) => {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.byteLength === right.byteLength && timingSafeEqual(left, right);
};
const string = (value: unknown, label: string) => {
  invariant(typeof value === 'string' && value.length > 0 && value.length <= 4096, 'invalid_input', `${label} must be a nonempty string.`);
  return value;
};
const revision = (value: unknown) => {
  invariant(Number.isSafeInteger(value) && Number(value) >= 0, 'invalid_revision', 'A nonnegative integer revision is required.');
  return value as number;
};
async function jsonBody(req: IncomingMessage) {
  invariant(req.headers['content-type']?.split(';')[0].trim() === 'application/json', 'content_type', 'Use application/json.', 415);
  let total = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    total += chunk.length;
    invariant(total <= 65_536, 'body_too_large', 'Request body exceeds the demo limit.', 413);
    chunks.push(chunk);
  }
  try { return objectInput(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
  catch (error) { if (error instanceof DomainError) throw error; throw new DomainError('invalid_json', 'Request body is not valid JSON.'); }
}
export interface LifecycleProvider {
  status(): unknown | Promise<unknown>;
  plan(action: LifecycleAction, expectedRevision: number): unknown | Promise<unknown>;
  stage(planId: string, expectedRevision: number): unknown | Promise<unknown>;
  apply(planId: string, expectedRevision: number): unknown | Promise<unknown>;
}
function headers(res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
}
function json(res: ServerResponse, data: unknown, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
export interface MutationScheduler {
  run<T>(action: () => T | Promise<T>): Promise<T>;
  wait(): Promise<void>;
}
export function createMutationScheduler(): MutationScheduler {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    run<T>(action: () => T | Promise<T>): Promise<T> {
      const next = queue.then(() => action(), () => action());
      queue = next.then(() => undefined, () => undefined);
      return next;
    },
    wait(): Promise<void> {
      return queue.then(() => undefined, () => undefined);
    },
  };
}

/** Owner dashboard service. Loopback uses HTTP; fixed LAN uses HTTPS. */
export async function startServer(options: { journal: EventJournal; port?: number; network?: DashboardNetwork; auth?: OwnerAuth; scheduler?: MutationScheduler; lifecycle?: LifecycleProvider } & AppOptions) {
  const configuredNetwork = options.network ?? loopbackNetwork(options.port ?? 0);
  if (configuredNetwork.mode === 'lan-fixed') await validateLanBindAddress(configuredNetwork.bindAddress);
  let tlsOptions: ServerOptions | undefined;
  if (configuredNetwork.mode === 'lan-fixed') {
    const tls = await validateTlsIdentity(configuredNetwork.tls.certPath, configuredNetwork.tls.keyPath, configuredNetwork.bindAddress, configuredNetwork.tls.certSha256);
    tlsOptions = { cert: await readFile(tls.certPath), key: await readFile(tls.keyPath) };
  }
  const journal = options.journal;
  invariant(options.mode !== 'live' || options.auth, 'authentication_required', 'The live service requires persistent owner authentication.', 500);
  let app = new CanopyApp(journal, options);
  let port = 0;
  let bootstrapSecret: string | null = null;
  const ownerSecret = options.auth ? '' : randomBytes(32).toString('hex');
  const streams = new Set<ServerResponse>();
  const scheduler = options.scheduler ?? createMutationScheduler();
  const lifecycle = options.lifecycle;
  const mutate = async (type: string, action: () => unknown | Promise<unknown>, projectId?: string, shouldCommit: (result: unknown) => boolean = () => true, payload: (result: unknown) => unknown = result => result) => {
    const result = await action();
    if (!shouldCommit(result)) return result;
    try { app.commit(type, payload(result), projectId); }
    catch {
      app = new CanopyApp(journal, options);
      throw new DomainError('persistence_failed', 'The change could not be saved. Reload the dashboard before retrying.', 500);
    }
    return result;
  };
  const scope = (value: unknown): ScopeId => {
    const id = string(value, 'Scope');
    invariant(id === 'global' || (id.startsWith('project:') && app.projects().some(p => p.id === id.slice(8))), 'missing_scope', 'Choose an existing project or global settings.', 404);
    return id as ScopeId;
  };
  const rootStep = () => {
    if (app.setup.state !== 'ready') app.setup = { state: 'not-configured', step: 'import', revision: app.setup.revision + 1 };
  };
  const handler = async (req: IncomingMessage, res: ServerResponse) => {
    headers(res);
    try {
      const remoteAddress = req.socket.remoteAddress?.replace(/^::ffff:/, '');
      const localAddress = req.socket.localAddress?.replace(/^::ffff:/, '');
      if (configuredNetwork.mode === 'lan-fixed') {
        invariant(isPrivateIPv4(remoteAddress), 'private_peer_required', 'LAN requests require a private IPv4 peer.', 403);
        invariant(localAddress === configuredNetwork.bindAddress, 'invalid_destination', 'LAN requests must target the configured private interface.', 403);
      } else {
        invariant(remoteAddress === '127.0.0.1', 'loopback_only', 'Only the local owner can use this service.', 403);
      }
      const allowedHosts = configuredNetwork.mode === 'lan-fixed'
        ? new Set([networkHost(configuredNetwork, port)])
        : new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
      invariant(typeof req.headers.host === 'string' && allowedHosts.has(req.headers.host), 'invalid_host', 'Unexpected Host header.', 403);
      const origin = `${configuredNetwork.mode === 'lan-fixed' ? 'https' : 'http'}://${req.headers.host}`;
      const mutating = !['GET', 'HEAD'].includes(req.method ?? '');
      invariant(req.headers.origin === undefined || req.headers.origin === origin, 'invalid_origin', 'Requests must come from this dashboard origin.', 403);
      invariant(configuredNetwork.mode !== 'lan-fixed' || !mutating || req.headers.origin === origin, 'origin_required', 'Mutating LAN requests require the exact dashboard origin.', 403);
      invariant(req.headers['sec-fetch-site'] !== 'cross-site', 'cross_site', 'Cross-site requests are not allowed.', 403);
      invariant(req.url?.startsWith('/') && !req.url.startsWith('//'), 'invalid_url', 'Use a local request path.');
      const url = new URL(req.url!, origin);
      if (req.method === 'GET' && url.pathname === '/' && url.searchParams.has('bootstrap')) {
        const candidate = url.searchParams.get('bootstrap')!;
        const destination = url.searchParams.get('target') ?? '/';
        invariant(destination === '/' || /^\/project\/[a-zA-Z0-9._-]+$/.test(destination), 'invalid_destination', 'Choose a Canopy project page.');
        let sessionToken: string;
        if (options.auth) sessionToken = await options.auth.exchange(candidate);
        else {
          invariant(bootstrapSecret && equalSecret(candidate, bootstrapSecret), 'invalid_bootstrap', 'This one-use owner link is invalid or was already used.', 403);
          bootstrapSecret = null;
          sessionToken = ownerSecret;
        }
        res.setHeader('Set-Cookie', `${options.auth?.cookieName ?? `canopy_owner_${port}`}=${sessionToken}; HttpOnly; SameSite=Strict; Path=/${configuredNetwork.mode === 'lan-fixed' ? '; Secure' : ''}`);
        res.writeHead(303, { Location: destination });
        res.end();
        return;
      }
      const cookieName = `${options.auth?.cookieName ?? `canopy_owner_${port}`}=`;
      const cookie = (req.headers.cookie ?? '').split(';').map(s => s.trim()).find(s => s.startsWith(cookieName))?.slice(cookieName.length) ?? '';
      const authorized = () => options.auth ? options.auth.authorize(cookie) : equalSecret(cookie, ownerSecret);
      invariant(authorized(), 'owner_session_required', 'Open an owner link from the Canopy launcher.', 401);
      if (mutating) {
        invariant(req.headers['x-canopy-client'] === 'dashboard', 'client_header_required', 'Dashboard requests require X-Canopy-Client: dashboard.', 403);
        invariant(req.method === 'POST' || req.method === 'PATCH', 'method_not_allowed', 'Method not available.', 405);
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/events') {
        invariant(streams.size < 64, 'stream_limit', 'Too many event streams are open.', 429);
        await scheduler.wait();
        invariant(authorized(), 'owner_session_required', 'Open a new owner link from the Canopy launcher.', 401);
        const cursor = typeof req.headers['last-event-id'] === 'string' ? req.headers['last-event-id'] : url.searchParams.get('after') ?? journal.cursor();
        invariant(cursor.length <= 256, 'invalid_cursor', 'Invalid event cursor.');
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        const replay = journal.replay(cursor);
        if (replay.kind === 'resync') { res.end(`event: resync-required\ndata: ${JSON.stringify(replay)}\n\n`); return; }
        streams.add(res);
        let dispose = () => {};
        let heartbeat: ReturnType<typeof setInterval>;
        const cleanup = () => { clearInterval(heartbeat); dispose(); streams.delete(res); };
        const send = (event: DomainEvent) => {
          if (res.destroyed || res.writableEnded) return;
          if (!authorized()) { cleanup(); res.end(); return; }
          // A reconnect replays persisted events. Do not retain unbounded per-client output.
          if (res.writableLength > 131_072) { cleanup(); res.destroy(); return; }
          res.write(`id: ${event.cursor}\nevent: canopy-event\ndata: ${JSON.stringify(event)}\n\n`);
        };
        // No await between replay and subscribe: synchronous journal commits cannot fall into a gap.
        for (const event of replay.events) send(event);
        if (res.writableEnded) return;
        dispose = journal.subscribe(send);
        res.write(': connected\n\n');
        heartbeat = setInterval(() => {
          if (!authorized()) { cleanup(); res.end(); }
          else if (res.writableLength > 131_072) { cleanup(); res.destroy(); }
          else res.write(': heartbeat\n\n');
        }, 20_000);
        heartbeat.unref();
        res.on('close', cleanup);
        return;
      }
      if (req.method === 'GET' && url.pathname.startsWith('/api/v1/')) {
        await scheduler.wait();
        switch (url.pathname) {
          case '/api/v1/snapshot': json(res, app.snapshot()); return;
          case '/api/v1/imports/roots': json(res, { roots: app.imports.listRoots() }); return;
          case '/api/v1/imports/browse': json(res, await app.imports.browse(string(url.searchParams.get('rootId'), 'Root ID'), url.searchParams.get('relativePath') ?? '.')); return;
          case '/api/v1/lifecycle/status': json(res, lifecycle ? await lifecycle.status() : app.lifecycleStatus()); return;
        }
        if (url.pathname === '/api/v1/commands') { json(res, { commands: COMMANDS }); return; }
        if (url.pathname.startsWith('/api/v1/settings/')) {
          json(res, app.settings.read(scope(decodeURIComponent(url.pathname.slice('/api/v1/settings/'.length))))); return;
        }
        throw new DomainError('not_found', 'Endpoint not found.', 404);
      }
      if (mutating) {
        const body = await jsonBody(req);
        const result = await scheduler.run(async () => {
          const p = url.pathname;
          if (p.startsWith('/api/v1/lifecycle/')) invariant(app.mode === 'fixture' || lifecycle, 'unsupported', 'This live installation has no authorized lifecycle provider.', 501);
          if (p.startsWith('/api/v1/fixture/')) invariant(app.mode === 'fixture', 'unsupported', 'This live installation does not support simulated lifecycle or work operations.', 501);
          const metadataRoute = /^\/api\/v1\/projects\/([a-zA-Z0-9._-]+)\/metadata$/.exec(p);
          if (req.method === 'POST' && metadataRoute) {
            return mutate('project.metadata-refreshed', () => app.imports.refreshMetadata(metadataRoute[1]), metadataRoute[1]);
          }
          const projectRoute = /^\/api\/v1\/projects\/([a-zA-Z0-9._-]+)$/.exec(p);
          if (req.method === 'PATCH' && projectRoute) {
            return mutate('project.updated', () => app.updateProject(projectRoute[1], objectInput(body.changes)), projectRoute[1]);
          }
          if (req.method === 'PATCH' && p.startsWith('/api/v1/settings/')) {
            const selected = scope(decodeURIComponent(p.slice('/api/v1/settings/'.length)));
            const globalRevision = selected === 'global' && body.expectedGlobalRevision === undefined ? undefined : revision(body.expectedGlobalRevision);
            return mutate('settings.changed', () => app.settings.patch(selected, revision(body.expectedRevision), objectInput(body.changes), globalRevision), selected.startsWith('project:') ? selected.slice(8) : undefined);
          }
          invariant(req.method === 'POST', 'method_not_allowed', 'Method not available.', 405);
          switch (p) {
            case '/api/v1/commands': {
              const name = string(body.name, 'Command name');
              invariant(COMMANDS.some(c => c.name === name) || name === 'fix', 'unknown_command', 'Unknown command.');
              // All implemented commands are read-only, so they need no mutation receipt.
              return app.command(name as CommandName, body.input === undefined ? {} : objectInput(body.input));
            }
            case '/api/v1/settings/reset-preview': {
              invariant(Array.isArray(body.targets), 'invalid_reset', 'An explicit targets array is required.');
              const targets = body.targets.map(raw => { const t = objectInput(raw); return { scope: scope(t.scope), expectedRevision: revision(t.expectedRevision), selection: objectInput(t.selection) } as ResetTarget; });
              return mutate('settings.reset-previewed', () => app.settings.previewReset(targets));
            }
            case '/api/v1/settings/reset': return mutate('settings.reset', () => app.applyReset(string(body.previewId, 'Preview ID')));
            case '/api/v1/settings/undo': return mutate('settings.undo', () => app.undoReset(string(body.undoId, 'Undo ID')));
            case '/api/v1/setup/roots': return mutate('root.approved', async () => { const root = await app.imports.addRoot(body.absolutePath, body.label); rootStep(); return root; });
            case '/api/v1/setup/complete': {
              invariant(typeof body.skipImport === 'boolean', 'invalid_skip', 'Specify whether to skip import.');
              return mutate('setup.completed', () => app.completeSetup(body.skipImport as boolean));
            }
            case '/api/v1/setup/reset-preview': return mutate('configuration.reset-previewed', () => app.previewConfigurationReset(revision(body.expectedRevision)));
            case '/api/v1/setup/reset': return mutate('configuration.reset', () => app.resetConfiguration(string(body.previewId, 'Preview ID')));
            case '/api/v1/setup/undo': return mutate('configuration.undo', () => app.undoConfiguration(string(body.undoId, 'Undo ID')));
            case '/api/v1/imports/preview': return app.imports.preview(string(body.rootId, 'Root ID'), body.relativePath);
            case '/api/v1/imports/register': return mutate('project.registered', async () => {
              const { directoryIdentity, ...project } = await app.imports.register(string(body.previewId, 'Preview ID'));
              app.settings.ensure(`project:${project.id}`);
              return project;
            });
          case '/api/v1/lifecycle/plan': return mutate(lifecycle ? 'lifecycle.plan' : 'lifecycle.plan-simulated', () => lifecycle ? lifecycle.plan(string(body.action, 'Action') as LifecycleAction, revision(body.expectedRevision)) : app.lifecycle.plan(string(body.action, 'Action') as LifecycleAction, revision(body.expectedRevision)));
          case '/api/v1/lifecycle/stage': return mutate(lifecycle ? 'lifecycle.stage' : 'lifecycle.stage-simulated', () => lifecycle ? lifecycle.stage(string(body.planId, 'Plan ID'), revision(body.expectedRevision)) : app.lifecycle.stage(string(body.planId, 'Plan ID'), revision(body.expectedRevision)));
          case '/api/v1/lifecycle/apply': return mutate(lifecycle ? 'lifecycle.apply' : 'lifecycle.apply-simulated', () => lifecycle ? lifecycle.apply(string(body.planId, 'Plan ID'), revision(body.expectedRevision)) : app.lifecycle.apply(string(body.planId, 'Plan ID'), revision(body.expectedRevision)));
            case '/api/v1/fixture/advance': return mutate('fixture.work-verified', () => app.advanceFixture(), 'tada-demo');
          }
          const rootRoute = /^\/api\/v1\/setup\/roots\/([a-zA-Z0-9-]+)\/(approve|disable)$/.exec(p);
          if (rootRoute) return mutate(rootRoute[2] === 'approve' ? 'root.approved' : 'root.disabled', async () => {
            const result = rootRoute[2] === 'approve'
              ? await app.imports.approveRoot(rootRoute[1], revision(body.expectedRevision))
              : app.imports.toggleRoot(rootRoute[1], revision(body.expectedRevision), false);
            if (rootRoute[2] === 'approve') rootStep();
            else if (!app.imports.roots.some(r => r.enabled)) app.setup = { state: 'needs-attention', step: 'base-roots', revision: app.setup.revision + 1 };
            return result;
          });
          throw new DomainError('not_found', 'Endpoint not found.', 404);
        });
        json(res, result);
        return;
      }
      if (req.method === 'GET') {
        if (url.pathname === '/reference') {
          let reference: Buffer;
          try { reference = await readFile(fileURLToPath(new URL('../../design/canopy-concept.html', import.meta.url))); }
          catch { throw new DomainError('reference_unavailable', 'The full design reference is supplied in the complete package under design/canopy-concept.html.', 404); }
          // The fixed trusted reference runs in an opaque-origin sandbox with no service access.
          res.setHeader('Content-Security-Policy', "sandbox allow-scripts allow-modals; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; frame-src 'self' data: blob:; connect-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(reference);
          return;
        }
        const staticPath = url.pathname === '/' || /^\/project\/[a-zA-Z0-9._-]+$/.test(url.pathname) ? 'index.html'
          : ({ '/app.js': 'app.js', '/styles.css': 'styles.css' } as Record<string, string>)[url.pathname];
        invariant(staticPath, 'not_found', 'Page not found.', 404);
        const content = await readFile(path.join(webRoot, staticPath));
        res.writeHead(200, { 'Content-Type': staticPath.endsWith('.js') ? 'text/javascript; charset=utf-8' : staticPath.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8' });
        res.end(content);
        return;
      }
      throw new DomainError('method_not_allowed', 'Method not available.', 405);
    } catch (error) {
      if (res.headersSent) { res.destroy(); return; }
      const domain = error instanceof DomainError ? error : new DomainError('internal_error', 'The demo could not complete this request.', 500);
      json(res, { schemaVersion: 1, mode: app.mode, error: { code: domain.code, message: domain.message } }, domain.status);
    }
  };
  const server = configuredNetwork.mode === 'lan-fixed'
    ? createHttpsServer(tlsOptions!, handler)
    : createHttpServer(handler);
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.maxRequestsPerSocket = 1000;
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(configuredNetwork.port, configuredNetwork.bindAddress, () => { server.off('error', reject); resolve(); });
  });
  const address = server.address();
  invariant(address && typeof address !== 'string', 'listen_failed', 'Unable to bind the configured dashboard service.', 500);
  port = address.port;
  const network: DashboardNetwork = configuredNetwork.mode === 'lan-fixed'
    ? { ...configuredNetwork, port }
    : loopbackNetwork(port);
  const origin = networkOrigin(network);
  const ownerLink = async (destination = '/') => {
    invariant(destination === '/' || /^\/project\/[a-zA-Z0-9._-]+$/.test(destination), 'invalid_destination', 'Choose a Canopy project page.');
    if (options.auth) return `${origin}/?bootstrap=${await options.auth.issuePairing()}&target=${encodeURIComponent(destination)}`;
    bootstrapSecret = randomBytes(32).toString('hex');
    return `${origin}/?bootstrap=${bootstrapSecret}&target=${encodeURIComponent(destination)}`;
  };
  return { origin, network, get app() { return app; }, ownerLink,
    async ownerLinks(destination = '/') {
      const url = await ownerLink(destination);
      return {
        url,
        links: [{ url, scope: network.mode === 'lan-fixed' ? 'lan' as const : 'loopback' as const, host: networkHost(network) }],
        certSha256: network.mode === 'lan-fixed' ? network.tls.certSha256 : null,
        certPath: network.mode === 'lan-fixed' ? network.tls.certPath : null,
        certSource: network.mode === 'lan-fixed' ? network.tls.source : null,
      };
    },
    async close() {
      for (const stream of streams) stream.end();
      await new Promise<void>((resolve, reject) => { server.close(error => error ? reject(error) : resolve()); server.closeAllConnections(); });
      await scheduler.wait();
    } };
}
