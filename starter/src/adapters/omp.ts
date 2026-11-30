import type { Capability } from '../contracts.ts';
export function ompCapabilities(commandsInstalled = false, workerObservationInstalled = false): Capability[] {
  const bridgeInstalled = commandsInstalled && workerObservationInstalled;
  return [
    { id: 'omp.live-task-state', state: commandsInstalled ? 'available' : 'unsupported', reason: commandsInstalled
      ? 'The installed OMP bridge forwards session-scoped pi-tasks state snapshots to the registered project.'
      : 'No global OMP registration is attached to this service.' },
    { id: 'omp.worker-observation', state: bridgeInstalled ? 'available' : 'unsupported', reason: bridgeInstalled
      ? 'The installed OMP bridge forwards agent lifecycle events as project-scoped runtime worker observations.'
      : 'The live OMP bridge has not registered its worker lifecycle handlers.' },
    { id: 'omp.commands', state: commandsInstalled ? 'available' : 'unsupported', reason: commandsInstalled
      ? 'The Canopy /wbs bridge is registered in the installation OMP profile.'
      : 'No global OMP registration is attached to this service.' },
  ];
}
