import { chmod, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildNative } from './build-native.mjs';

const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const dist = path.join(root, 'dist');
const compiler = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
const assets = [
  ['web/index.html', 'web/index.html'],
  ['web/app.js', 'web/app.js'],
  ['web/styles.css', 'web/styles.css'],
  ['fixtures/import-example/README.md', 'fixtures/import-example/README.md'],
  ['../design/canopy-concept.html', '../design/canopy-concept.html'],
  ['native/rooted', 'native/rooted'],
];

await rm(dist, { recursive: true, force: true });
await buildNative();
await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [compiler, '-p', 'tsconfig.build.json'], { cwd: root, stdio: 'inherit' });
  child.once('error', reject);
  child.once('close', code => code === 0 ? resolve() : reject(new Error(`TypeScript build failed with exit code ${code ?? 'unknown'}.`)));
});
await chmod(path.join(dist, 'starter/src/cli.js'), 0o755);
await Promise.all(assets.map(async ([source, destination]) => {
  const target = path.join(dist, 'starter', destination);
  await mkdir(path.dirname(target), { recursive: true });
  await cp(path.join(root, source), target);
}));
const sourcePackage = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const omp = { ...sourcePackage.omp, extensions: ['./starter/src/extension.js'] };
await writeFile(path.join(dist, 'package.json'), JSON.stringify({
  name: sourcePackage.name, version: sourcePackage.version, description: sourcePackage.description,
  type: 'module', engines: sourcePackage.engines, bin: { canopy: 'starter/src/cli.js' }, omp,
  scripts: { start: 'node starter/src/main.js' },
}, null, 2) + '\n');
const installer = (await readFile(path.join(root, 'scripts/release-installer.sh'), 'utf8')).replaceAll('__VERSION__', sourcePackage.version);
await writeFile(path.join(dist, 'install.sh'), installer, { mode: 0o755 });
const files = [];
async function inventory(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) await inventory(filename);
    else if (entry.isFile()) {
      const content = await readFile(filename);
      files.push({ path: path.relative(dist, filename), bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') });
    }
  }
}
await inventory(dist);
files.sort((a, b) => a.path.localeCompare(b.path));
await writeFile(path.join(dist, 'MANIFEST.json'), JSON.stringify({
  package: sourcePackage.name, version: sourcePackage.version, status: 'development-milestone',
  verification: { staticTypecheck: true, runtimeTests: 'Run npm run smoke against this build.' },
  files,
}, null, 2) + '\n');
