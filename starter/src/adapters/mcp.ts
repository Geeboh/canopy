/** Proposed optional MCP facade. There is no MCP transport/server in the demo. */
export const proposedMcpResources = ['canopy://projects', 'canopy://project/{id}/wbs', 'canopy://capabilities'];
export const proposedMcpTools = [
  { name: 'wbs_tree', readOnly: true }, { name: 'wbs_why', readOnly: true },
  { name: 'wbs_next', readOnly: true }, { name: 'wbs_doctor', readOnly: true },
];
export function createMcpAdapter() { return { status: 'unsupported' as const, reason: 'Transport, authentication, resource subscriptions and client compatibility are not implemented.' }; }
