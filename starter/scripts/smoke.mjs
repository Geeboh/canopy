import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const dataDirectory = await mkdtemp(path.join(tmpdir(), 'canopy-build-smoke-'));
const installation = path.join(dataDirectory, 'package');
const stateHome = path.join(dataDirectory, 'state');
const projects = path.join(dataDirectory, 'projects');
await cp(path.join(root, 'dist'), installation, { recursive: true });
await mkdir(projects);
const manifest = JSON.parse(await readFile(path.join(installation, 'MANIFEST.json'), 'utf8'));
const packageManifest = JSON.parse(await readFile(path.join(installation, 'package.json'), 'utf8'));
assert.equal(packageManifest.private, undefined);
assert.deepEqual(packageManifest.omp.extensions, ['./starter/src/extension.js']);
const installer = await readFile(path.join(installation, 'install.sh'), 'utf8');
assert.match(installer, /install\|update/);
for (const entry of manifest.files) {
  const content = await readFile(path.join(installation, entry.path));
  assert.equal(content.length, entry.bytes);
  assert.equal(createHash('sha256').update(content).digest('hex'), entry.sha256);
}
const child = spawn(process.execPath, ['starter/src/main.js'], {
  cwd: installation,
  env: { ...process.env, XDG_STATE_HOME: stateHome, CANOPY_DEMO_DATA_DIR: '', CANOPY_DEMO_PORT: '0' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const exited = new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })));
let stderr = '';
child.stderr.on('data', chunk => { stderr += chunk; });
let verified = false;
try {
  const bootstrapUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Compiled service did not become ready.')), 5000);
    let output = '';
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+\/\?bootstrap=[a-f0-9]+/);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`Compiled service exited ${code}: ${stderr}`)); });
  });
  const origin = new URL(bootstrapUrl).origin;
  assert.equal((await fetch(origin + '/api/v1/snapshot')).status, 401);
  const bootstrap = await fetch(bootstrapUrl, { redirect: 'manual' });
  assert.equal(bootstrap.status, 303);
  const cookie = bootstrap.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie, 'Owner bootstrap must issue a session cookie.');
  assert.equal((await fetch(bootstrapUrl, { redirect: 'manual' })).status, 403);
  for (const [route, contentType] of [
    ['/', 'text/html'],
    ['/app.js', 'text/javascript'],
    ['/styles.css', 'text/css'],
    ['/reference', 'text/html'],
  ]) {
    const response = await fetch(origin + route, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200, `Packaged asset ${route} must be served.`);
    assert.ok(response.headers.get('content-type')?.startsWith(contentType));
  }
  const response = await fetch(origin + '/api/v1/snapshot', { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.equal(snapshot.setup.state, 'not-configured');
  assert.equal(snapshot.mode, 'fixture');
  assert.equal(snapshot.liveOmpConnected, false);
  assert.ok(snapshot.projects.every(project => project.sourceMode === 'fixture'));
  const approved = await fetch(origin + '/api/v1/setup/roots', {
    method: 'POST',
    headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Canopy-Client': 'dashboard' },
    body: JSON.stringify({ absolutePath: projects, label: 'Smoke projects' }),
  });
  assert.equal(approved.status, 200);
  verified = true;
} finally {
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), 2000);
  await exited;
  clearTimeout(timer);
  if (verified) {
    const database = new DatabaseSync(path.join(stateHome, 'canopy', 'demo', 'canopy-demo.sqlite'), { readOnly: true });
    try {
      const saved = JSON.parse(database.prepare("SELECT value FROM metadata WHERE key = 'snapshot'").get().value);
      assert.equal(saved.roots[0].canonicalPath, projects);
    } finally { database.close(); }
    console.log('Compiled package smoke passed: manifest hashes, relocated assets, one-use authentication, reference page and state retained outside build output.');
  }
  await rm(dataDirectory, { recursive: true, force: true });
}
