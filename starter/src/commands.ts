import { invariant, DomainError, type Project, type Worker, type Capability, type DomainEvent } from './contracts.ts';
import { rollup, readyItems, isVerified, prerequisiteSatisfied, projectSummary } from './progress.ts';

export const COMMANDS = [
  { name: 'wbs', invocation: '/wbs', description: 'Open the portfolio or current project.', readOnly: true },
  { name: 'tree', invocation: '/wbs tree <id>', description: 'Read a WBS subtree.', readOnly: true },
  { name: 'why', invocation: '/wbs why <id>', description: 'Explain incomplete work and evidence gaps.', readOnly: true },
  { name: 'next', invocation: '/wbs next', description: 'Recommend ready work; never starts a worker.', readOnly: true },
  { name: 'workers', invocation: '/wbs workers', description: 'Show observed worker records.', readOnly: true },
  { name: 'changes', invocation: '/wbs changes', description: 'Read recent journal changes.', readOnly: true },
  { name: 'doctor', invocation: '/wbs doctor', description: 'Diagnose capabilities and source coverage.', readOnly: true },
] as const;
export type CommandName = typeof COMMANDS[number]['name'] | 'fix';
interface Context { mode?: 'fixture' | 'live'; projects: Project[]; workers: Worker[]; capabilities: Capability[]; recentEvents: DomainEvent[] }
const unavailableSourceStates = new Set(['stale', 'disconnected', 'error', 'unknown', 'unobserved']);

export function executeCommand(context: Context, name: CommandName, input: Record<string, unknown> = {}) {
  const projectId = typeof input.projectId === 'string' ? input.projectId : undefined;
  invariant(name !== 'tree' && name !== 'why' || projectId !== undefined && projectId.length > 0,
    'project_required', 'tree and why require an explicit projectId.');
  const projects = projectId !== undefined ? context.projects.filter(project => project.id === projectId) : context.projects;
  if (projectId !== undefined) invariant(projects.length, 'missing_project', 'Project not found.', 404);
  const items = projects.flatMap(project => project.items);
  const matches = typeof input.itemId === 'string'
    ? items.filter(item => item.id === input.itemId || item.displayId === input.itemId)
    : [];
  if (['tree', 'why'].includes(name)) invariant(matches.length === 1, 'ambiguous_item', 'Choose one project and an unambiguous item ID.');
  const item = matches[0];
  const result = (() => {
    switch (name) {
      case 'wbs': return { navigation: projectId ? `/project/${encodeURIComponent(projectId)}` : '/', projects: projects.map(projectSummary) };
      case 'tree': {
        const project = projects.find(candidate => candidate.id === item.projectId)!;
        const descendants = new Set([item.id]);
        let changed = true;
        while (changed) {
          changed = false;
          for (const child of project.items) {
            if (child.parentId && descendants.has(child.parentId) && !descendants.has(child.id)) {
              descendants.add(child.id);
              changed = true;
            }
          }
        }
        return { items: project.items.filter(candidate => descendants.has(candidate.id)), progress: rollup(project.items, item.id) };
      }
      case 'why': {
        const project = projects.find(candidate => candidate.id === item.projectId)!;
        const progress = rollup(project.items, item.id);
        const summary = projectSummary(project);
        const acceptance = item.acceptance;
        const reasons: string[] = [];
        if (item.decomposition !== 'defined') reasons.push('Scope needs decomposition.');
        if (item.observation === 'unobserved') reasons.push('No source observation is available.');
        if (summary.observation.state !== 'fixture' && summary.observation.state !== 'current') {
          reasons.push(`Source observation is ${summary.observation.state}; work data is not current.`);
        }
        if (progress.definedLeaves > progress.verifiedLeaves) {
          reasons.push(`${progress.definedLeaves - progress.verifiedLeaves} defined leaf work items are not verified complete.`);
        }
        if (progress.scopeGaps) reasons.push(`${progress.scopeGaps} scope gap(s) remain in this subtree.`);
        if (progress.unobservedItems) reasons.push(`${progress.unobservedItems} work item(s) have no observation.`);
        if (progress.acceptedComplete === null) reasons.push('Accepted completion is unknown: an authoritative gate or current source observation is missing.');
        if (progress.acceptedComplete === false) reasons.push('Accepted completion is false: a required gate, descendant, or scope condition is incomplete.');
        if (acceptance && acceptance.revision !== item.revision) reasons.push('Acceptance fact is stale for the current work revision.');
        else if (acceptance?.state === 'unknown') reasons.push('Authoritative acceptance is unknown; legacy verification is not used.');
        else if (acceptance?.state === 'failed') reasons.push('Authoritative acceptance failed.');
        else if (item.status === 'done' && !isVerified(item)) reasons.push('Completion lacks current passing evidence.');
        if (item.status === 'cancelled') reasons.push('This work item is cancelled and excluded from active scope.');
        for (const dependencyId of item.dependsOn ?? []) {
          if (!prerequisiteSatisfied(project.items, dependencyId)) reasons.push(`Dependency ${dependencyId} is not verified complete.`);
        }
        return { itemId: item.id, status: item.status, blocker: item.blocker ?? null, progress, reasons };
      }
      case 'next': {
        const recommendations: { projectId: string; itemId: string; title: string }[] = [];
        const unobservedProjectIds: string[] = [];
        const sourceGaps: { projectId: string; itemId?: string; state: string; reason: string }[] = [];
        const explanations: string[] = [];
        for (const project of projects) {
          let summary: { observation: { state: string; reason: string }; progress: unknown };
          try {
            summary = projectSummary(project);
          } catch (error) {
            if (!(error instanceof DomainError)) throw error;
            sourceGaps.push({ projectId: project.id, state: 'error', reason: error.message });
            explanations.push(`${project.name}: ${error.message}`);
            continue;
          }
          const state = summary.observation.state;
          if (state === 'unobserved') {
            unobservedProjectIds.push(project.id);
            sourceGaps.push({ projectId: project.id, state, reason: summary.observation.reason });
            explanations.push(`${project.name}: no authoritative source observation is available.`);
            continue;
          }
          if (state !== 'fixture' && state !== 'current') {
            sourceGaps.push({ projectId: project.id, state, reason: summary.observation.reason });
            explanations.push(`${project.name}: source is ${state}; next work is withheld.`);
            continue;
          }
          for (const candidate of project.items) {
            const candidateState = candidate.sourceStatus?.trim().toLowerCase();
            if (candidate.observation === 'unobserved' || (candidateState && unavailableSourceStates.has(candidateState))) {
              sourceGaps.push({
                projectId: project.id,
                itemId: candidate.id,
                state: candidateState ?? 'unobserved',
                reason: 'Work item observation is not current.',
              });
            }
          }
          try {
            for (const candidate of readyItems(project.items)) {
              recommendations.push({ projectId: candidate.projectId, itemId: candidate.id, title: candidate.title });
            }
          } catch (error) {
            if (!(error instanceof DomainError)) throw error;
            explanations.push(`${project.name}: ${error.message}`);
            continue;
          }
          if (!project.items.some(candidate => candidate.observation === 'unobserved'
            || unavailableSourceStates.has(candidate.sourceStatus?.trim().toLowerCase() ?? ''))) {
            if (!recommendations.some(candidate => candidate.projectId === project.id)) {
              explanations.push(`${project.name}: no current, unblocked, dependency-ready work.`);
            }
          }
        }
        return {
          recommendations,
          unobservedProjectIds,
          sourceGaps,
          sourceGapProjectIds: [...new Set(sourceGaps.map(gap => gap.projectId))],
          explanations,
          dispatched: false,
        };
      }
      case 'workers': {
        const workers = context.workers.filter(worker => projects.some(project => project.id === worker.projectId));
        const observed = context.mode === 'live' && workers.some(worker => worker.source === 'observed');
        return { workers, unobservedProjectIds: projects.filter(project => project.sourceMode === 'unobserved').map(project => project.id), dataSource: observed ? 'observed' : context.mode === 'live' ? 'unavailable' : 'fixture', live: observed };
      }
      case 'changes': return { events: projectId ? context.recentEvents.filter(event => event.projectId === projectId) : context.recentEvents, includesGlobalEvents: !projectId };
      case 'doctor': return { capabilities: context.capabilities, checks: projects.map(projectSummary), mutated: false };
      case 'fix': invariant(input.dryRun === true, 'unsupported', 'Only the proposed fix dry-run is available. No repair is executed.', 501); return { proposed: true, dryRun: true, changes: [], blockers: ['A qualified source adapter is required before proposing or executing repairs.'], mutated: false };
      default: throw new DomainError('unknown_command', 'Unknown command.');
    }
  })();
  return { schemaVersion: 1, mode: context.mode ?? 'fixture', command: name, installedInOmp: context.capabilities.some(capability => capability.id === 'omp.commands' && capability.state === 'available'), result };
}
