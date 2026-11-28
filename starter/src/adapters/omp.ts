import type { Capability } from '../contracts.ts';
export function ompCapabilities(commandsInstalled = false): Capability[] {
  return [
    { id: 'omp.live-task-state', state: commandsInstalled ? 'available' : 'unsupported', reason: commandsInstalled
      ? 'The installed OMP bridge forwards session-scoped pi-tasks state snapshots to the registered project.'
      : 'No global OMP registration is attached to this service.' },
    { id: 'omp.worker-observation', state: 'unsupported', reason: 'Runtime worker observations are not connected.' },
    { id: 'omp.commands', state: commandsInstalled ? 'available' : 'unsupported', reason: commandsInstalled
      ? 'The Canopy /wbs bridge is registered in the installation OMP profile.'
      : 'No global OMP registration is attached to this service.' },
  ];
}
