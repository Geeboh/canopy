import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { controlRequest, ensureService } from './control-client.ts';
import { readInstallation, installationPaths } from './installation-paths.ts';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

interface CommandContext {
  cwd: string;
  sessionManager: { getSessionId(): string };
  ui: { notify(message: string, level: 'info' | 'warning' | 'error'): void };
}
interface OmpExtension {
  registerCommand(name: string, command: { description: string; handler(args: string, context: CommandContext): Promise<void> }): void;
  on(event: 'session_start' | 'session_shutdown', handler: (event: unknown, context: CommandContext) => Promise<void>): void;
  events: { on(channel: string, handler: (data: unknown) => void): () => boolean };
}
const execute = promisify(execFile);
async function boundInstallation() {
  let binding: unknown;
  try {
    binding = JSON.parse(await readFile(new URL('../binding.json', import.meta.url), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return readInstallation();
  }
  if (!binding || typeof binding !== 'object' || !('state' in binding) || typeof binding.state !== 'string' || !path.isAbsolute(binding.state)) throw new Error('Canopy installation binding is invalid.');
  return readInstallation({ ...installationPaths(), state: binding.state, socket: path.join(binding.state, 'control.sock') });
}
export default function canopy(omp: OmpExtension) {
  let observationWarningShown = false;
  omp.registerCommand('wbs', {
    description: 'Open Canopy or query tree, why, next, workers, changes, doctor, and fix --dry-run.',
    async handler(raw, context) {
      try {
        const parts = raw.trim().split(/\s+/).filter(Boolean);
        const name = parts[0] ?? 'wbs';
        if (!['wbs', 'tree', 'why', 'next', 'workers', 'changes', 'doctor', 'fix'].includes(name)) throw new Error('Use /wbs, tree <id>, why <id>, next, workers, changes, doctor, or fix --dry-run.');
        const input: Record<string, unknown> = {};
        if (name === 'tree' || name === 'why') {
          if (parts.length !== 2) throw new Error(`Use /wbs ${name} <work-item-id> inside a registered project.`);
          input.itemId = parts[1];
        } else if (name === 'fix') {
          if (parts.length !== 2 || parts[1] !== '--dry-run') throw new Error('Only /wbs fix --dry-run is supported.');
          input.dryRun = true;
        } else if (parts.length > 1) throw new Error(`Unexpected arguments for /wbs ${name}.`);
        const installation = await boundInstallation();
        await ensureService(installation);
        const result = await controlRequest(installation.paths.socket, 'command', { name, input, cwd: context.cwd });
        if (name !== 'wbs') { context.ui.notify(JSON.stringify(result, null, 2), 'info'); return; }
        const navigation = result.result && typeof result.result === 'object' && 'navigation' in result.result ? result.result.navigation : '/';
        const pairing = await controlRequest(installation.paths.socket, 'owner-link', { target: navigation });
        if (typeof pairing.url !== 'string') throw new Error('Canopy did not issue a dashboard owner link.');
        if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
          try { await execute('xdg-open', [pairing.url], { timeout: 5000, maxBuffer: 4096 }); context.ui.notify('Canopy dashboard opened.', 'info'); return; } catch { /* The authenticated link remains the headless-host fallback. */ }
        }
        context.ui.notify(`Open this one-use Canopy owner link: ${pairing.url}`, 'info');
      } catch (error) { context.ui.notify(error instanceof Error ? error.message : String(error), 'error'); }
    },
  });
  omp.on('session_start', async (_event, context) => {
    try {
      const installation = await boundInstallation();
      await ensureService(installation);
      const sessionId = context.sessionManager.getSessionId();
      omp.events.on('pi-tasks:state', data => {
        void controlRequest(installation.paths.socket, 'observe', {
          cwd: context.cwd,
          sessionId,
          snapshot: data,
        }).catch(error => {
          if (!observationWarningShown) {
            observationWarningShown = true;
            context.ui.notify(error instanceof Error ? `Canopy observation unavailable: ${error.message}` : 'Canopy observation unavailable.', 'warning');
          }
        });
      });
    } catch {
      context.ui.notify('Canopy is unavailable. Run its one-time installer, or inspect the retained service log.', 'warning');
    }
  });
  omp.on('session_shutdown', async (_event, context) => {
    try {
      const installation = await boundInstallation();
      await controlRequest(installation.paths.socket, 'disconnect', {
        cwd: context.cwd,
        sessionId: context.sessionManager.getSessionId(),
        reason: 'OMP session ended.',
      });
    } catch {
      // The service may already be stopping.
    }
  });
}
