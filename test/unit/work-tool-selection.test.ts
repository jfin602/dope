import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createDefaultExecutionGrant, parseExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection, parseWorkToolSelection, resolveWorkTools, workToolCatalogFor, WORK_TOOL_CATALOG_REVISION } from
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

test('only individual choices resolve and retired command IDs are rejected', () => {
    assert.deepEqual(resolveWorkTools({ selected: ['ls', 'edit', 'bash'] }, false).tools, ['ls', 'edit', 'bash']);
    assert.equal(resolveWorkTools({ selected: ['run_command'] }, true).tools.length, 0);
});

test('Ask Quill is selected only for Reasoning + Autocomplete and freezes the second model', () => {
    const choice = { selected: ['read', 'ask_quill_for_code'] };
    for (const strategy of ['standard', 'guided'] as const) {
        assert.match(resolveWorkTools(choice, true, false, false, strategy).unavailable.join(' '),
            /available only in Reasoning \+ Autocomplete/u);
        assert.equal(workToolCatalogFor({ locality: 'local', commandsAvailable: true,
            externalOffered: false, externalConsent: false, strategy })
            .some(tool => tool.id === 'ask_quill_for_code'), false);
    }
    const model = { connectionId: 'local', modelId: 'quill-model' };
    const selection = makeWorkToolSelection({ projectUri: project, taskId: 'task-a', grantRevision: 1,
        ...target, grantId: 'grant-a', executionMode: 'direct',
        executionStrategy: 'reasoning-autocomplete', autocompleteModel: model }, ['ask_quill_for_code']);
    assert.deepEqual(selection.autocompleteModel, model);
    assert.equal(workToolCatalogFor({ locality: 'local', commandsAvailable: true,
        externalOffered: false, externalConsent: false, strategy: 'reasoning-autocomplete' })
        .some(tool => tool.id === 'ask_quill_for_code'), true);
    assert.throws(() => parseWorkToolSelection({ ...selection,
        autocompleteModel: { ...model, modelId: '' } }), /autocomplete model binding/u);
    assert.throws(() => parseWorkToolSelection({ ...selection,
        executionStrategy: 'guided' }), /autocomplete model binding/u);
    assert.throws(() => makeWorkToolSelection({ projectUri: project, taskId: 'task-a',
        grantRevision: 1, ...target, grantId: 'grant-a', executionMode: 'direct',
        executionStrategy: 'standard' }, ['ask_quill_for_code']), /requires Reasoning/u);
});

test('trusted Work catalog includes the reviewed MCP observation with project and consent reasons', () => {
    const unavailable = workToolCatalogFor({ locality: 'local', commandsAvailable: false,
        externalOffered: false, externalConsent: false });
    assert.equal(unavailable.length, 10);
    assert.ok(unavailable.every(tool => !['read_file', 'list_files', 'edit_file'].includes(tool.id)));
    assert.ok(unavailable.every(tool => tool.projectScope !== 'isolated-candidate'));
    for (const id of ['grep', 'powershell'])
        assert.ok(unavailable.find(tool => tool.id === id)?.unavailableReason);
    assert.equal(unavailable.find(tool => tool.id === 'find')?.available, true);
    assert.equal(unavailable.find(tool => tool.id === 'mcp_godot_server_info')?.available, false);
    assert.match(unavailable.find(tool => tool.id === 'mcp_godot_server_info')?.unavailableReason ?? '',
        /inactive for this project/);
    assert.deepEqual(resolveWorkTools({ selected: ['bash'] }, false),
        { tools: ['bash'], unavailable: [] });
    assert.equal(unavailable.find(tool => tool.id === 'bash')?.available, true);
    assert.equal(unavailable.some(tool => tool.id === 'inspect_repository'), false);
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

test('Bash stays opt-in without exact validation targets', () => {
    const prefs = new WorkToolPreferences(memory());
    prefs.saveChoice(project, 'direct', { selected: ['read', 'bash'] });
    assert.deepEqual(prefs.resolve(project, 'direct', false).tools, ['read', 'bash']);
});

test('retired inspection is rejected and exact validation is opt-in and frozen by schema', () => {
    const prefs = new WorkToolPreferences(memory());
    assert.deepEqual(prefs.resolve(project, 'direct', false, false, true).tools,
        ['read', 'ls', 'write', 'edit'], 'existing presets do not acquire new tools');
    prefs.saveChoice(project, 'direct', { selected: ['run_validation'] });
    assert.deepEqual(prefs.resolve(project, 'direct', false, false, true).tools,
        ['run_validation']);
    assert.match(prefs.resolve(project, 'direct', false, false, false).unavailable.join(' '),
        /run_validation: no exact task validation target/);
    const selection = prefs.snapshot(project, 'direct', 'task-a', 1, target,
        false, false, 'grant-a', 'direct', true);
    assert.deepEqual(selection.tools.map(tool => tool.id), ['run_validation']);
    assert.throws(() => parseWorkToolSelection({ ...selection, tools: [
        { ...selection.tools[0], schemaHash: '0'.repeat(64) }] }),
    /Unknown or changed/);
    assert.deepEqual(resolveWorkTools({ selected: ['inspect_repository'] }, false).tools, []);
    assert.match(resolveWorkTools({ selected: ['inspect_repository'] }, false).unavailable.join(' '),
        /unknown or changed tool/);
    const prior = { ...selection, catalogRevision: 4, tools: [] };
    assert.throws(() => parseWorkToolSelection(prior), /Invalid/);
    assert.throws(() => parseWorkToolSelection({ ...prior, tools: selection.tools }), /Invalid/);
    const archived = { ...selection, catalogRevision: 9, tools: [{ id: 'inspect_repository',
        schemaRevision: 2, schemaHash: 'ff12d4ef01767f9598272ba84cb3e72ade52e661fd94546972908d75e9dc563f' }] };
    assert.throws(() => parseWorkToolSelection(archived), /Invalid/);
    assert.throws(() => parseWorkToolSelection({ ...archived, catalogRevision: WORK_TOOL_CATALOG_REVISION }),
        /Unknown or changed/);
    assert.deepEqual(resolveWorkTools({ selected: ['find'] }, false).tools,
        ['find']);
});

test('unsupported saved preferences reset only tool choices and allow immediate Work selection', () => {
    const storage = memory();
    storage.setItem('other-setting', 'keep');
    storage.setItem('dope.work-tool-selection.v1', JSON.stringify({ revision: 2,
        groups: [], defaults: { [project]: { groups: ['Repository'], allow: [], deny: [] } },
        drafts: {}, reviewed: [] }));
    const restarted = new WorkToolPreferences(storage);
    assert.deepEqual(restarted.resolve(project, 'task-new', false),
        { tools: ['read', 'ls', 'write', 'edit'], unavailable: [] });
    assert.deepEqual(JSON.parse(storage.getItem('dope.work-tool-selection.v1')!),
        { revision: 4, groups: [], defaults: {}, drafts: {} });
    assert.equal(storage.getItem('other-setting'), 'keep');
    assert.deepEqual(restarted.snapshot(project, 'task-new', 'task-new', 1, target,
        false, false, 'grant-x', 'isolated').tools.map(tool => tool.id), ['read', 'ls', 'write', 'edit']);
    restarted.saveChoice(project, 'task-new', { selected: ['read', 'find'] });
    assert.deepEqual(restarted.resolve(project, 'task-new', false).tools, ['read', 'find']);
});

test('revision-three group choices reset instead of becoming tool permissions', () => {
    const storage = memory();
    const raw = JSON.stringify({ revision: 3, groups: [],
        defaults: { [project]: { groups: ['Inspect'], allow: [], deny: [] } }, drafts: {} });
    storage.setItem('dope.work-tool-selection.v1', raw);
    const prefs = new WorkToolPreferences(storage);
    assert.deepEqual(prefs.resolve(project, 'direct', true).tools, ['read', 'ls', 'write', 'edit']);
    assert.notEqual(storage.getItem('dope.work-tool-selection.v1'), raw);
});

test('a saved current-format choice with removed tools resets to safe defaults', () => {
    const storage = memory();
    storage.setItem('dope.work-tool-selection.v1', JSON.stringify({ revision: 4, groups: [],
        defaults: {}, drafts: { [`${project}\u0000legacy`]: { selected: ['read_file', 'edit_file'] } } }));
    const prefs = new WorkToolPreferences(storage);
    assert.deepEqual(prefs.resolve(project, 'legacy', true).tools, ['read', 'ls', 'write', 'edit']);
    assert.deepEqual(JSON.parse(storage.getItem('dope.work-tool-selection.v1')!).drafts, {});
    assert.throws(() => prefs.saveChoice(project, 'legacy', { selected: ['read_file'] }), /Invalid/);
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
        { id: 'obsolete_command', schemaRevision: 1 }] }));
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

test('revision-one defaults reset across projects without inheriting old permissions', () => {
    const storage = memory();
    storage.setItem('dope.work-tool-selection.v1', JSON.stringify({ revision: 1,
        groups: [], defaults: { [project]: { groups: ['Inspect', 'Edit'], allow: [], deny: [] } },
        drafts: {} }));
    const prefs = new WorkToolPreferences(storage);
    assert.deepEqual(prefs.resolve(project, 'new-task', true).tools, ['read', 'ls', 'write', 'edit']);
    assert.deepEqual(prefs.resolve('file:///tmp/other', 'new-task', true).tools,
        ['read', 'ls', 'write', 'edit']);
    assert.deepEqual(JSON.parse(storage.getItem('dope.work-tool-selection.v1')!).defaults, {});
});

test('malformed saved tool preferences reset without a reload', () => {
    const storage = memory();
    storage.setItem('dope.work-tool-selection.v1', '{broken');
    const prefs = new WorkToolPreferences(storage);
    assert.deepEqual(prefs.choice(project, 'direct').selected, ['read', 'ls', 'write', 'edit']);
    prefs.saveChoice(project, 'direct', { selected: ['ls', 'bash'] });
    assert.deepEqual(prefs.resolve(project, 'direct', false).tools, ['ls', 'bash']);
});

test('valid current tool preferences remain byte-for-byte intact when read', () => {
    const storage = memory();
    const raw = JSON.stringify({ revision: 4, groups: [],
        defaults: { [project]: { selected: ['read', 'find'] } }, drafts: {} });
    storage.setItem('dope.work-tool-selection.v1', raw);
    const prefs = new WorkToolPreferences(storage);
    assert.deepEqual(prefs.resolve(project, 'direct', false).tools, ['read', 'find']);
    assert.equal(storage.getItem('dope.work-tool-selection.v1'), raw);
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
