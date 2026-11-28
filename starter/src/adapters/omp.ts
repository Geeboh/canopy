import type { Capability } from '../contracts.ts';
/** Adapter boundary only. Do not guess host exports or intercept execution to manufacture telemetry. */
export function ompCapabilities(): Capability[] {
  return [
    { id: 'omp.live-task-state', state: 'unsupported', reason: 'No installed OMP/pi-tasks build has been inspected or connected.' },
    { id: 'omp.worker-observation', state: 'unsupported', reason: 'A version-tested worker adapter is required.' },
    { id: 'omp.commands', state: 'unsupported', reason: 'The commands in this starter are dashboard simulation contracts, not installed OMP commands.' },
  ];
}
export function createOmpAdapter() {
  return { capabilities: ompCapabilities(), connect: async () => ({ status: 'unsupported' as const, reason: 'Implement and qualify a version-specific host adapter before enabling live mode.' }) };
}
/** Proposed factory shape only; import the real installed ExtensionAPI during implementation. */
export default function proposedCanopyExtension(_host: unknown) {
  return { status: 'unsupported', reason: 'This file is a boundary sketch. It is not a registered OMP extension.' };
}
