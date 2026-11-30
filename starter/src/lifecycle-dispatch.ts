import { spawn } from 'node:child_process';
import path from 'node:path';
import type { InstallationRecord } from './installation-paths.ts';

export async function spawnLifecycleRunner(record: InstallationRecord, operationId: string) {
  const child = spawn('/usr/bin/flock', ['--no-fork', '--nonblock', '--conflict-exit-code', '74', path.join(record.paths.state, 'lifecycle-runner.lock'), record.node, path.join(record.release, 'starter/src/lifecycle-runner.js'), operationId], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, CANOPY_STATE_DIR: record.paths.state },
  });
  const started = Promise.withResolvers<void>();
  child.once('spawn', started.resolve);
  child.once('error', started.reject);
  await started.promise;
  child.unref();
}
