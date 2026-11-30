import { request } from 'node:http';
import { spawn, execFile } from 'node:child_process';
import { open } from 'node:fs/promises';
import { promisify } from 'node:util';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { DomainError, invariant, objectInput } from './contracts.ts';
import { readInstallation, type InstallationRecord } from './installation-paths.ts';

const execute = promisify(execFile);
export function controlRequest(socketPath: string, action: 'status' | 'owner-link' | 'command' | 'observe' | 'worker-observation' | 'disconnect' | 'shutdown', input: unknown = {}): Promise<Record<string, unknown>> {
  const { promise, resolve, reject } = Promise.withResolvers<Record<string, unknown>>();
  const body = JSON.stringify(input);
  const req = request({ socketPath, path: '/' + action, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, timeout: 10_000 }, response => {
    const chunks: Buffer[] = [];
    let size = 0;
    response.on('data', chunk => {
      size += chunk.length;
      if (size > 1_048_576) { response.destroy(new Error('Canopy control response is too large.')); return; }
      chunks.push(chunk);
    });
    response.on('error', reject);
    response.on('end', () => {
      try {
        const data = objectInput(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        if (response.statusCode !== 200) throw new DomainError('control_failed', typeof data.message === 'string' ? data.message : 'Canopy control request failed.', response.statusCode);
        resolve(data);
      } catch (error) { reject(error); }
    });
  });
  req.on('timeout', () => req.destroy(new Error('Canopy control request timed out.')));
  req.on('error', reject);
  req.end(body);
  return promise;
}
export async function ensureService(record?: InstallationRecord): Promise<Record<string, unknown>> {
  const installation = record ?? await readInstallation();
  const status = async () => {
    const result = await controlRequest(installation.paths.socket, 'status');
    invariant(result.installationId === installation.id, 'wrong_service', 'The control socket belongs to another installation.', 409);
    return result;
  };
  try { return await status(); }
  catch (error) { if (error instanceof DomainError) throw error; }
  if (installation.supervision === 'direct') {
    const log = await open(path.join(installation.paths.state, 'service.log'), 'a', 0o600);
    try {
      const child = spawn('/usr/bin/flock', ['--no-fork', '--wait', '10', '--conflict-exit-code', '73', path.join(installation.paths.state, 'service.lock'), installation.node, path.join(installation.release, 'starter/src/service-main.js')], {
        detached: true, stdio: ['ignore', log.fd, log.fd],
        env: { PATH: process.env.PATH, HOME: process.env.HOME, CANOPY_STATE_DIR: installation.paths.state },
      });
      const started = Promise.withResolvers<void>();
      child.once('spawn', started.resolve);
      child.once('error', started.reject);
      await started.promise;
      child.unref();
    } finally { await log.close(); }
  }
  const deadline = Date.now() + 10_000;
  let lastError: unknown;
  while (Date.now() < deadline) {
    if (installation.supervision === 'systemd') await execute('/usr/bin/systemctl', ['--user', 'start', path.basename(installation.paths.unit)], { timeout: 5000, maxBuffer: 65_536 });
    try { return await status(); } catch (error) { lastError = error; }
    await delay(50);
  }
  const logPath = path.join(installation.paths.state, 'service.log');
  const diagnostic = installation.supervision === 'systemd' ? `journalctl --user -u ${path.basename(installation.paths.unit)} (direct log ${logPath})` : logPath;
  throw new DomainError('service_unavailable', `Canopy did not become ready. Inspect ${diagnostic}. ${lastError instanceof Error ? lastError.message : ''}`, 503);
}
