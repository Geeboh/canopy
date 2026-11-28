import type { Capability } from '../contracts.ts';
export function ompCapabilities(commandsInstalled = false): Capability[] {
  return [
    { id: 'omp.live-task-state', state: 'unsupported', reason: 'Authoritative task ingestion is not connected in this milestone.' },
    { id: 'omp.worker-observation', state: 'unsupported', reason: 'Runtime worker observations have not been connected.' },
    { id: 'omp.commands', state: commandsInstalled ? 'available' : 'unsupported', reason: commandsInstalled
      ? 'The Canopy /wbs bridge is registered in the installation OMP profile.'
      : 'No global OMP registration is attached to this service.' },
  ];
}
