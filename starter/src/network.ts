import { networkInterfaces } from 'node:os';
import { createHash, randomUUID, X509Certificate } from 'node:crypto';
import { chmod, lstat, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';
import { createSecureContext } from 'node:tls';
import path from 'node:path';
import { isIPv4 } from 'node:net';
import { invariant } from './contracts.ts';

const execute = promisify(execFileCallback);

export type TlsIdentitySource = 'managed' | 'manual';

export interface TlsIdentity {
  protocol: 'https';
  source: TlsIdentitySource;
  certPath: string;
  keyPath: string;
  certSha256: string;
}


export interface LoopbackNetwork {
  mode: 'loopback';
  bindAddress: '127.0.0.1';
  port: number;
  tls: null;
}

export interface LanFixedNetwork {
  mode: 'lan-fixed';
  bindAddress: string;
  port: number;
  tls: TlsIdentity;
}

export type DashboardNetwork = LoopbackNetwork | LanFixedNetwork;

export const loopbackNetwork = (port = 0): LoopbackNetwork => ({ mode: 'loopback', bindAddress: '127.0.0.1', port, tls: null });

export function validPort(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 65535;
}

export function isCanonicalIPv4(value: unknown): value is string {
  if (typeof value !== 'string' || !isIPv4(value)) return false;
  const parts = value.split('.');
  return parts.length === 4 && parts.every(part => String(Number(part)) === part && Number(part) >= 0 && Number(part) <= 255);
}

export function isPrivateIPv4(value: unknown): value is string {
  if (!isCanonicalIPv4(value)) return false;
  const [first, second] = value.split('.').map(Number);
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
}

export function privateIPv4Addresses(): string[] {
  const addresses = new Set<string>();
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (!entry.internal && entry.family === 'IPv4' && isPrivateIPv4(entry.address)) addresses.add(entry.address);
    }
  }
  return [...addresses].sort();
}
export function selectPrivateIPv4(requested?: string, available = privateIPv4Addresses()): string {
  const selected = requested ?? [...available].filter(isPrivateIPv4).sort()[0];
  invariant(typeof selected === 'string' && isPrivateIPv4(selected) && available.includes(selected), 'no_private_ipv4', 'No private IPv4 address is available for automatic LAN setup. Use --loopback or connect a private IPv4 interface.');
  return selected;
}

export async function validateLanBindAddress(address: string, available = privateIPv4Addresses()): Promise<string> {
  invariant(isPrivateIPv4(address), 'invalid_bind_address', 'LAN bind address must be a private IPv4 address, not a wildcard, loopback, public, multicast, or link-local address.');
  invariant(available.includes(address), 'bind_address_unavailable', `LAN bind address ${address} is not assigned to a current non-loopback private interface.`);
  return address;
}

function absoluteInput(value: string, label: string): string {
  invariant(typeof value === 'string' && path.isAbsolute(value) && !/[\u0000-\u001f\u007f]/.test(value), 'invalid_tls_path', `${label} must be an absolute path without control characters.`);
  return path.resolve(value);
}

async function ownerReadableFile(filename: string, label: string, privateOnly: boolean): Promise<void> {
  let info;
  try { info = await lstat(filename); } catch { throw new Error(`${label} is unavailable.`); }
  invariant(info.isFile() && !info.isSymbolicLink() && info.uid === process.getuid?.() && (info.mode & 0o400) !== 0 && (!privateOnly || (info.mode & 0o077) === 0), 'invalid_tls_file', `${label} must be an owner-readable regular file.`);
}

export async function validateTlsIdentity(certPathInput: string, keyPathInput: string, bindAddress: string, expectedSha256?: string, source: TlsIdentitySource = 'manual'): Promise<TlsIdentity> {
  const certPath = absoluteInput(certPathInput, 'TLS certificate path');
  const keyPath = absoluteInput(keyPathInput, 'TLS private-key path');
  await ownerReadableFile(certPath, 'TLS certificate', false);
  await ownerReadableFile(keyPath, 'TLS private key', true);
  let certificateBytes: Buffer;
  let keyBytes: Buffer;
  try {
    [certificateBytes, keyBytes] = await Promise.all([readFile(certPath), readFile(keyPath)]);
    const certificate = new X509Certificate(certificateBytes);
    invariant(isPrivateIPv4(bindAddress) && certificate.checkIP(bindAddress) !== undefined, 'certificate_san_mismatch', `TLS certificate SAN must contain ${bindAddress}.`);
    createSecureContext({ cert: certificateBytes, key: keyBytes });
  } catch (error) {
    if (error instanceof Error && 'code' in error) throw error;
    if (error instanceof Error && error.message.includes('TLS certificate SAN')) throw error;
    throw new Error('TLS certificate and private key are not a matching usable identity.');
  }
  const certSha256 = createHash('sha256').update(certificateBytes).digest('hex');
  invariant(expectedSha256 === undefined || expectedSha256 === certSha256, 'certificate_changed', 'The configured TLS certificate digest does not match the installation record.');
  return { protocol: 'https', source, certPath, keyPath, certSha256 };
}

export async function generateManagedTlsIdentity(stateDirectory: string, bindAddress: string): Promise<TlsIdentity> {
  invariant(path.isAbsolute(stateDirectory) && !/[\u0000-\u001f\u007f]/.test(stateDirectory), 'invalid_installation_path', 'Canopy state directory must be an absolute path without control characters.');
  invariant(isPrivateIPv4(bindAddress), 'invalid_bind_address', 'LAN bind address must be a private IPv4 address.');
  await mkdir(stateDirectory, { recursive: true, mode: 0o700 });
  const info = await lstat(stateDirectory);
  invariant(info.isDirectory() && !info.isSymbolicLink() && info.uid === process.getuid?.() && (info.mode & 0o077) === 0, 'unsafe_installation_directory', 'Canopy requires an owner-only application directory.', 409);
  const identityId = randomUUID();
  const certPath = path.join(stateDirectory, `canopy-lan-${identityId}.crt`);
  const keyPath = path.join(stateDirectory, `canopy-lan-${identityId}.key`);
  const certTemporary = `${certPath}.tmp`;
  const keyTemporary = `${keyPath}.tmp`;
  try {
    await execute('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyTemporary, '-out', certTemporary, '-days', '825', '-subj', `/CN=${bindAddress}`, '-addext', `subjectAltName=IP:${bindAddress}`], { timeout: 30_000, maxBuffer: 131_072 });
    await chmod(keyTemporary, 0o600);
    await chmod(certTemporary, 0o644);
    await validateTlsIdentity(certTemporary, keyTemporary, bindAddress);
    await rename(certTemporary, certPath);
    await rename(keyTemporary, keyPath);
    return { ...(await validateTlsIdentity(certPath, keyPath, bindAddress)), source: 'managed', certPath, keyPath };
  } catch (error) {
    await Promise.allSettled([rm(certTemporary, { force: true }), rm(keyTemporary, { force: true }), rm(certPath, { force: true }), rm(keyPath, { force: true })]);
    if (error instanceof Error && error.name === 'DomainError') throw error;
    if (error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error('Canopy automatic LAN setup requires openssl. Install openssl or use --loopback.');
    throw new Error('Canopy could not generate a valid HTTPS identity with openssl.');
  }
}

export function networkHost(network: DashboardNetwork, port = network.port): string {
  return `${network.bindAddress}:${port}`;
}

export function networkOrigin(network: DashboardNetwork, port = network.port): string {
  return `${network.mode === 'lan-fixed' ? 'https' : 'http'}://${networkHost(network, port)}`;
}

export function networkEqual(left: DashboardNetwork, right: DashboardNetwork): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function validateNetworkShape(value: unknown): DashboardNetwork {
  invariant(!!value && typeof value === 'object' && !Array.isArray(value), 'invalid_installation', 'Installation network configuration is invalid.', 409);
  const network = value as Record<string, unknown>;
  const port = network.port;
  invariant(validPort(port), 'invalid_installation', 'Invalid dashboard port.', 409);
  if (network.mode === 'loopback') {
    invariant(network.bindAddress === '127.0.0.1' && network.tls === null, 'invalid_installation', 'Loopback network configuration is invalid.', 409);
    return loopbackNetwork(port);
  }
  const bindAddress = network.bindAddress;
  invariant(network.mode === 'lan-fixed' && isPrivateIPv4(bindAddress), 'invalid_installation', 'LAN network configuration is invalid.', 409);
  const tls = network.tls;
  invariant(!!tls && typeof tls === 'object' && !Array.isArray(tls), 'invalid_installation', 'LAN TLS configuration is invalid.', 409);
  const tlsRecord = tls as Record<string, unknown>;
  const source = tlsRecord.source === undefined ? 'manual' : tlsRecord.source;
  invariant(source === 'managed' || source === 'manual', 'invalid_installation', 'LAN TLS source is invalid.', 409);
  invariant(tlsRecord.protocol === 'https' && typeof tlsRecord.certPath === 'string' && path.isAbsolute(tlsRecord.certPath) && typeof tlsRecord.keyPath === 'string' && path.isAbsolute(tlsRecord.keyPath) && typeof tlsRecord.certSha256 === 'string' && /^[0-9a-f]{64}$/.test(tlsRecord.certSha256), 'invalid_installation', 'LAN TLS configuration is invalid.', 409);
  return { mode: 'lan-fixed', bindAddress, port, tls: { protocol: 'https', source, certPath: tlsRecord.certPath, keyPath: tlsRecord.keyPath, certSha256: tlsRecord.certSha256 } };
}

export function validateServiceOrigin(origin: string, network: DashboardNetwork): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '' || parsed.username || parsed.password) return false;
    if (parsed.protocol !== (network.mode === 'lan-fixed' ? 'https:' : 'http:')) return false;
    if (parsed.hostname !== network.bindAddress) return false;
    if (network.port !== 0 && parsed.port !== String(network.port)) return false;
    return parsed.port.length > 0;
  } catch { return false; }
}
