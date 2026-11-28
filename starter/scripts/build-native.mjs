import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export async function buildNative() {
  if (process.platform !== 'linux' || process.arch !== 'x64') throw new Error('The rooted filesystem helper currently supports Linux x64.');
  const root = fileURLToPath(new URL('../', import.meta.url));
  const result = Promise.withResolvers();
  const compiler = spawn('cc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', '-o', path.join(root, 'native/rooted'), path.join(root, 'native/rooted.c')], { stdio: 'inherit' });
  compiler.once('error', result.reject);
  compiler.once('close', code => code === 0 ? result.resolve() : result.reject(new Error(`Native helper compilation failed with exit code ${code}.`)));
  await result.promise;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildNative();
