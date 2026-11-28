import { invariant, DomainError, type Project, type Worker, type Capability, type DomainEvent } from './contracts.ts';
import { rollup, readyItems, isVerified, projectSummary } from './progress.ts';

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
export function executeCommand(context: Context, name: CommandName, input: Record<string, unknown> = {}) {
  const projects = typeof input.projectId === 'string' ? context.projects.filter(p => p.id === input.projectId) : context.projects;
  if (input.projectId) invariant(projects.length, 'missing_project', 'Project not found.', 404);
  const items = projects.flatMap(p => p.items);
  const matches = typeof input.itemId === 'string' ? items.filter(i => i.id === input.itemId || i.displayId === input.itemId) : [];
  if (['tree', 'why'].includes(name)) invariant(matches.length === 1, 'ambiguous_item', 'Choose one project and an unambiguous item ID.');
  const item = matches[0];
  const result = (() => {
    switch (name) {
      case 'wbs': return { navigation: input.projectId ? `/project/${encodeURIComponent(String(input.projectId))}` : '/', projects: projects.map(projectSummary) };
      case 'tree': {
        const project = projects.find(p => p.id === item.projectId)!;
        const descendants = new Set([item.id]);
        let changed = true;
        while (changed) { changed = false; for (const child of project.items) if (child.parentId && descendants.has(child.parentId) && !descendants.has(child.id)) { descendants.add(child.id); changed = true; } }
        return { items: project.items.filter(i => descendants.has(i.id)), progress: rollup(project.items, item.id) };
      }
      case 'why': {
        const progress = rollup(projects.find(p => p.id === item.projectId)!.items, item.id);
        return { itemId: item.id, status: item.status, blocker: item.blocker ?? null, progress,
        reasons: [item.decomposition !== 'defined' ? 'Scope needs decomposition.' : null,
          item.observation === 'unobserved' ? 'No source observation is available.' : null,
          progress.definedLeaves > progress.verifiedLeaves ? `${progress.definedLeaves - progress.verifiedLeaves} defined leaf work items are not verified complete.` : null,
          progress.scopeGaps ? `${progress.scopeGaps} scope gap(s) remain in this subtree.` : null,
          progress.unobservedItems ? `${progress.unobservedItems} work item(s) have no observation.` : null,
          'Accepted completion is unknown: parent acceptance and gate evaluation are not implemented.',
          item.status === 'done' && !isVerified(item) ? 'Completion lacks current passing evidence.' : null,
          ...(item.dependsOn ?? []).filter(id => !items.some(i => i.id === id && isVerified(i))).map(id => `Dependency ${id} is not verified complete.`)].filter(Boolean) };
      }
      case 'next': return { recommendations: projects.filter(p => p.sourceMode !== 'unobserved').flatMap(p => readyItems(p.items)).map(i => ({ projectId: i.projectId, itemId: i.id, title: i.title })), unobservedProjectIds: projects.filter(p => p.sourceMode === 'unobserved').map(p => p.id), dispatched: false };
      case 'workers': return { workers: context.workers.filter(w => projects.some(p => p.id === w.projectId)), unobservedProjectIds: projects.filter(p => p.sourceMode === 'unobserved').map(p => p.id), dataSource: context.mode === 'live' ? 'unobserved' : 'fixture', live: false };
      case 'changes': return { events: input.projectId ? context.recentEvents.filter(event => event.projectId === input.projectId) : context.recentEvents, includesGlobalEvents: !input.projectId };
      case 'doctor': return { capabilities: context.capabilities, checks: projects.map(projectSummary), mutated: false };
      case 'fix': invariant(input.dryRun === true, 'unsupported', 'Only the proposed fix dry-run is available. No repair is executed.', 501); return { proposed: true, dryRun: true, changes: [], blockers: ['A qualified source adapter is required before proposing or executing repairs.'], mutated: false };
      default: throw new DomainError('unknown_command', 'Unknown command.');
    }
  })();
  return { schemaVersion: 1, mode: context.mode ?? 'fixture', command: name, installedInOmp: context.capabilities.some(capability => capability.id === 'omp.commands' && capability.state === 'available'), result };
}
