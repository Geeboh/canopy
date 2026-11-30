import { createHash } from 'node:crypto';
import type { Capability, WorkerUsageObservation } from '../contracts.ts';

function tokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function parseOmpMessageUsage(event: unknown, sessionId: string, observedAt = new Date().toISOString()): WorkerUsageObservation | null {
  if (!event || typeof event !== 'object' || Array.isArray(event) || !('message' in event)) return null;
  const message = event.message;
  if (!message || typeof message !== 'object' || Array.isArray(message) || !('role' in message) || message.role !== 'assistant') return null;
  if (!('usage' in message) || !message.usage || typeof message.usage !== 'object' || Array.isArray(message.usage)) return null;
  const usage = message.usage;
  const tokensIn = 'input' in usage ? tokenCount(usage.input) : null;
  const tokensOut = 'output' in usage ? tokenCount(usage.output) : null;
  const messageTimestamp = 'timestamp' in message ? message.timestamp : null;
  if (tokensIn === null || tokensOut === null || typeof sessionId !== 'string' || sessionId.length === 0
    || typeof messageTimestamp !== 'number' || !Number.isSafeInteger(messageTimestamp) || messageTimestamp < 0 || messageTimestamp > 8_640_000_000_000_000) return null;
  const responseId = 'responseId' in message && typeof message.responseId === 'string' && message.responseId.length > 0 ? message.responseId : `timestamp:${messageTimestamp}`;
  const duration = 'duration' in message ? tokenCount(message.duration) ?? 0 : 0;
  const endTimestamp = messageTimestamp + duration;
  if (!Number.isSafeInteger(endTimestamp) || endTimestamp > 8_640_000_000_000_000) return null;
  const periodStart = new Date(messageTimestamp).toISOString();
  const periodEnd = new Date(endTimestamp).toISOString();
  return {
    receiptId: `omp:usage:${createHash('sha256').update(`${sessionId}\0${responseId}`).digest('hex')}`,
    sourceId: `omp:session:${sessionId}`,
    observedAt,
    periodStart,
    periodEnd,
    tokensIn,
    tokensOut,
    cost: null,
    currency: null,
    coverage: 'partial',
  };
}

export function ompCapabilities(commandsInstalled = false, workerObservationInstalled = false, usageObservationInstalled = false): Capability[] {
  const bridgeInstalled = commandsInstalled && workerObservationInstalled;
  const usageBridgeInstalled = bridgeInstalled && usageObservationInstalled;
  return [
    { id: 'omp.live-task-state', state: commandsInstalled ? 'available' : 'unsupported', reason: commandsInstalled
      ? 'The installed OMP bridge forwards session-scoped pi-tasks state snapshots to the registered project.'
      : 'No global OMP registration is attached to this service.' },
    { id: 'omp.worker-observation', state: bridgeInstalled ? 'available' : 'unsupported', reason: bridgeInstalled
      ? 'The installed OMP bridge forwards agent lifecycle events as project-scoped runtime worker observations.'
      : 'The live OMP bridge has not registered its worker lifecycle handlers.' },
    { id: 'omp.usage-observation', state: usageBridgeInstalled ? 'available' : 'unsupported', reason: usageBridgeInstalled
      ? 'The installed OMP bridge forwards validated assistant message token usage to the current runtime worker.'
      : 'The live OMP bridge has not registered its message usage handler.' },
    { id: 'omp.commands', state: commandsInstalled ? 'available' : 'unsupported', reason: commandsInstalled
      ? 'The Canopy /wbs bridge is registered in the installation OMP profile.'
      : 'No global OMP registration is attached to this service.' },
  ];
}
