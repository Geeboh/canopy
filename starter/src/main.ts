import { mkdir, chmod, open, readFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { EventJournal } from './journal.ts';
import { startServer } from './server.ts';

if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('This starter requires Node 24 or newer.');
const dataDirectory = process.env.CANOPY_DEMO_DATA_DIR
  ? path.resolve(process.env.CANOPY_DEMO_DATA_DIR)
  : path.resolve(process.env.XDG_STATE_HOME || path.join(homedir(), '.local', 'state'), 'canopy', 'demo');
await mkdir(dataDirectory, { recursive: true, mode: 0o700 });
await chmod(dataDirectory, 0o700);
const lockPath = path.join(dataDirectory, 'service.lock');
try {
  const previous = JSON.parse(await readFile(lockPath, 'utf8'));
  let running = true;
  try { process.kill(previous.pid, 0); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') running = false; }
  if (running) throw new Error('A Canopy demo service is already using this data directory. Open its existing dashboard.');
  await unlink(lockPath);
} catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
const lock = await open(lockPath, 'wx', 0o600);
await lock.writeFile(JSON.stringify({ pid: process.pid }));
await lock.close();
const journal = new EventJournal(path.join(dataDirectory, 'canopy-demo.sqlite'));
const requestedPort = Number(process.env.CANOPY_DEMO_PORT ?? 4317);
if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) throw new Error('CANOPY_DEMO_PORT must be a valid local port.');
try {
  const service = await startServer({ journal, port: requestedPort });
  console.log('\nCanopy starter — FIXTURE MODE. No live OMP or package lifecycle provider.');
  console.log('Open this one-use local owner link to complete setup in the dashboard:');
  console.log(await service.ownerLink());
  console.log('The link grants access to local directory browsing inside folders you approve.');
  console.log('No project files are changed. Press Ctrl+C to stop the demo.\n');
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await service.close();
    journal.close();
    await unlink(lockPath).catch(() => {});
  };
  process.on('SIGINT', () => { stop().then(() => process.exit(0)); });
  process.on('SIGTERM', () => { stop().then(() => process.exit(0)); });
} catch (error) {
  journal.close();
  await unlink(lockPath).catch(() => {});
  throw error;
}
