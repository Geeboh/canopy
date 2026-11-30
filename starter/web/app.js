/* Dependency-free browser client. Every write is a real local service request;
   work/worker observations and lifecycle actions remain explicitly simulated. */
const main = document.querySelector('#main');
const notice = document.querySelector('#notice');
const connection = document.querySelector('#connection');
const dialog = document.querySelector('#review');
let snapshot, stream, scopeId = 'global', selectedRoot = '', relativePath = '.';
let view = location.pathname.startsWith('/project/') ? 'project' : 'portfolio';
let projectId = location.pathname.startsWith('/project/') ? decodeURIComponent(location.pathname.slice(9)) : null;
const projectTabs = new Map();
const selectedItems = new Map();
let commandCatalog = [];
const expanded = new Map();
let rendering = 0;
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'text') node.textContent = value;
    else if (key in node && !key.startsWith('aria')) node[key] = value;
    else node.setAttribute(key, value);
  }
  for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  return node;
}
function notify(message) { notice.textContent = message; }
function button(label, action, className = '') {
  const node = el('button', { type: 'button', class: className }, label);
  node.addEventListener('click', async event => {
    event.stopPropagation(); node.disabled = true;
    try { await action(); } catch (error) { notify(error.message); }
    finally { node.disabled = false; }
  });
  return node;
}
async function api(path, body, method = 'POST') {
  const response = await fetch('/api/v1' + path, body === undefined ? { credentials: 'same-origin' } : {
    method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Canopy-Client': 'dashboard' }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? `Request failed (${response.status}).`);
  return data;
}
async function refresh(draw = true) { [snapshot, commandCatalog] = await Promise.all([api('/snapshot'), api('/commands').then(data => data.commands ?? []).catch(() => [])]); if (draw) await render(); }
function go(next, id = null) {
  view = next; projectId = id;
  history.pushState({}, '', next === 'project' ? '/project/' + encodeURIComponent(id) : '/');
  notify(''); render().catch(error => notify(error.message));
}
function heading(title, subtitle) { main.append(el('div', { class: 'eyebrow' }, snapshot.mode === 'fixture' ? 'Canopy / fixture starter' : 'Canopy / global installation'), el('h1', {}, title), el('p', { class: 'muted' }, subtitle)); }
function review(title, details, label, action) {
  dialog.replaceChildren(el('h2', { id: 'review-title' }, title), el('p', {}, 'Review the captured scope and effect before applying.'), el('pre', {}, JSON.stringify(details, null, 2)),
    el('div', { class: 'row' }, button('Cancel', () => dialog.close()), button(label, async () => { await action(); dialog.close(); await refresh(); }, 'primary')));
  dialog.showModal();
}
function progress(project) {
  const p = project.progress;
  if (!p) return el('div', { class: 'empty' }, el('strong', {}, 'Work observation unknown'), el('p', { class: 'muted' }, 'This folder is registered. A qualified OMP adapter is needed to observe its tasks and workers.'));
  return el('div', {}, el('div', { class: 'stat' }, p.knownScopePercent === null ? '—' : `${Math.round(p.knownScopePercent)}%`),
    el('span', { class: 'muted' }, `${p.verifiedLeaves}/${p.definedLeaves} known work leaves verified`),
    p.knownScopePercent === null ? null : el('progress', { max: 100, value: p.knownScopePercent, 'aria-label': 'Verified known-scope progress' }),
    el('p', { class: 'muted' }, `${p.scopeGaps} scope gaps · ${p.doneUnverifiedLeaves} done without current verification · accepted completion unknown`));
}
function metric(label, value) { return el('div', { class: 'metric' }, el('strong', {}, value ?? 'Unknown'), el('span', {}, label)); }
function portfolio() {
  heading('Every project. One place.', snapshot.mode === 'fixture' ? 'Open a project for its work breakdown, observations and local history. Sample data is labeled throughout.' : 'Every registered project remains here, including projects with no current source observation.');
  main.append(button('Import project', () => go('setup'), 'primary'));
  if (!snapshot.projects.length && snapshot.setup.state === 'ready') main.append(el('p', { class: 'empty' }, 'Your portfolio is ready. Import your first project when you choose.'));
  if (snapshot.setup.state !== 'ready') main.append(el('section', { class: 'panel' }, el('h2', {}, 'Finish local setup'),
    el('p', {}, 'Approve a base folder, then import a project or choose to skip. Project records survive a global configuration reset.'), button('Continue setup', () => go('setup'), 'primary')));
  const table = el('div', { class: 'panel table-scroll' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Project'), el('th', {}, 'Owner'), el('th', {}, 'State'), el('th', {}, 'Progress'), el('th', {}, 'Action'))), el('tbody', ...snapshot.projects.map(project => el('tr', {}, el('td', {}, project.name), el('td', {}, project.metadata?.owner ?? 'Unassigned'), el('td', {}, project.metadata?.lifecycleState ?? 'Unknown'), el('td', {}, project.progress?.knownScopePercent === null || !project.progress ? 'Unknown' : `${Math.round(project.progress.knownScopePercent)}%`), el('td', {}, button('Open project →', () => go('project', project.id), 'primary')))))));
  const cards = el('div', { class: 'cards' });
  for (const project of snapshot.projects) {
    cards.append(el('article', { class: 'card' }, el('span', { class: 'badge' }, project.sourceMode === 'fixture' ? 'SAMPLE PROJECT' : 'UNOBSERVED'),
      el('h2', {}, project.name), el('p', { class: 'muted' }, `${project.metadata?.owner ?? 'Unassigned owner'} · ${project.metadata?.lifecycleState ?? 'Unknown state'}`), progress(project),
      el('div', { class: 'metric-grid' }, metric('Files', project.metadata?.fileMetrics?.trackedOrIncludedCount), metric('Logical bytes', project.metadata?.fileMetrics?.logicalBytes), metric('Last push', project.metadata?.git?.lastPushAt)),
      button('Open project →', () => go('project', project.id), 'primary')));
  }
  main.append(snapshot.preferences?.['layout.projectIndexView'] === 'table' ? table : cards);
}
function workRow(item, items, depth = 0) {
  const children = items.filter(child => child.parentId === item.id);
  const contents = [el('code', {}, item.displayId), el('span', { class: 'item-title' }, item.title), el('span', { class: 'status status-' + item.status }, item.status),
    item.decomposition !== 'defined' ? el('span', { class: 'status' }, 'needs breakdown') : null,
    button('Inspect', () => { selectedItems.set(projectId, item.id); projectTab('inspector'); }),
    button('Why', async () => { const data = await api('/commands', { name: 'why', input: { projectId, itemId: item.id } }); review('Why this work is incomplete', data.result, 'Close', async () => {}); })];
  if (!children.length) return el('div', { class: 'leaf' }, ...contents);
  const node = el('details', { open: expanded.has(item.id) ? expanded.get(item.id) : depth < 2 }, el('summary', {}, ...contents), ...children.map(child => workRow(child, items, depth + 1)));
  node.addEventListener('toggle', () => expanded.set(item.id, node.open));
  return node;
}
function projectTab(tab) { projectTabs.set(projectId, tab); render().catch(error => notify(error.message)); }
function projectNav(current) {
  const tabs = [['overview', 'Overview'], ['wbs', 'WBS'], ['inspector', 'Inspector'], ['map', 'Work map'], ['readiness', 'Readiness'], ['workers', 'Workers'], ['usage', 'Usage'], ['history', 'History']];
  return el('nav', { class: 'project-tabs', 'aria-label': 'Project views' }, ...tabs.map(([tab, label]) => el('button', { type: 'button', 'aria-current': (projectTabs.get(current.id) ?? 'overview') === tab ? 'page' : 'false', onClick: () => projectTab(tab) }, label)));
}
function projectOverview(current) {
  const m = current.metadata;
  const owner = el('input', { type: 'text', value: m?.owner ?? '', 'aria-label': 'Project owner' });
  const name = el('input', { type: 'text', value: current.name, 'aria-label': 'Project name' });
  const lifecycle = el('select', { 'aria-label': 'Project lifecycle' }, ...['active', 'paused', 'archived'].map(value => el('option', { value, selected: value === m?.lifecycleState }, value)));
  return el('div', { class: 'stack' },
    el('div', { class: 'split' }, el('section', { class: 'panel' }, el('h2', {}, 'Known work'), progress(current)),
      el('section', { class: 'panel' }, el('h2', {}, 'Project overview'), el('dl', {},
        el('dt', {}, 'Owner'), el('dd', {}, m?.owner ?? 'Unassigned'), el('dt', {}, 'Project state'), el('dd', {}, m?.lifecycleState ?? 'Unknown'),
        el('dt', {}, 'Source'), el('dd', {}, current.sourceLabel), el('dt', {}, 'Observation'), el('dd', {}, current.sources?.map(source => `${source.sessionId} · ${source.state}`).join(', ') || 'Unknown'),
        el('dt', {}, 'Branch / commit'), el('dd', {}, m?.git ? `${m.git.branch ?? 'Unknown'} / ${m.git.head ?? 'Unknown'}` : 'Unknown'),
        el('dt', {}, 'Last commit'), el('dd', {}, m?.git?.lastCommitAt ?? 'Unknown'), el('dt', {}, 'Last push'), el('dd', {}, m?.git?.lastPushAt ?? 'Unknown; no provider event'),
        el('dt', {}, 'Files / logical bytes'), el('dd', {}, m?.fileMetrics ? `${m.fileMetrics.trackedOrIncludedCount} / ${m.fileMetrics.logicalBytes}` : 'Unknown'),
        el('dt', {}, 'Coverage / baseline'), el('dd', {}, m?.fileMetrics ? `${m.fileMetrics.coverage} / ${m.fileMetrics.baselineAt ?? 'Unknown'}` : 'Unknown'),
        el('dt', {}, 'Change since baseline'), el('dd', {}, m?.fileMetrics ? `${m.fileMetrics.deltaFiles ?? 'Unknown'} files; ${m.fileMetrics.deltaBytes ?? 'Unknown'} bytes` : 'Unknown')))),
    el('section', { class: 'panel' }, el('h2', {}, 'Edit project identity'), el('p', { class: 'muted' }, 'Administrative fields stay separate from observed work and Git facts.'),
      el('label', { class: 'form-row' }, 'Name', name), el('label', { class: 'form-row' }, 'Owner', owner), el('label', { class: 'form-row' }, 'Lifecycle', lifecycle),
      el('div', { class: 'toolbar' }, button('Save project details', async () => { await api(`/projects/${encodeURIComponent(current.id)}`, { changes: { name: name.value, owner: owner.value || null, lifecycleState: lifecycle.value } }, 'PATCH'); await refresh(); notify('Project details saved.'); }, 'primary'),
        button('Refresh footprint', async () => { await api(`/projects/${encodeURIComponent(current.id)}/metadata`, {}); await refresh(); notify('Footprint refreshed.'); }))));
}
function projectWbs(current) {
  const tree = el('section', { class: 'panel wbs', 'aria-label': 'Work breakdown' }, el('h2', {}, 'Work breakdown'));
  if (current.sourceMode === 'unobserved') tree.append(el('p', {}, 'No task observation is available. An empty imported view is not evidence of zero tasks or completed work.'));
  else for (const item of current.items.filter(i => i.parentId === null)) tree.append(workRow(item, current.items));
  if (current.id === 'tada-demo') tree.append(button('Simulate one verified fixture step', async () => { const result = await api('/fixture/advance', {}); notify(result.message); await refresh(); }));
  return tree;
}
function projectInspector(current) {
  const selected = selectedItems.get(current.id) ?? current.items[0]?.id;
  const item = current.items.find(candidate => candidate.id === selected);
  if (!item) return el('section', { class: 'panel' }, el('h2', {}, 'Inspector'), el('p', {}, 'No observed work item is available.'));
  return el('section', { class: 'panel inspector' }, el('h2', {}, 'Inspector'), el('p', { class: 'eyebrow' }, item.displayId), el('h3', {}, item.title),
    el('dl', {}, el('dt', {}, 'Status'), el('dd', {}, item.status), el('dt', {}, 'Observation'), el('dd', {}, item.observation), el('dt', {}, 'Decomposition'), el('dd', {}, item.decomposition),
      el('dt', {}, 'Acceptance'), el('dd', {}, item.acceptance?.state ?? 'Unknown'), el('dt', {}, 'Evidence'), el('dd', {}, item.acceptance?.evidenceIds?.join(', ') || 'Unknown'),
      el('dt', {}, 'Dependencies'), el('dd', {}, item.dependsOn?.join(', ') || 'None')),
    button('Why this state', () => command('why', { itemId: item.id })));
}
function projectMap(current) {
  const rows = current.items.filter(item => item.dependsOn?.length || item.parentId);
  return el('section', { class: 'panel' }, el('h2', {}, 'Work map'), rows.length ? el('div', { class: 'map-list' }, ...rows.map(item => el('article', { class: 'map-node' }, el('strong', {}, item.displayId), el('span', {}, item.title), el('small', {}, `Depends on ${item.dependsOn?.join(', ') || 'parent scope'}`)))) : el('p', {}, 'No hierarchy or dependency edges are observed.'));
}
function projectReadiness(current) {
  const progress = current.progress;
  const details = progress
    ? { projectId: current.id, sourceMode: current.sourceMode, progress }
    : { projectId: current.id, sourceMode: current.sourceMode, progress: null, reason: 'No current authoritative source progress is available.' };
  return el('section', { class: 'panel' }, el('h2', {}, 'Readiness'), el('p', {}, 'Next-work recommendations require a current authoritative source and verified prerequisites.'),
    el('p', { class: 'muted' }, progress?.acceptedComplete === true ? 'Accepted completion is verified.' : 'Accepted completion is not established.'),
    button('Explain next work', () => command('next')), button('Explain readiness', () => review('Readiness · current project', details, 'Close', async () => {})));
}
function projectWorkers(current) {
  const workers = snapshot.workers.filter(worker => worker.projectId === current.id);
  return el('section', { class: 'panel' }, el('h2', {}, 'Workers'), workers.length ? workers.map(worker => el('div', { class: 'form-row' }, el('strong', {}, worker.name), el('span', {}, `${worker.state} · ${worker.itemId ?? 'no selected item'} · ${worker.source}`))) : el('p', {}, snapshot.mode === 'fixture' ? 'No sample worker is assigned to this project.' : 'Worker observations are unavailable until the supported OMP capability is installed.'));
}
function projectUsage() {
  const usage = snapshot.usage;
  if (!usage || usage.state === 'unknown') return el('section', { class: 'panel' }, el('h2', {}, 'Usage'), el('p', {}, 'Usage is unknown.'), el('p', { class: 'muted' }, 'Canopy never converts missing worker or session usage into zero.'));
  return el('section', { class: 'panel' }, el('h2', {}, 'Usage'), el('p', { class: 'muted' }, `${usage.receiptCount} receipts · ${usage.coverage} coverage · ${usage.periodStart ?? 'unknown period'} to ${usage.periodEnd ?? 'unknown period'}`),
    el('div', { class: 'metric-grid' }, metric('Tokens in', usage.tokensIn), metric('Tokens out', usage.tokensOut), metric('Cost', usage.cost === null ? 'Unknown' : `${usage.cost} ${usage.currency ?? ''}`)));
}
async function projectHistory(current) {
  const result = await api('/commands', { name: 'changes', input: { projectId: current.id } });
  return el('section', { class: 'panel' }, el('h2', {}, 'History'), result.result.events.length ? result.result.events.map(event => el('details', {}, el('summary', {}, `${event.type} · ${event.occurredAt}`), el('pre', {}, JSON.stringify(event, null, 2)))) : el('p', {}, 'No project changes have been committed.'));
}
async function project() {
  const current = snapshot.projects.find(p => p.id === projectId);
  if (!current) { heading('Project not found', 'Return to the main project index.'); main.append(button('All projects', () => go('portfolio'))); return; }
  const tab = projectTabs.get(current.id) ?? 'overview';
  heading(current.name, current.sourceLabel);
  main.append(el('div', { class: 'toolbar' }, button('← All projects', () => go('portfolio')), button('Project settings', () => { scopeId = `project:${projectId}`; go('settings', projectId); }), button('Command palette', commandPalette)), projectNav(current));
  if (tab === 'overview') main.append(projectOverview(current));
  if (tab === 'wbs') main.append(projectWbs(current));
  if (tab === 'inspector') main.append(projectInspector(current));
  if (tab === 'map') main.append(projectMap(current));
  if (tab === 'readiness') main.append(projectReadiness(current));
  if (tab === 'workers') main.append(projectWorkers(current));
  if (tab === 'usage') main.append(projectUsage());
  if (tab === 'history') main.append(await projectHistory(current));
}
async function command(name, input = {}) {
  const result = await api('/commands', { name, input: { ...(projectId ? { projectId } : {}), ...input } });
  review(`/${name === 'wbs' ? 'wbs' : 'wbs ' + name} · proposed command`, result, 'Close', async () => {});
}
async function setup() {
  heading('Set up once. Use every project.', `Setup status: ${snapshot.setup.state}. Base folders grant this local service read-only directory access.`);
  main.append(el('p', { class: 'muted' }, 'Choose folders on the connected OMP host. This browser does not upload local folders or write repository configuration.'));
  const pathInput = el('input', { type: 'text', id: 'root-path', value: snapshot.demo?.suggestedRootPath ?? '' });
  const labelInput = el('input', { type: 'text', id: 'root-label', value: 'My projects' });
  main.append(el('section', { class: 'panel' }, el('h2', {}, '1. Approve base folders'),
    el('label', { class: 'form-row', htmlFor: 'root-path' }, 'Absolute local folder', pathInput),
    el('label', { class: 'form-row', htmlFor: 'root-label' }, 'Display name', labelInput),
    button('Approve folder', async () => { await api('/setup/roots', { absolutePath: pathInput.value, label: labelInput.value }); await refresh(); notify('Base folder approved. Choose a project to import, or skip for now.'); }, 'primary')));
  for (const root of snapshot.roots) main.append(el('div', { class: 'panel row' }, el('strong', {}, root.label), el('code', {}, root.displayPath), el('span', { class: 'badge' }, root.enabled ? 'APPROVED' : 'REAPPROVAL REQUIRED'),
    button(root.enabled ? 'Disable folder' : 'Reapprove folder', async () => { await api(`/setup/roots/${root.id}/${root.enabled ? 'disable' : 'approve'}`, { expectedRevision: root.revision }); await refresh(); })));
  const enabled = snapshot.roots.filter(r => r.enabled);
  if (!enabled.length) { main.append(el('p', {}, snapshot.mode === 'fixture' ? 'Approve at least one folder to continue. The suggested path contains a safe bundled example.' : 'Choose and approve an absolute folder on the connected host. No folders are authorized yet.')); return; }
  if (!enabled.some(r => r.id === selectedRoot)) { selectedRoot = enabled[0].id; relativePath = '.'; }
  const rootSelect = el('select', { id: 'browse-root' }, ...enabled.map(root => el('option', { value: root.id, selected: root.id === selectedRoot }, root.label)));
  const browseArea = el('div', { class: 'stack' });
  const browse = async () => {
    const listing = await api(`/imports/browse?rootId=${encodeURIComponent(selectedRoot)}&relativePath=${encodeURIComponent(relativePath)}`);
    browseArea.replaceChildren(el('p', {}, 'Selected folder: ', el('code', {}, relativePath)),
      button('Up one folder', async () => { relativePath = relativePath.split('/').slice(0, -1).join('/') || '.'; await browse(); }),
      ...listing.folders.map(folder => {
        const b = button(folder.name + (folder.available ? ' →' : ' · unavailable'), async () => { relativePath = folder.relativePath; await browse(); }, 'folder'); b.disabled = !folder.available; return b;
      }),
      button('Preview import of selected folder', async () => {
        const preview = await api('/imports/preview', { rootId: selectedRoot, relativePath });
        if (preview.duplicateProjectId) { notify('That directory is already registered. Open it from Projects.'); return; }
        review('Register this project directory', preview, 'Register project', async () => { await api('/imports/register', { previewId: preview.previewId }); notify('Project registered with unknown task observations.'); });
      }, 'primary'), listing.truncated ? el('p', {}, 'Folder list is limited to 500 entries in this starter.') : null);
  };
  rootSelect.addEventListener('change', () => { selectedRoot = rootSelect.value; relativePath = '.'; browse().catch(error => notify(error.message)); });
  main.append(el('section', { class: 'panel' }, el('h2', {}, '2. Import a project, or skip'), el('label', { class: 'form-row', htmlFor: 'browse-root' }, 'Approved base folder', rootSelect), browseArea,
    el('div', { class: 'toolbar' }, button('Finish setup after import', async () => { await api('/setup/complete', { skipImport: false }); await refresh(false); go('portfolio'); }, 'primary'),
      button('Skip import and finish setup', async () => { await api('/setup/complete', { skipImport: true }); await refresh(false); go('portfolio'); }))));
  await browse();
}
async function resetSettings(targets) {
  const preview = await api('/settings/reset-preview', { targets });
  review('Restore inherited settings', { effect: 'Remove only the captured override keys. Setup and approved folders are unchanged. Projects added after this preview are excluded.', ...preview }, 'Apply captured reset', async () => {
    await api('/settings/reset', { previewId: preview.previewId }); notify('Override keys removed. Undo is available in Settings.');
  });
}
async function settings() {
  const generation = rendering;
  heading('Settings with visible inheritance', 'A missing override inherits the current global value. False and zero remain explicit values.');
  const scopes = [{ id: 'global', name: 'Global preferences' }, ...snapshot.projects.map(p => ({ id: `project:${p.id}`, name: p.name }))];
  if (!scopes.some(s => s.id === scopeId)) scopeId = 'global';
  const selected = el('select', { id: 'settings-scope' }, ...scopes.map(s => el('option', { value: s.id, selected: s.id === scopeId }, s.name)));
  selected.addEventListener('change', () => { scopeId = selected.value; render().catch(error => notify(error.message)); });
  main.append(el('label', { class: 'form-row', htmlFor: 'settings-scope' }, 'Settings scope', selected));
  const state = await api('/settings/' + encodeURIComponent(scopeId));
  if (generation !== rendering) return;
  const body = el('tbody');
  for (const [key, value] of Object.entries(state.effective)) {
    const choices = { 'appearance.theme': ['dark', 'light', 'system'], 'appearance.density': ['comfortable', 'compact'], 'layout.projectIndexView': ['cards', 'table'] }[key];
    const input = choices ? el('select', { 'aria-label': key }, ...choices.map(option => el('option', { value: option, selected: option === value }, option)))
      : el('input', { type: typeof value === 'boolean' ? 'checkbox' : typeof value === 'number' ? 'number' : 'text', 'aria-label': key, ...(typeof value === 'boolean' ? { checked: value } : { value }) });
    body.append(el('tr', {}, el('td', {}, el('code', {}, key), el('div', { class: 'muted' }, `Source: ${state.provenance[key]}`)), el('td', {}, input),
      el('td', {}, el('div', { class: 'row' }, button('Save override', async () => {
        const next = typeof value === 'boolean' ? input.checked : typeof value === 'number' ? Number(input.value) : input.value;
        await api('/settings/' + encodeURIComponent(scopeId), { expectedRevision: state.revision, expectedGlobalRevision: state.globalRevision, changes: { [key]: next } }, 'PATCH');
        await refresh(); notify('Override saved.');
      }), button('Restore field', () => resetSettings([{ scope: scopeId, expectedRevision: state.revision, selection: { kind: 'field', key } }]))))));
  }
  main.append(el('div', { class: 'panel table-scroll' }, el('table', { class: 'settings-table' }, el('thead', {}, el('tr', {}, el('th', {}, 'Setting & source'), el('th', {}, 'Value'), el('th', {}, 'Actions'))), body)),
    el('div', { class: 'toolbar' }, ...['appearance', 'wbs', 'notifications', 'layout'].map(section => button('Restore ' + section, () => resetSettings([{ scope: scopeId, expectedRevision: state.revision, selection: { kind: 'section', section } }]))),
      button('Restore all preferences in this scope', () => resetSettings([{ scope: scopeId, expectedRevision: state.revision, selection: { kind: 'all' } }]))),
    el('section', { class: 'panel' }, el('h2', {}, 'All project overrides'), el('p', {}, 'Capture the current projects, review their configuration snapshot, then remove their override maps. Global preferences and setup are preserved.'),
      button('Preview reset of ALL project overrides', async () => {
        const states = await Promise.all(snapshot.projects.map(p => api('/settings/' + encodeURIComponent(`project:${p.id}`))));
        await resetSettings(states.map(s => ({ scope: s.scope, expectedRevision: s.revision, selection: { kind: 'all' } })));
      })));
  const undos = el('section', { class: 'panel' }, el('h2', {}, 'Undo receipts'));
  if (!snapshot.undoReceipts.length) undos.append(el('p', { class: 'muted' }, 'No reset receipts are available.'));
  for (const receipt of snapshot.undoReceipts) undos.append(el('div', { class: 'toolbar' }, el('span', {}, `${receipt.kind}: ${receipt.scopes.join(', ')}`),
    button('Undo captured reset', async () => { await api(receipt.kind === 'configuration' ? '/setup/undo' : '/settings/undo', { undoId: receipt.undoId }); await refresh(); notify('Captured configuration restored.'); })));
  main.append(undos, el('section', { class: 'panel danger-zone' }, el('h2', {}, 'Reset global configuration'),
    el('p', {}, 'This separate operation reopens setup and suspends base-folder approvals. Project records, their override settings, and event history remain. Reapprove folders before browsing them again.'),
    button('Preview global configuration reset', async () => {
      const preview = await api('/setup/reset-preview', { expectedRevision: snapshot.setup.revision });
      review('Reset global configuration and reopen setup', preview, 'Reset global configuration', async () => { await api('/setup/reset', { previewId: preview.previewId }); notify('Setup has reopened. Existing project records remain.'); });
    }, 'danger')));
}
async function activity() {
  const generation = rendering;
  heading('Changes', 'Committed local service events. The fixture verification button produces a sample work event through the same journal and SSE connection.');
  const result = await api('/commands', { name: 'changes', input: {} });
  if (generation !== rendering) return;
  const panel = el('section', { class: 'panel' });
  if (!result.result.events.length) panel.append(el('p', {}, 'No changes have been committed yet.'));
  for (const event of result.result.events) panel.append(el('details', {}, el('summary', {}, `${event.type} · ${event.projectId ?? 'global'} · ${event.occurredAt}`), el('pre', {}, JSON.stringify(event, null, 2))));
  main.append(panel);
}
async function lifecycleAction(action, status) {
  const plan = await api('/lifecycle/plan', { action, expectedRevision: status.revision });
  review(`Review global ${action}`, plan, action === 'update' ? 'Stage and apply update' : 'Disable and uninstall', async () => {
    const staged = await api('/lifecycle/stage', { planId: plan.planId, expectedRevision: plan.expectedRevision });
    const result = await api('/lifecycle/apply', { planId: plan.planId, expectedRevision: staged.expectedRevision });
    notify(result.message ?? 'Lifecycle action accepted. The service will restart.');
  });
}
async function doctor() {
  const generation = rendering;
  heading('Doctor', 'Diagnosis is read-only. Safe root reapproval uses the same identity and revision checks as Setup.');
  const data = await api('/commands', { name: 'doctor', input: {} });
  if (generation !== rendering) return;
  const unavailableRoots = snapshot.roots.filter(root => root.available === false);
  const rootPanel = el('section', { class: 'panel' }, el('h2', {}, 'Approved roots needing attention'));
  if (!unavailableRoots.length) rootPanel.append(el('p', { class: 'muted' }, 'No approved root is currently unavailable.'));
  for (const root of unavailableRoots) rootPanel.append(el('div', { class: 'form-row' }, el('strong', {}, root.label), el('code', {}, root.displayPath), el('span', { class: 'muted' }, 'Identity or access must be rechecked.'), button('Reapprove folder', async () => { await api(`/setup/roots/${root.id}/approve`, { expectedRevision: root.revision }); await refresh(); notify('Root reapproved after identity checks.'); }, 'primary')));
  main.append(rootPanel, el('section', { class: 'panel' }, ...snapshot.capabilities.map(c => el('div', { class: 'form-row' }, el('strong', {}, `${c.id} · ${c.state}`), el('span', { class: 'muted' }, c.reason)))),
    button('Show proposed fix dry-run', () => command('fix', { dryRun: true })), el('details', { class: 'panel' }, el('summary', {}, 'Diagnostic response'), el('pre', {}, JSON.stringify(data, null, 2))));
}
function commandPalette() {
  const current = projectId ? snapshot.projects.find(project => project.id === projectId) : null;
  const selectedItemId = current ? selectedItems.get(current.id) ?? current.items[0]?.id : undefined;
  dialog.replaceChildren(el('h2', { id: 'review-title' }, 'Command palette'), el('p', {}, 'These actions use the same command registry as the service API.'), el('div', { class: 'stack' }, ...commandCatalog.map(entry => button('/wbs ' + entry.name, async () => {
    if ((entry.name === 'tree' || entry.name === 'why') && !selectedItemId) {
      dialog.close();
      notify('Select a work item before using tree or why.');
      return;
    }
    dialog.close();
    await command(entry.name, selectedItemId && (entry.name === 'tree' || entry.name === 'why') ? { itemId: selectedItemId } : {});
  }))));
  dialog.showModal();
}
async function lifecycle() {
  const status = snapshot.mode === 'fixture' ? snapshot.lifecycle : await api('/lifecycle/status');
  if (!status.simulated) {
    const activation = status.activation;
    const activationPanel = activation ? el('section', { class: 'panel' }, el('h2', {}, 'Activation status'), el('p', {}, `Phase: ${activation.phase}`),
      activation.receipt ? el('dl', {}, el('dt', {}, 'Outcome'), el('dd', {}, activation.receipt.status), el('dt', {}, 'Restart required'), el('dd', {}, activation.receipt.restartRequired ? 'Yes' : 'No'), el('dt', {}, 'Recovery material'), el('dd', {}, activation.receipt.backup ? 'Retained in the owner state directory' : 'None'), el('dt', {}, 'Occurred'), el('dd', {}, activation.receipt.occurredAt)) : el('p', { class: 'muted' }, 'Health verification is still pending.'),
      activation.error ? el('p', { class: 'error' }, activation.error) : null) : null;
    heading('One global installation', `Installed version: ${status.installedVersion}. Projects share this service.`);
    main.append(el('section', { class: 'panel' }, el('h2', {}, status.updateAvailable ? 'Verified update available' : 'Installation is current'),
      el('p', {}, `Installed: ${status.installedVersion} · candidate: ${status.availableVersion ?? 'none'}`),
      el('p', { class: 'muted' }, status.realProvider.reason),
      el('div', { class: 'toolbar' }, status.updateAvailable ? button('Review update', () => lifecycleAction('update', status), 'primary') : null, button('Review uninstall', () => lifecycleAction('uninstall', status), 'danger'), button('Review asset purge', () => lifecycleAction('purge', status), 'danger'))),
    activationPanel ?? el('section', { class: 'panel' }, el('h2', {}, 'Activation status'), el('p', { class: 'muted' }, 'No lifecycle activation is pending or recorded.')));
    return;
  }
  heading('One global installation', 'All lifecycle actions below are simulations. They never download packages, register extensions, launch commands, or remove files.');
  main.append(el('section', { class: 'panel' }, el('h2', {}, status.updateAvailable ? 'Sample update available' : status.installAvailable ? 'Sample installation absent' : 'Sample installation is current'),
    el('p', {}, `Simulated installed version: ${status.installedVersion ?? 'none'} · bundled candidate: ${status.availableVersion}`),
    el('p', { class: 'muted' }, 'There is no published package or connected update feed. A real version check has not occurred.'),
    el('div', { class: 'toolbar' }, ...['install', 'update', 'uninstall'].map(action => button('Simulate global ' + action, async () => {
      const plan = await api('/lifecycle/plan', { action, expectedRevision: status.revision });
      review('Review simulated global ' + action, plan, 'Run simulation', async () => {
        const staged = await api('/lifecycle/stage', { planId: plan.planId, expectedRevision: plan.expectedRevision });
        const result = await api('/lifecycle/apply', { planId: plan.planId, expectedRevision: staged.expectedRevision });
        notify(result.message);
      });
    }, action === 'uninstall' ? 'danger' : '')))),
    status.lastReceipt ? el('section', { class: 'panel' }, el('h2', {}, 'Last simulated receipt'), el('pre', {}, JSON.stringify(status.lastReceipt, null, 2))) : el('p', { class: 'muted' }, 'No lifecycle simulation has run yet.'));
}
async function render() {
  if (!snapshot) return;
  const fixture = snapshot.mode === 'fixture';
  const theme = snapshot.preferences?.['appearance.theme'];
  document.documentElement.dataset.theme = theme === 'light' || theme === 'dark' ? theme : 'system';
  document.querySelector('#mode-label').textContent = fixture ? 'FIXTURE STARTER' : 'GLOBAL INSTALLATION';
  document.querySelector('#mode-notice').textContent = fixture ? 'Sample work and workers. Settings, registration and events are real.' : 'Local owner access. Work and usage stay unknown until an authoritative source reports them.';
  document.querySelector('#mode-footer').textContent = fixture ? 'Fixture mode. No OMP or package lifecycle operation is simulated as real.' : 'One global Canopy service. Importing projects never installs project-local packages.';
  if (!fixture && snapshot.setup.state !== 'ready' && view === 'portfolio') view = 'setup';
  rendering++;
  main.replaceChildren();
  for (const node of document.querySelectorAll('nav button')) node.setAttribute('aria-current', node.dataset.view === view ? 'page' : 'false');
  switch (view) {
    case 'project': await project(); break;
    case 'setup': await setup(); break;
    case 'settings': await settings(); break;
    case 'activity': await activity(); break;
    case 'doctor': await doctor(); break;
    case 'lifecycle': await lifecycle(); break;
    default: portfolio();
  }
}
function connect() {
  stream?.close();
  stream = new EventSource('/api/v1/events?after=' + encodeURIComponent(snapshot.cursor));
  stream.onopen = () => { connection.textContent = 'Local event stream connected · source observations separate'; };
  stream.onerror = () => { connection.textContent = 'Local stream reconnecting · data may be stale'; };
  let scheduled = false;
  stream.addEventListener('canopy-event', () => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(async () => {
      scheduled = false;
      try { await refresh(['portfolio', 'project', 'activity', 'lifecycle'].includes(view)); }
      catch (error) { notify(error.message); }
    }, 60);
  });
  stream.addEventListener('resync-required', async () => {
    stream.close(); connection.textContent = 'Refreshing snapshot after event gap…';
    try { await refresh(); connect(); } catch (error) { notify(error.message); }
  });
}
document.querySelector('#home').addEventListener('click', () => go('portfolio'));
for (const node of document.querySelectorAll('[data-view]')) node.addEventListener('click', () => go(node.dataset.view));
addEventListener('popstate', () => { view = location.pathname.startsWith('/project/') ? 'project' : 'portfolio'; projectId = view === 'project' ? decodeURIComponent(location.pathname.slice(9)) : null; render().catch(error => notify(error.message)); });
try { await refresh(); connect(); } catch (error) { main.replaceChildren(el('h1', {}, 'Local service unavailable'), el('p', {}, error.message)); }
