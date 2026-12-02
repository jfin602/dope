import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ProjectPlanningActions } from '../../packages/project-intelligence/lib/node/project-planning-actions.js';
import { RoadmapStore } from '../../packages/project-intelligence/lib/node/roadmap-store.js';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';
import type { PlanningActionRequest } from '../../packages/project-intelligence/lib/node/project-planning-actions.js';
import type { RoadmapGateIndex } from '../../packages/project-intelligence/lib/node/roadmap-gate-domain.js';

const fixture = async (run: (root: string, store: RoadmapStore, actions: ProjectPlanningActions) => Promise<void>) => {
    const root = await mkdtemp(join(tmpdir(), 'dope-gate-actions-'));
    const store = new RoadmapStore();
    const actions = new ProjectPlanningActions(store);
    try {
        await store.saveGateIndex(root, 0, 'uninitialized', { schemaVersion: 2, projectId: 'owner-1',
            projectRoot: root, revision: 1, phases: [], gates: [], corrections: [] });
        await store.mutateGateIndex(root, 1, 'owner-1', { type: 'phase.create', id: 'phase-1',
            title: 'Phase One', objective: 'Deliver one' });
        await run(root, store, actions);
    } finally { await rm(root, { recursive: true, force: true }); }
};
const request = (handle: string, revision: number, action: PlanningActionRequest['actions'][number]): PlanningActionRequest =>
    ({ projectHandle: handle, ownerId: 'owner-1', expectedRevision: revision, actions: [action] });
const createGate = { type: 'gate.create' as const, id: 'gate-1', parentPhaseId: 'phase-1', designation: 'G1',
    title: 'Review', purpose: 'Confirm the result', criteria: [{ id: 'criterion-1', title: 'Visible',
        expectedResult: 'The result is visible' }] };

for (const origin of ['agent', 'developer'] as const) {
    test(`${origin} reviewed Planning action retains trusted origin on a locked linked file`, async () =>
        fixture(async (root, initial) => {
            const base = await initial.read<RoadmapGateIndex>(root);
            await initial.mutateGateIndex(root, base.revision, base.projectId, createGate);
            const publication = await initial.previewRoadmapPublication(root, 'ROADMAP.md');
            await initial.applyRoadmapPublication(root, publication, true, 'developer');
            const file = join(root, 'ROADMAP.md');
            const registry = await mkdtemp(join(tmpdir(), 'dope-planning-locks-'));
            const locks = new ChangeLockAuthority(registry);
            try {
                const store = new RoadmapStore((project, paths, effect) => locks.withMutation(project, paths, effect));
                (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
                const actions = new ProjectPlanningActions(store, undefined, undefined, origin);
                const { projectHandle, snapshot } = await actions.attach(root);
                const linked = (snapshot as RoadmapGateIndex).linkedDocument!;
                await locks.setExplicit(root, 'ROADMAP.md', true, 0);
                const proposal: PlanningActionRequest = { projectHandle, ownerId: snapshot.projectId,
                    expectedRevision: snapshot.revision, sourceHashes: { 'gate-1': linked.sourceHash },
                    actions: [{ type: 'gate.edit', id: 'gate-1', title: 'Review',
                        purpose: 'Prove revised' }] };
                const preview = await actions.preview(proposal);
                const applied = await actions.apply(proposal, preview.token, true) as RoadmapGateIndex;
                assert.equal(applied.linkedDocument?.syncIntent?.origin, origin);
                const before = await readFile(file, 'utf8');
                const recovered = await new RoadmapStore((project, paths, effect) =>
                    locks.withMutation(project, paths, effect)).recoverAutoSync(root);
                if (origin === 'agent') {
                    assert.equal(recovered.linkedDocument?.syncState, 'failed');
                    assert.equal(await readFile(file, 'utf8'), before);
                } else {
                    assert.equal(recovered.linkedDocument?.syncState, 'synced');
                    assert.match(await readFile(file, 'utf8'), /Prove revised/);
                }
            } finally { await rm(registry, { recursive: true, force: true }); }
        }));
}

test('service-backed Gate preview, approval, edit, criterion and selected read persist', async () => fixture(async (root, store, actions) => {
    const { projectHandle, snapshot } = await actions.attach(root);
    assert.equal((snapshot as unknown as RoadmapGateIndex).schemaVersion, 2);
    const before = await readFile(join(root, '.dope', 'roadmap.json'));
    const proposal = request(projectHandle, snapshot.revision, createGate);
    const preview = await actions.preview(proposal);
    assert.equal(preview.requiresApproval, true);
    assert.equal(preview.next.gates[0].qualificationStatus, 'unknown');
    assert.deepEqual(await readFile(join(root, '.dope', 'roadmap.json')), before);
    await assert.rejects(actions.apply(proposal, preview.token), /approval required/);
    const created = await actions.apply(proposal, preview.token, true);
    assert.equal(created.gates[0].id, 'gate-1');
    const edit = request(projectHandle, created.revision, { type: 'gate.edit', id: 'gate-1',
        title: 'Reviewed', purpose: 'Confirm the saved result' });
    const edited = await actions.apply(edit, (await actions.preview(edit)).token, true);
    assert.equal(edited.gates[0].title, 'Reviewed');
    const criterion = request(projectHandle, edited.revision, { type: 'criterion.edit', gateId: 'gate-1',
        id: 'criterion-1', title: 'Visible result', expectedResult: 'The saved result is visible' });
    await actions.apply(criterion, (await actions.preview(criterion)).token, true);
    const selected = await actions.read(projectHandle, 'owner-1', 'gate-1') as { selected: RoadmapGateIndex['gates'][number] };
    assert.equal(selected.selected.criteria[0].expectedResult, 'The saved result is visible');
    assert.equal((await new RoadmapStore().read<RoadmapGateIndex>(root)).gates[0].title, 'Reviewed');
    assert.equal(selected.selected.qualificationStatus, 'unknown');
}));

test('invalid identity, permission, stale owner and approval denials leave the index unchanged', async () => fixture(async (root, store, actions) => {
    const { projectHandle } = await actions.attach(root);
    const good = request(projectHandle, 2, createGate);
    await assert.rejects(actions.preview(request(projectHandle, 2, { ...createGate, id: 'bad\0id' })), /Invalid|identity/);
    await assert.rejects(actions.preview({ ...good, projectHandle: 'foreign' }), /Foreign/);
    await assert.rejects(actions.preview({ ...good, ownerId: 'foreign' }), /Foreign/);
    await assert.rejects(actions.preview({ ...good, expectedRevision: 1 }), /Stale/);
    await assert.rejects(actions.preview(request(projectHandle, 2, { type: 'status', id: 'phase-1', status: 'not-green' })), /retired/);
    await assert.rejects(actions.preview(request(projectHandle, 2, { type: 'shell', command: 'whoami' } as never)), /Unknown/);
    const preview = await actions.preview(good);
    await assert.rejects(actions.apply(good, preview.token, false), /approval required/);
    await assert.rejects(actions.apply(good, 'wrong', true), /preview token/);
    assert.equal((await store.read<RoadmapGateIndex>(root)).revision, 2);
    await store.mutateGateIndex(root, 2, 'owner-1', { type: 'phase.create', id: 'phase-2',
        title: 'Second', objective: 'Deliver two' });
    await assert.rejects(actions.apply(good, preview.token, true), /Stale/);
    assert.equal((await store.read<RoadmapGateIndex>(root)).gates.length, 0);
}));

test('one reviewed Chat batch creates related Gate structure atomically and remains undoable', async () => fixture(async (root, store, actions) => {
    const { projectHandle } = await actions.attach(root);
    const before = await readFile(join(root, '.dope', 'roadmap.json'));
    const batch: PlanningActionRequest = { projectHandle, ownerId: 'owner-1', expectedRevision: 2, actions: [
        { type: 'phase.create', id: 'phase-2', title: 'Combat Systems', objective: 'Review combat behavior' },
        { type: 'gate.create', id: 'gate-2', parentPhaseId: 'phase-2', designation: 'G2',
            title: 'Defeat and Health', purpose: 'Persistent tower health determines defeat', criteria: [
                { id: 'criterion-2', title: 'Health persists', expectedResult: 'Health remains after reload' },
                { id: 'criterion-3', title: 'Zero health defeats', expectedResult: 'Zero health ends the game' }] },
        { type: 'gate.dependencies', id: 'gate-2', dependencies: [] }
    ] };
    const preview = await actions.preview(batch);
    assert.equal(preview.next.gates[0].criteria.length, 2);
    assert.deepEqual(await readFile(join(root, '.dope', 'roadmap.json')), before);
    await assert.rejects(actions.apply(batch, 'wrong', true), /token/);
    const applied = await actions.apply(batch, preview.token, true);
    assert.equal(applied.revision, 3);
    assert.equal(applied.gates[0].criteria[1].expectedResult, 'Zero health ends the game');
    const undoToken = actions.undoToken(projectHandle, 'owner-1')!;
    const undo = { projectHandle, ownerId: 'owner-1', expectedRevision: 3, token: undoToken };
    const undoPreview = await actions.previewUndoEligible(undo);
    assert.equal(undoPreview.after.gates.length, 0);
    assert.equal((await actions.undoEligible(undo)).revision, 4);
    assert.equal((await store.read<RoadmapGateIndex>(root)).gates.length, 0);
}));

test('a failing later step rejects the entire reviewed batch without writing', async () => fixture(async (root, store, actions) => {
    const { projectHandle } = await actions.attach(root);
    const before = await readFile(join(root, '.dope', 'roadmap.json'));
    await assert.rejects(actions.preview({ projectHandle, ownerId: 'owner-1', expectedRevision: 2,
        actions: [{ type: 'phase.create', id: 'phase-2', title: 'Second', objective: 'Deliver' },
            { type: 'gate.create', id: 'gate-2', parentPhaseId: 'missing', designation: 'G2',
                title: 'Blocked', purpose: 'Invalid parent', criteria: [] }] }), /Missing Roadmap Phase/);
    assert.deepEqual(await readFile(join(root, '.dope', 'roadmap.json')), before);
    assert.equal((await store.read<RoadmapGateIndex>(root)).revision, 2);
}));

test('all schema-two action families use reviewed previews and preserve unrelated structure', async () => fixture(async (root, store, actions) => {
    const { projectHandle } = await actions.attach(root);
    const run = async (action: PlanningActionRequest['actions'][number], check: (next: RoadmapGateIndex) => void) => {
        const current = await store.read<RoadmapGateIndex>(root);
        const bytes = await readFile(join(root, '.dope', 'roadmap.json'));
        const proposal = request(projectHandle, current.revision, action);
        const preview = await actions.preview(proposal);
        check(preview.next as RoadmapGateIndex);
        assert.deepEqual(await readFile(join(root, '.dope', 'roadmap.json')), bytes);
        const applied = await actions.apply(proposal, preview.token, true) as RoadmapGateIndex;
        assert.equal(applied.revision, current.revision + 1);
        check(applied);
        assert.deepEqual(await store.read<RoadmapGateIndex>(root), applied);
    };
    await run({ type: 'phase.create', id: 'phase-2', title: 'Second', objective: 'Keep second' },
        next => assert.equal(next.phases.length, 2));
    await run({ type: 'phase.edit', id: 'phase-1', title: 'First revised', objective: 'Deliver one' },
        next => assert.equal(next.phases[0].title, 'First revised'));
    await run({ type: 'phase.reorder', ids: ['phase-2', 'phase-1'] },
        next => assert.equal(next.phases.find(item => item.id === 'phase-2')?.order, 0));
    await run({ type: 'phase.dependencies', id: 'phase-2', dependencies: ['phase-1'] },
        next => assert.deepEqual(next.phases[1].dependencies, ['phase-1']));
    await run(createGate, next => assert.equal(next.gates[0].parentPhaseId, 'phase-1'));
    await run({ type: 'gate.create', id: 'gate-2', parentPhaseId: 'phase-2', designation: 'G2',
        title: 'Other', purpose: 'Preserve other', criteria: [{ id: 'criterion-2', title: 'Other check',
            expectedResult: 'Other observed' }] }, next => assert.equal(next.gates.length, 2));
    await run({ type: 'gate.edit', id: 'gate-1', title: 'Review revised', purpose: 'Confirm the result' },
        next => assert.equal(next.gates[0].title, 'Review revised'));
    await run({ type: 'gate.reparent', id: 'gate-1', parentPhaseId: 'phase-2', order: 0 }, next => {
        assert.equal(next.gates.length, 2);
        assert.equal(next.gates.find(item => item.id === 'gate-1')?.parentPhaseId, 'phase-2');
        assert.equal(next.gates.find(item => item.id === 'gate-1')?.order, 0);
        assert.equal(next.gates.find(item => item.id === 'gate-2')?.order, 1);
        assert.equal(next.gates.find(item => item.id === 'gate-2')?.purpose, 'Preserve other');
    });
    await run({ type: 'gate.reorder', parentPhaseId: 'phase-2', ids: ['gate-2', 'gate-1'] },
        next => assert.equal(next.gates.find(item => item.id === 'gate-2')?.order, 0));
    await run({ type: 'gate.dependencies', id: 'gate-1', dependencies: ['gate-2'] },
        next => assert.deepEqual(next.gates.find(item => item.id === 'gate-1')?.dependencies, ['gate-2']));
    await run({ type: 'criterion.add', gateId: 'gate-1', id: 'criterion-3', title: 'Parent verified',
        expectedResult: 'Gate belongs to Second' }, next => assert.equal(next.gates[0].criteria.length, 2));
    await run({ type: 'criterion.edit', gateId: 'gate-1', id: 'criterion-3', title: 'Parent verified',
        expectedResult: 'Second owns Gate' }, next => assert.equal(next.gates[0].criteria[1].expectedResult, 'Second owns Gate'));
    await run({ type: 'criterion.reorder', gateId: 'gate-1', ids: ['criterion-3', 'criterion-1'] },
        next => assert.equal(next.gates[0].criteria.find(item => item.id === 'criterion-3')?.order, 0));
    await run({ type: 'correction.attach', id: 'correction-1', parent: { kind: 'gate', id: 'gate-1' },
        title: 'Repair', objective: 'Fix it' }, next => assert.equal(next.corrections.length, 1));
    await run({ type: 'correction.edit', id: 'correction-1', title: 'Repair revised', objective: 'Fix it' },
        next => assert.equal(next.corrections[0].title, 'Repair revised'));
    await run({ type: 'correction.reparent', id: 'correction-1', parent: { kind: 'phase', id: 'phase-1' } },
        next => assert.deepEqual(next.corrections[0].parent, { kind: 'phase', id: 'phase-1' }));
    await run({ type: 'correction.delete', id: 'correction-1' }, next => assert.equal(next.corrections.length, 0));
    await run({ type: 'criterion.remove', gateId: 'gate-1', id: 'criterion-3' },
        next => assert.deepEqual(next.gates[0].criteria.map(item => item.id), ['criterion-1']));
    await run({ type: 'gate.dependencies', id: 'gate-1', dependencies: [] },
        next => assert.deepEqual(next.gates[0].dependencies, []));
    await run({ type: 'gate.delete', id: 'gate-1' }, next => {
        assert.deepEqual(next.gates.map(item => item.id), ['gate-2']);
        assert.equal(next.gates[0].order, 0);
    });
    await run({ type: 'phase.dependencies', id: 'phase-2', dependencies: [] },
        next => assert.deepEqual(next.phases[1].dependencies, []));
    await run({ type: 'phase.delete', id: 'phase-1' },
        next => assert.deepEqual(next.phases.map(item => item.id), ['phase-2']));
    assert.equal((await store.read<RoadmapGateIndex>(root)).gates[0].qualificationStatus, 'unknown');
}));
