#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { install, installLocked, stageRelease } from './installation.ts';
import { ensureService, controlRequest } from './control-client.ts';
import { readInstallation } from './installation-paths.ts';

const execute = promisify(execFile);
async function launch(result: Record<string, unknown>) {
  if (typeof result.url !== 'string') throw new Error('Canopy did not return an owner link.');
  if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
    try { await execute('xdg-open', [result.url], { timeout: 5000, maxBuffer: 4096 }); } catch { /* Headless hosts use the one-use link printed below. */ }
  }
  console.log(`Open this one-use Canopy owner link: ${result.url}`);
}
try {
  const [action = 'open', option, ...extra] = process.argv.slice(2);
  if (extra.length) throw new Error('Unexpected Canopy arguments.');
  switch (action) {
    case 'install-locked':
      if (option !== 'systemd' && option !== 'direct') throw new Error('Invalid installation supervision.');
      console.log(JSON.stringify(await installLocked(option)));
      break;
    case 'install':
      if (option !== undefined && option !== '--direct') throw new Error('Use canopy install. --direct is for isolated development only.');
      await launch(await install(option === '--direct' ? 'direct' : 'systemd'));
      break;
    case 'open': {
      if (option !== undefined) throw new Error('Use canopy open without project-local configuration.');
      const record = await readInstallation();
      await ensureService(record);
      await launch(await controlRequest(record.paths.socket, 'owner-link'));
      break;
    }
    case 'stage-release':
      if (typeof option !== 'string' || extra.length) throw new Error('Use canopy stage-release /absolute/path/to/compiled-release.');
      console.log(JSON.stringify(await stageRelease(option)));
      break;
    case 'status':
      if (option !== undefined) throw new Error('Use canopy status without arguments.');
      console.log(JSON.stringify(await ensureService(), null, 2));
      break;
    default: throw new Error('Use canopy install, canopy open, or canopy status. Normal setup and management use the dashboard.');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
