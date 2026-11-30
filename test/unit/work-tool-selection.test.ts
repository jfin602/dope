import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createDefaultExecutionGrant, parseExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection, parseWorkToolSelection, resolveWorkTools, workToolCatalogFor } from
    '../../packages/agent-core/lib/work-tool-selection.js';
import { WorkToolPreferences, hasApprovedWorkCommand, workToolFilters } from '../../packages/theia-extension/lib/browser/work-tool-preferences.js';

const target = { connectionId: 'local', modelId: 'model-1' };
const project = 'file:///tmp/dope-a';
const memory = () => {
    const values = new Map<string, string>();
    return { getItem(key: string) { return values.get(key) ?? null; },
        setItem(key: string, value: string) { values.set(key, value); } };
};

test('command tools require a validation shape accepted by the sandbox broker', () => {
    assert.equal(hasApprovedWorkCommand('node --test check.test.js'), true);
    assert.equal(hasApprovedWorkCommand('node check.js'), false);
    assert.equal(hasApprovedWorkCommand('node check.js', 'build'), true);
    assert.equal(hasApprovedWorkCommand('node --test ../outside.test.js'), false);
    assert.equal(hasApprovedWorkCommand('node --test check.js'), false);
    assert.equal(hasApprovedWorkCommand('node --test secret.test.js'), false);
    assert.equal(hasApprovedWorkCommand('node --test check.test.js;rm'), false);
});

test('only individual choices resolve; command dependency remains enforced', () => {
    assert.deepEqual(resolveWorkTools({ selected: ['ls', 'edit'] }, true).tools, ['ls', 'edit']);
    assert.deepEqual(resolveWorkTools({ selected: ['read_command_output'] }, true),
        { tools: [], unavailable: ['read_command_output: requires run_command'] });
    assert.deepEqual(resolveWorkTools({ selected: ['run_command', 'read_command_output'] }, false),
        { tools: [], unavailable: ['run_command: no approved task command',
            'read_command_output: no approved task command'] });
});

test('trusted Work catalog includes the reviewed MCP observation with project and consent reasons', () => {
    const unavailable = workToolCatalogFor({ locality: 'local', commandsAvailable: false,
        externalOffered: false, externalConsent: false });
    assert.equal(unavailable.length, 13);
    assert.ok(unavailable.every(tool => !['read_file', 'list_files', 'edit_file'].includes(tool.id)));
    assert.ok(unavailable.every(tool => tool.projectScope !== 'isolated-candidate'));
    for (const id of ['grep', 'powershell'])
        assert.ok(unavailable.find(tool => tool.id === id)?.unavailableReason);
    assert.equal(unavailable.find(tool => tool.id === 'find')?.available, true);
    assert.equal(unavailable.find(tool => tool.id === 'mcp_godot_server_info')?.available, false);
    assert.match(unavailable.find(tool => tool.id === 'mcp_godot_server_info')?.unavailableReason ?? '',
        /inactive for this project/);
    assert.match(unavailable.find(tool => tool.id === 'run_command')?.unavailableReason ?? '', /approved task command/);
    assert.deepEqual(resolveWorkTools({ selected: ['bash'] }, false),
        { tools: ['bash'], unavailable: [] });
    assert.equal(unavailable.find(tool => tool.id === 'bash')?.available, true);
    assert.equal(unavailable.find(tool => tool.id === 'inspect_repository')?.available, true);
    assert.match(unavailable.find(tool => tool.id === 'run_validation')?.unavailableReason ?? '', /validation target/);
    const offered = workToolCatalogFor({ locality: 'local', commandsAvailable: true,
        externalOffered: true, externalConsent: true });
    assert.equal(offered.find(tool => tool.id === 'mcp_godot_server_info')?.available, true);
    assert.deepEqual(resolveWorkTools({ selected: ['mcp_godot_server_info'] }, true, true).tools,
        ['mcp_godot_server_info']);
    assert.match(resolveWorkTools({ selected: ['mcp_godot_server_info'] }, true, false)
        .unavailable[0], /observation consent missing/);

});

test('All, primary and custom filters change rows without changing exact selection', () => {
    const catalog = workToolCatalogFor({ locality: 'local', commandsAvailable: false,
        externalOffered: false, externalConsent: false });
    const prefs = new WorkToolPreferences(memory());
    prefs.saveChoice(project, 'direct', { selected: ['read', 'edit'] });
    const before = prefs.choice(project, 'direct');
    const filters = workToolFilters(catalog, [{ id: 'custom', name: 'Custom', tools: ['write'] }]);
    assert.deepEqual(filters[0].tools, catalog.map(tool => tool.id));
    assert.deepEqual(filters.find(item => item.id === 'Inspect')?.tools, ['read', 'ls']);
    assert.deepEqual(filters.find(item => item.id === 'Edit')?.tools, ['write', 'edit']);
    assert.deepEqual(filters.find(item => item.id === 'custom')?.tools, ['write']);
    assert.deepEqual(prefs.choice(project, 'direct'), before);
    assert.deepEqual(prefs.resolve(project, 'direct', false).tools, ['read', 'edit']);
    assert.ok(filters.find(item => item.id === 'All')?.tools.includes('bash'));
    assert.equal(catalog.find(tool => tool.id === 'bash')?.available, true);
});

test('Work filter widget retains keyboard controls and a horizontally scrollable narrow strip', async () => {
    const widget = await readFile('packages/theia-extension/src/browser/chat-panel-widget.ts', 'utf8');
    const css = await readFile('packages/theia-extension/src/browser/dope.css', 'utf8');
    assert.match(widget, /aria-pressed/);
    assert.match(widget, /ArrowRight.*ArrowLeft/);
    assert.match(widget, /event\.key === 'Home'.*event\.key === 'End'/);
    assert.match(widget, /row\.hidden = !filter\.tools\.includes\(id\)/);
    assert.match(css, /\.dope-work-tool-groups\s*\{[^}]*overflow-x: auto/s);
    assert.match(css, /\.dope-work-tool-list \[hidden\] \{ display: none; \}/);
});

test('custom groups remain display metadata and never expand a draft or grant', () => {
    const storage = memory();
    const first = new WorkToolPreferences(storage);
    first.upsertGroup({ id: 'small', name: 'Small', tools: ['read'] });
    first.saveDefault(project, { selected: ['ls'] });
    first.saveChoice(project, 'task-a', { selected: ['edit'] });
    const restarted = new WorkToolPreferences(storage);
    assert.deepEqual(restarted.groups().map(group => group.name), ['Small']);
    assert.deepEqual(restarted.resolve(project, 'task-a', true).tools, ['edit']);
    assert.deepEqual(restarted.resolve(project, 'task-b', true).tools, ['ls']);
    restarted.upsertGroup({ id: 'small', name: 'Small renamed', tools: ['write'] });
    assert.deepEqual(restarted.resolve(project, 'task-a', true).tools, ['edit']);
    restarted.deleteGroup('small');
    assert.deepEqual(restarted.resolve(project, 'task-b', true).tools, ['ls']);
});

test('optional validation leaves command tools out while preserving simple explicit choices', () => {
    const prefs = new WorkToolPreferences(memory());
    assert.deepEqual(prefs.resolve(project, 'direct', false).tools, ['read', 'ls', 'write', 'edit']);
    prefs.saveChoice(project, 'direct', { selected: ['read', 'run_command'] });
    assert.deepEqual(prefs.resolve(project, 'direct', false).tools, ['read']);
    assert.deepEqual(prefs.resolve(project, 'direct', true).tools, ['read', 'run_command']);
});

test('repository and exact validation are opt-in, independently available, and frozen by schema', () => {
    const prefs = new WorkToolPreferences(memory());
    assert.deepEqual(prefs.resolve(project, 'direct', false, false, true).tools,
        ['read', 'ls', 'write', 'edit'], 'existing presets do not acquire new tools');
    prefs.saveChoice(project, 'direct', { selected: ['inspect_repository', 'run_validation'] });
    assert.deepEqual(prefs.resolve(project, 'direct', false, false, true).tools,
        ['inspect_repository', 'run_validation']);
    assert.match(prefs.resolve(project, 'direct', false, false, false).unavailable.join(' '),
        /run_validation: no exact task validation target/);
    const selection = prefs.snapshot(project, 'direct', 'task-a', 1, target,
        false, false, 'grant-a', 'direct', true);
    assert.deepEqual(selection.tools.map(tool => tool.id), ['inspect_repository', 'run_validation']);
    assert.throws(() => parseWorkToolSelection({ ...selection, tools: [
        { ...selection.tools[0], schemaHash: '0'.repeat(64) }, selection.tools[1]] }),
    /Unknown or changed/);
    const prior = { ...selection, catalogRevision: 4, tools: [] };
    assert.throws(() => parseWorkToolSelection(prior), /Invalid/);
    assert.throws(() => parseWorkToolSelection({ ...prior, tools: selection.tools }), /Invalid/);
    const archived = { ...selection, catalogRevision: 5, tools: selection.tools.map(tool =>
        tool.id === 'inspect_repository' ? { ...tool, schemaRevision: 1,
            schemaHash: 'e2860a6a7269aefdad8ba983e46b41480a3cab695d1360ee52bbc79d30b1aaa8' } : tool) };
    assert.throws(() => parseWorkToolSelection(archived), /Invalid/);
    assert.throws(() => parseWorkToolSelection({ ...archived, catalogRevision: 6 }),
        /Invalid/);
    assert.deepEqual(resolveWorkTools({ selected: ['find'] }, false).tools,
        ['find']);
});

test('unsupported saved preferences require review and preserve their bytes', () => {
    const storage = memory();
    storage.setItem('dope.work-tool-selection.v1', JSON.stringify({ revision: 2,
        groups: [], defaults: { [project]: { groups: ['Repository'], allow: [], deny: [] } },
        drafts: {}, reviewed: [] }));
    const restarted = new WorkToolPreferences(storage);
    const original = storage.getItem('dope.work-tool-selection.v1');
    assert.deepEqual(restarted.resolve(project, 'task-new', false).tools, []);
    assert.match(restarted.resolve(project, 'task-new', false).unavailable.join(' '), /review and reset/);
    assert.throws(() => restarted.snapshot(project, 'task-new', 'task-new', 1, target,
        false, false, 'grant-x', 'isolated'), /review and reset/);
    assert.throws(() => restarted.saveChoice(project, 'task-new',
        { selected: ['inspect_repository'] }), /review and reset/);
    assert.equal(storage.getItem('dope.work-tool-selection.v1'), original);
});

test('revision-three group choices cannot be silently reinterpreted as explicit selections', () => {
    const storage = memory();
    const raw = JSON.stringify({ revision: 3, groups: [],
        defaults: { [project]: { groups: ['Inspect'], allow: [], deny: [] } }, drafts: {} });
    storage.setItem('dope.work-tool-selection.v1', raw);
    const prefs = new WorkToolPreferences(storage);
    assert.deepEqual(prefs.resolve(project, 'direct', true).tools, []);
    assert.match(prefs.resolve(project, 'direct', true).unavailable[0], /review and reset/);
    assert.throws(() => prefs.saveChoice(project, 'direct', { selected: ['read'] }), /review and reset/);
    assert.equal(storage.getItem('dope.work-tool-selection.v1'), raw);
});

test('a saved legacy file choice requires review before a new Work approval', () => {
    const prefs = new WorkToolPreferences(memory());
    prefs.saveChoice(project, 'legacy', { selected: ['read_file', 'edit_file'] });
    assert.deepEqual(prefs.resolve(project, 'legacy', true).tools, []);
    assert.match(prefs.resolve(project, 'legacy', true).unavailable.join(' '), /unknown or changed tool/);
    assert.throws(() => prefs.snapshot(project, 'legacy', 'new-task', 0, target, true),
        /Review unavailable Work tools/);
});

test('saved approval freezes identities and rejects stale catalog, unknown tools and grant drift', () => {
    const frozen = makeWorkToolSelection({ projectUri: project, taskId: 'task-a', grantRevision: 1,
        ...target, grantId: 'grant-a', executionMode: 'isolated' }, ['read']);
    const grant = createDefaultExecutionGrant({ id: 'grant-a', revision: 1, taskId: 'task-a',
        acceptedAt: new Date().toISOString(), toolSelection: frozen });
    assert.deepEqual(grant.toolSelection?.tools.map(tool => tool.id), ['read']);
    assert.throws(() => parseWorkToolSelection({ ...frozen, catalogRevision: 999 }));
    assert.throws(() => parseWorkToolSelection({ ...frozen, tools: [{ id: 'future_tool', schemaRevision: 1 }] }));
    assert.throws(() => parseWorkToolSelection({ ...frozen, tools: [{ id: 'read', schemaRevision: 2 }] }));
    assert.throws(() => parseExecutionGrant({ ...grant, revision: 2 }));
    assert.throws(() => parseWorkToolSelection({ ...frozen, tools: [
        { id: 'read_command_output', schemaRevision: 1 }] }));
    assert.throws(() => parseWorkToolSelection({ ...frozen, catalogRevision: 1 }));
    assert.throws(() => makeWorkToolSelection({ projectUri: project, taskId: 'task-a',
        grantRevision: 1, ...target, grantId: 'grant-a', executionMode: 'isolated' }, ['read_file']),
    /Unknown or changed Work tool/);
    const old = { catalogRevision: 1, projectUri: project, taskId: 'task-a', grantRevision: 1,
        ...target, tools: [{ id: 'read_file', schemaRevision: 1 }] };
    assert.throws(() => parseWorkToolSelection(old), /Invalid/);
    assert.throws(() => parseWorkToolSelection({ ...old,
        tools: [{ id: 'mcp_godot_server_info', schemaRevision: 1 }] }));
    assert.throws(() => parseExecutionGrant({ ...grant, id: 'other-grant' }),
        'a selection is bound to the exact internal grant');
});

test('a custom filter cannot add tools to a frozen approval', () => {
    const prefs = new WorkToolPreferences(memory());
    assert.throws(() => prefs.upsertGroup({ id: 'archived', name: 'Archived', tools: ['read_file'] }),
        /known tools/);
    prefs.saveChoice(project, 'retry:1', { selected: ['read'] });
    const before = prefs.snapshot(project, 'retry:1', 'new-task', 2, target, true,
        false, 'grant-a', 'direct');
    prefs.upsertGroup({ id: 'custom', name: 'Custom', tools: ['write'] });
    const after = prefs.snapshot(project, 'retry:1', 'new-task', 2, target, true,
        false, 'grant-a', 'direct');
    assert.deepEqual(after, before);
});

test('revision-one defaults cannot load or be silently migrated across projects', () => {
    const storage = memory();
    storage.setItem('dope.work-tool-selection.v1', JSON.stringify({ revision: 1,
        groups: [], defaults: { [project]: { groups: ['Inspect', 'Edit'], allow: [], deny: [] } },
        drafts: {} }));
    const prefs = new WorkToolPreferences(storage);
    const original = storage.getItem('dope.work-tool-selection.v1');
    assert.deepEqual(prefs.resolve(project, 'new-task', true).tools, []);
    assert.match(prefs.resolve(project, 'new-task', true).unavailable.join(' '), /review and reset/);
    assert.throws(() => prefs.snapshot(project, 'new-task', 'task-a', 1, target, true,
        false, 'grant-a', 'isolated'), /review and reset/);
    assert.deepEqual(prefs.resolve('file:///tmp/other', 'new-task', true).tools, []);
    assert.throws(() => prefs.saveChoice(project, 'new-task',
        { selected: ['read'] }), /review and reset/);
    assert.equal(storage.getItem('dope.work-tool-selection.v1'), original);
});

test('current selection fails on duplicate, removed, changed schema, mode and Pi identity', () => {
    const selection = makeWorkToolSelection({ projectUri: project, taskId: 'task-a',
        grantRevision: 1, ...target, grantId: 'grant-a', executionMode: 'direct' }, ['read', 'write']);
    assert.throws(() => parseWorkToolSelection({ ...selection, tools: [
        ...selection.tools, selection.tools[0]] }), /Unknown or changed/);
    assert.throws(() => parseWorkToolSelection({ ...selection, tools: [
        { id: 'removed', schemaRevision: 1, schemaHash: '0'.repeat(64) }] }), /Unknown or changed/);
    assert.throws(() => parseWorkToolSelection({ ...selection, tools: [
        { ...selection.tools[0], schemaHash: '0'.repeat(64) }] }), /Unknown or changed/);
    assert.throws(() => parseWorkToolSelection({ ...selection, piVersion: '1.5.0' }), /Invalid/);
    assert.throws(() => parseWorkToolSelection({ ...selection, executionMode: 'other' }), /Invalid/);
    for (const revision of [1, 2, 3, 4, 5, 6, 7])
        assert.throws(() => parseWorkToolSelection({ ...selection, catalogRevision: revision }), /Invalid/);
    const bash = makeWorkToolSelection({ projectUri: project, taskId: 'task-a',
        grantRevision: 1, ...target, grantId: 'grant-a', executionMode: 'direct' }, ['bash']);
    assert.throws(() => parseWorkToolSelection({ ...bash, tools: [
        { ...bash.tools[0], schemaHash: '0'.repeat(64) }] }), /Unknown or changed/);
    for (const id of ['read_file', 'list_files', 'edit_file'])
        assert.throws(() => parseWorkToolSelection({ ...selection,
            tools: [{ id, schemaRevision: 1 }] }), /Unknown or changed/);
});
