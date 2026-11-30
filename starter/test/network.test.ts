import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile as execFileCallback } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import path from 'node:path';
import https from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import { EventJournal } from '../src/journal.ts';
import { OwnerAuth } from '../src/auth.ts';
import { startServer } from '../src/server.ts';
import { generateManagedTlsIdentity, privateIPv4Addresses, selectPrivateIPv4, validateLanBindAddress, validateServiceOrigin, validateTlsIdentity, type DashboardNetwork } from '../src/network.ts';
import { readInstallation } from '../src/installation-paths.ts';

const execFile = promisify(execFileCallback);

function request(url: string, options: https.RequestOptions = {}, body?: string): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  const { promise, resolve, reject } = Promise.withResolvers<{ status: number; headers: IncomingHttpHeaders; body: string }>();
  const req = https.request(url, { rejectUnauthorized: false, ...options }, response => {
    const chunks: Buffer[] = [];
    response.on('data', chunk => chunks.push(chunk));
    response.on('error', reject);
    response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') }));
  });
  req.on('error', reject);
  if (body !== undefined) req.write(body);
  req.end();
  return promise;
}

async function certificate(directory: string, address: string) {
  const certPath = path.join(directory, 'canopy.crt');
  const keyPath = path.join(directory, 'canopy.key');
  await execFile('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPath, '-out', certPath, '-days', '1', '-subj', `/CN=${address}`, '-addext', `subjectAltName=IP:${address}`]);
  return validateTlsIdentity(certPath, keyPath, address);
}

test('automatic LAN selection generates owner-only managed identity and supports reuse validation', async t => {
  assert.equal(selectPrivateIPv4(undefined, ['192.168.1.20', '10.0.0.4']), '10.0.0.4');
  assert.throws(() => selectPrivateIPv4(undefined, []), error => error instanceof Error && 'code' in error && error.code === 'no_private_ipv4');
  const root = await mkdtemp(path.join('/tmp', 'canopy-managed-tls-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const address = '192.168.1.20';
  const first = await generateManagedTlsIdentity(root, address);
  assert.equal(first.source, 'managed');
  assert.equal((await lstat(first.keyPath)).mode & 0o777, 0o600);
  assert.equal(new X509Certificate(await readFile(first.certPath)).checkIP(address), address);
  const reused = await validateTlsIdentity(first.certPath, first.keyPath, address, first.certSha256, first.source);
  assert.deepEqual(reused, first);
  const rotated = await generateManagedTlsIdentity(root, address);
  assert.notEqual(rotated.certPath, first.certPath);
  assert.notEqual(rotated.certSha256, first.certSha256);
});

test('schema v1 migration keeps loopback and retained authentication data', async t => {
  const root = await mkdtemp(path.join('/tmp', 'canopy-migration-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const state = path.join(root, 'state');
  const paths = { state, assets: path.join(root, 'canopy'), unit: path.join(root, 'config/systemd/user/canopy.service'), socket: path.join(state, 'control.sock') };
  await mkdir(state, { recursive: true });
  const auth = Buffer.from('{"schemaVersion":1,"installationId":"retained"}\n');
  await writeFile(path.join(state, 'installation.json'), JSON.stringify({ schemaVersion: 1, id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', version: '0.5.12', revision: 4, port: 4321, paths, node: process.execPath, omp: '/bin/false', ompEnvironment: {}, release: path.join(root, 'release'), bridge: path.join(root, 'bridge'), supervision: 'direct', installedAt: '2026-11-30T00:00:00.000Z' }) + '\n');
  await writeFile(path.join(state, 'owner-auth.json'), auth);
  await writeFile(path.join(state, 'canopy.sqlite'), 'retained database');
  const record = await readInstallation(paths);
  assert.equal(record.schemaVersion, 2);
  assert.deepEqual(record.network, { mode: 'loopback', bindAddress: '127.0.0.1', port: 4321, tls: null });
  assert.equal('port' in record, false);
  assert.equal((await readFile(path.join(state, 'owner-auth.json'))).toString(), auth.toString());
  assert.equal((await readFile(path.join(state, 'canopy.sqlite'))).toString(), 'retained database');
  assert.equal((await readdir(state)).filter(name => name.startsWith('installation.v1-')).length, 1);
});

test('private LAN validation rejects wildcard and public addresses', async () => {
  assert.equal((await validateLanBindAddress('192.168.1.20', ['192.168.1.20'])), '192.168.1.20');
  await assert.rejects(validateLanBindAddress('0.0.0.0', ['0.0.0.0']), { code: 'invalid_bind_address' });
  await assert.rejects(validateLanBindAddress('8.8.8.8', ['8.8.8.8']), { code: 'invalid_bind_address' });
  assert.equal(validateServiceOrigin('http://127.0.0.1:4317', { mode: 'loopback', bindAddress: '127.0.0.1', port: 0, tls: null }), true);
  assert.equal(validateServiceOrigin('http://127.0.0.1:4317', { mode: 'loopback', bindAddress: '127.0.0.1', port: 4317, tls: null }), true);
});

test('LAN HTTPS owner pairing and exact Host/Origin checks', async t => {
  const address = privateIPv4Addresses()[0];
  if (!address) { t.skip('No current private IPv4 interface is available.'); return; }
  const root = await mkdtemp(path.join('/tmp', 'canopy-lan-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const manual = await certificate(root, address);
  assert.equal(manual.source, 'manual');
  const identity = await generateManagedTlsIdentity(root, address);
  const network: DashboardNetwork = { mode: 'lan-fixed', bindAddress: address, port: 0, tls: identity };
  const journal = new EventJournal();
  const auth = await OwnerAuth.open(root);
  const service = await startServer({ journal, auth, mode: 'fixture', network });
  t.after(async () => { await service.close(); journal.close(); });
  const diagnostics = await service.ownerLinks();
  assert.equal(diagnostics.certSha256, identity.certSha256);
  assert.equal(diagnostics.certPath, identity.certPath);
  assert.equal(diagnostics.certSource, 'managed');
  assert.match(service.origin, new RegExp(`^https://${address.replaceAll('.', '\\.')}:\\d+$`));
  assert.equal(service.network.mode, 'lan-fixed');
  const ownerUrl = await service.ownerLink();
  const pairing = await request(ownerUrl);
  assert.equal(pairing.status, 303);
  assert.match(String(pairing.headers['set-cookie']?.[0]), /; Secure/);
  const cookie = String(pairing.headers['set-cookie']?.[0]).split(';')[0];
  const base = new URL(service.origin);
  const snapshot = await request(`${service.origin}/api/v1/snapshot`, { headers: { Cookie: cookie } });
  assert.equal(snapshot.status, 200);
  const wrongHost = await request(`${service.origin}/api/v1/snapshot`, { headers: { Host: `attacker.example:${base.port}`, Cookie: cookie } });
  assert.equal(wrongHost.status, 403);
  const wrongOrigin = await request(`${service.origin}/api/v1/snapshot`, { headers: { Cookie: cookie, Origin: 'https://attacker.example' } });
  assert.equal(wrongOrigin.status, 403);
  const missingMutationOrigin = await request(`${service.origin}/api/v1/fixture/advance`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Canopy-Client': 'dashboard' } }, '{}');
  assert.equal(missingMutationOrigin.status, 403);
  const mutation = await request(`${service.origin}/api/v1/fixture/advance`, { method: 'POST', headers: { Cookie: cookie, Origin: service.origin, 'Content-Type': 'application/json', 'X-Canopy-Client': 'dashboard', 'X-Forwarded-For': '8.8.8.8' } }, '{}');
  assert.equal(mutation.status, 200);
  assert.equal((await request(ownerUrl)).status, 401);
});
